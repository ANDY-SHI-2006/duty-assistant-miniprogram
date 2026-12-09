const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const ONE_DAY = 24 * 60 * 60 * 1000
const BEIJING = 8 * 3600 * 1000

const dict = {
  zh: {
    LOCKED: '尝试次数过多，请10分钟后再试',
    CODE_ERR: '序号错误',
    UNKNOWN_ACTION: '未知操作',
    NOT_BOUND: '未绑定值日生',
    WINDOW_WAITING: '等待抢选',
    WINDOW_GRABBING: '抢选开放中',
    WINDOW_SWAP_ONLY: '抢选已截止，互换开放中',
    WINDOW_MAKEUP: '补做阶段',
    LANG_UPDATED: '语言已更新',
    ALREADY_BOUND_OTHER: '该微信已绑定其他值日生号（{name}），如需更换请联系管理员解绑',
    INVITE_INVALID: '邀请码无效或已被使用',
    INVITE_EXPIRED: '邀请码已过期，请向管理员索取新码',
    INVITE_NAME_REQUIRED: '请填写你的姓名',
    INVITE_NAME_TAKEN: '该姓名已被其他管理员使用，请加后缀区分（如：张三-2）',
    ALREADY_ADMIN: '你已经是管理员了',
    INVITE_REDEEMED: '兑换成功，你已成为管理员',
    NOTIFY_REDEEM_TITLE: '新管理员加入',
    NOTIFY_REDEEM_CONTENT: '{name} 已使用邀请码成为管理员'
  },
  en: {
    LOCKED: 'Too many attempts. Please try again in 10 minutes.',
    CODE_ERR: 'Invalid code.',
    UNKNOWN_ACTION: 'Unknown action.',
    NOT_BOUND: 'Not bound to a duty student.',
    WINDOW_WAITING: 'Waiting for grab',
    WINDOW_GRABBING: 'Grabbing open',
    WINDOW_SWAP_ONLY: 'Grab closed; swap open',
    WINDOW_MAKEUP: 'Make-up period',
    LANG_UPDATED: 'Language updated.',
    ALREADY_BOUND_OTHER: 'This WeChat is already bound to another duty number ({name}). Please contact an admin to unbind first.',
    INVITE_INVALID: 'Invalid or already-used invite code.',
    INVITE_EXPIRED: 'Invite code has expired. Please ask an admin for a new one.',
    INVITE_NAME_REQUIRED: 'Please enter your name.',
    INVITE_NAME_TAKEN: 'This name is already used by another admin. Please add a suffix (e.g., Alex-2).',
    ALREADY_ADMIN: 'You are already an admin.',
    INVITE_REDEEMED: 'Redeemed successfully. You are now an admin.',
    NOTIFY_REDEEM_TITLE: 'New admin joined',
    NOTIFY_REDEEM_CONTENT: '{name} has become an admin via invite code'
  }
}

function t(key, lang, params) {
  const map = dict[lang] || dict.zh
  let text = map[key] || dict.zh[key] || key
  if (params) {
    for (const k in params) text = text.replace(new RegExp(`{${k}}`, 'g'), params[k])
  }
  return text
}

function getWeekStart(date) {
  const d = new Date(new Date(date).getTime() + BEIJING)
  d.setUTCHours(0, 0, 0, 0)
  const day = d.getUTCDay()
  const diff = d.getUTCDate() - (day === 0 ? 6 : day - 1)
  d.setUTCDate(diff)
  return new Date(d.getTime() - BEIJING)
}

function getWindow(now, weekStart, lang) {
  const mon0 = weekStart.getTime()
  const mon12 = mon0 + 12 * 60 * 60 * 1000
  const grabEnd = mon0 + 2 * ONE_DAY  // 周二 24:00 抢选截止（官方值日安排表）
  const swapEnd = mon0 + 3 * ONE_DAY  // 周四 00:00 互换截止
  if (now < mon12) return { status: 'waiting', label: t('WINDOW_WAITING', lang) }
  if (now < grabEnd) return { status: 'grabbing', label: t('WINDOW_GRABBING', lang) }
  if (now < swapEnd) return { status: 'swapOnly', label: t('WINDOW_SWAP_ONLY', lang) }
  return { status: 'makeup', label: t('WINDOW_MAKEUP', lang) }
}

async function getStudentLang(openid) {
  if (!openid) return ''
  try {
    const { data } = await db.collection('duty_students').where({ openid }).get()
    return data.length ? data[0].lang : ''
  } catch (e) {
    return ''
  }
}

async function resolveLang(event, openid) {
  return event.lang || await getStudentLang(openid) || 'zh'
}

async function checkLock(openid) {
  if (!openid) return { locked: false }
  try {
    const { data } = await db.collection('locks').where({ openid }).get()
    if (data.length && data[0].lockedUntil && data[0].lockedUntil.getTime() > Date.now()) {
      return { locked: true }
    }
    return { locked: false }
  } catch (e) {
    return { locked: false }
  }
}

async function recordFail(openid) {
  if (!openid) return
  try {
    const { data } = await db.collection('locks').where({ openid }).get()
    let failCount = 1
    if (data.length) {
      // 上一次锁定已到期则重新计数，避免“锁完一次后一错就锁”
      const expired = data[0].lockedUntil && data[0].lockedUntil.getTime() <= Date.now()
      failCount = (expired ? 0 : (data[0].failCount || 0)) + 1
    }
    const lockedUntil = failCount >= 5 ? new Date(Date.now() + 10 * 60 * 1000) : null
    if (data.length) {
      await db.collection('locks').doc(data[0]._id).update({ data: { failCount, lockedUntil } })
    } else {
      await db.collection('locks').add({ data: { openid, failCount, lockedUntil, createdAt: new Date() } })
    }
  } catch (e) {}
}

async function clearLock(openid) {
  if (!openid) return
  try {
    await db.collection('locks').where({ openid }).remove()
  } catch (e) {}
}

async function writeLog({ actorNo = '', actorName = '', action, params = {} }) {
  try {
    await db.collection('op_logs').add({
      data: { actorNo, actorName, action, params, createdAt: new Date() }
    })
  } catch (e) {
    console.error('写操作日志失败', e)
  }
}

async function verify(event, openid) {
  const lang = await resolveLang(event, openid)
  if (!openid) return { code: -1, msg: t('CODE_ERR', lang) }
  const { weekCode, studentNo } = event
  const lock = await checkLock(openid)
  if (lock.locked) {
    await writeLog({ action: 'auth.login.locked', params: { openid } })
    return { code: -1, msg: t('LOCKED', lang) }
  }

  try {
    const currentWeekStart = getWeekStart(new Date())
    const weekRes = await db.collection('week_codes').where({ weekStart: currentWeekStart }).get()
    if (!weekRes.data.length || weekRes.data[0].code !== weekCode) {
      await recordFail(openid)
      await writeLog({ action: 'auth.login.fail', params: { reason: 'weekCode', studentNo } })
      return { code: -1, msg: t('CODE_ERR', lang) }
    }

    const stuRes = await db.collection('duty_students').where({ studentNo }).get()
    if (!stuRes.data.length) {
      await recordFail(openid)
      await writeLog({ action: 'auth.login.fail', params: { reason: 'studentNo', studentNo } })
      return { code: -1, msg: t('CODE_ERR', lang) }
    }
    const student = stuRes.data[0]
    if (student.openid && student.openid !== openid) {
      await recordFail(openid)
      await writeLog({ action: 'auth.login.fail', params: { reason: 'boundOther', studentNo } })
      return { code: -1, msg: t('CODE_ERR', lang) }
    }
    if (!student.openid) {
      const boundRes = await db.collection('duty_students').where({ openid }).get()
      const conflict = boundRes.data.find(s => s.studentNo !== studentNo)
      if (conflict) {
        return { code: -1, msg: t('ALREADY_BOUND_OTHER', lang, { name: conflict.name }) }
      }
    }
    const updateData = { openid }
    if (event.lang) updateData.lang = event.lang
    if (!student.openid) {
      await db.collection('duty_students').doc(student._id).update({ data: updateData })
      student.openid = openid
      if (event.lang) student.lang = event.lang
    }

    await clearLock(openid)
    await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'auth.login.success', params: {} })
    const window = getWindow(Date.now(), currentWeekStart, lang)
    return {
      code: 0,
      data: {
        student: {
          studentNo: student.studentNo,
          name: student.name,
          dutyWeekStart: student.dutyWeekStart,
          openid: student.openid
        },
        weekStart: currentWeekStart,
        window
      }
    }
  } catch (e) {
    return { code: -1, msg: t('CODE_ERR', lang) }
  }
}

async function getStatus(event, openid) {
  const lang = await resolveLang(event, openid)
  if (!openid) return { code: -1, msg: t('NOT_BOUND', lang) }
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  try {
    const stuRes = await db.collection('duty_students').where({ openid }).get()
    if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
    const student = stuRes.data[0]
    const isDutyWeek = student.dutyWeekStart && student.dutyWeekStart.getTime() === ws.getTime()
    const window = getWindow(Date.now(), ws, lang)
    const assignRes = await db.collection('assignments').where({ weekStart: ws, studentNo: student.studentNo }).get()
    const assignment = assignRes.data[0] || null
    if (assignment && assignment.jobId) {
      try {
        const jobRes = await db.collection('job_templates').doc(assignment.jobId).get()
        if (jobRes.data) {
          assignment.jobTitle = jobRes.data.title
          assignment.jobTitleEn = jobRes.data.titleEn || ''
        }
      } catch (e) {}
    }
    const [swapPendingRes, unreadRes] = await Promise.all([
      db.collection('swap_requests').where({
        weekStart: ws,
        status: 'pending',
        toStudent: student.studentNo
      }).get(),
      db.collection('messages').where({
        toRole: student.studentNo,
        read: false
      }).count()
    ])
    return {
      code: 0,
      data: {
        student,
        weekStart: ws,
        window,
        isDutyWeek,
        assignment,
        pendingSwapCount: swapPendingRes.data.length,
        unreadCount: unreadRes.total
      }
    }
  } catch (e) {
    return { code: -1, msg: t('NOT_BOUND', lang) }
  }
}

async function setLang(event, openid) {
  if (!openid) return { code: -1, msg: t('UNKNOWN_ACTION', 'zh') }
  const { lang } = event
  if (!lang || (lang !== 'zh' && lang !== 'en')) return { code: -1, msg: t('UNKNOWN_ACTION', 'zh') }
  try {
    await db.collection('duty_students').where({ openid }).update({ data: { lang } })
  } catch (e) {}
  return { code: 0, msg: t('LANG_UPDATED', lang) }
}

async function redeemAdminInvite(event, openid) {
  const lang = await resolveLang(event, openid)
  if (!openid) return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  const lock = await checkLock(openid)
  if (lock.locked) return { code: -1, msg: t('LOCKED', lang) }
  const code = String(event.inviteCode || '').trim().toUpperCase()
  const name = String(event.name || '').trim()
  if (!name || name.length > 20) return { code: -1, msg: t('INVITE_NAME_REQUIRED', lang) }
  if (!code) return { code: -1, msg: t('INVITE_INVALID', lang) }
  try {
    const exist = await db.collection('admins').where({ openid }).count()
    if (exist.total > 0) return { code: -1, msg: t('ALREADY_ADMIN', lang) }
    const nameDup = await db.collection('admins').where({ name, openid: _.neq('') }).count()
    if (nameDup.total > 0) return { code: -1, msg: t('INVITE_NAME_TAKEN', lang) }
    // 邀请码记录：openid 为空的占位行即有效码（同一时间只有一个码，生成新码时旧码被清除）
    const codeRes = await db.collection('admins').where({ inviteCode: code, openid: '' }).limit(1).get()
    const invite = codeRes.data[0]
    if (!invite) {
      await recordFail(openid)
      return { code: -1, msg: t('INVITE_INVALID', lang) }
    }
    // 3 小时时效校验：过期即废（无 expireAt 的存量码按已过期处理）
    if (!invite.expireAt || new Date(invite.expireAt).getTime() < Date.now()) {
      await recordFail(openid)
      return { code: -1, msg: t('INVITE_EXPIRED', lang) }
    }
    // 一码多人可用：不占用码记录，直接为兑换人新建管理员行（码在周一自动清除前持续有效）
    await db.collection('admins').add({ data: { openid, name, inviteUsedAt: new Date() } })
    await clearLock(openid)
    await writeLog({ actorName: name, action: 'auth.adminInvite.redeem', params: { code } })
    // 通知其他管理员：有人兑换成为管理员（失败不影响兑换结果）
    try {
      const adminsRes = await db.collection('admins').where({ openid: _.neq('') }).get()
      const toOpenids = adminsRes.data.map(a => a.openid).filter(id => id && id !== openid)
      if (toOpenids.length) {
        await cloud.callFunction({
          name: 'notify',
          data: {
            action: 'send',
            toOpenids,
            type: 'admin',
            toRole: 'admin',
            title: t('NOTIFY_REDEEM_TITLE', 'zh'),
            content: t('NOTIFY_REDEEM_CONTENT', 'zh', { name }),
            titleEn: t('NOTIFY_REDEEM_TITLE', 'en'),
            contentEn: t('NOTIFY_REDEEM_CONTENT', 'en', { name }),
            relatedId: ''
          }
        })
      }
    } catch (e) {
      console.error('redeemAdminInvite 通知管理员失败', e)
    }
    return { code: 0, msg: t('INVITE_REDEEMED', lang) }
  } catch (e) {
    console.error('redeemAdminInvite error', e)
    return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    if (event.action === 'verify') return await verify(event, openid)
    if (event.action === 'getStatus') return await getStatus(event, openid)
    if (event.action === 'setLang') return await setLang(event, openid)
    if (event.action === 'redeemAdminInvite') return await redeemAdminInvite(event, openid)
    return { code: -1, msg: t('UNKNOWN_ACTION', event.lang || 'zh') }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: t('UNKNOWN_ACTION', event.lang || 'zh') }
  }
}
