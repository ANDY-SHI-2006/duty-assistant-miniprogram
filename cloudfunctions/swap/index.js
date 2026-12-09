const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const ONE_DAY = 24 * 60 * 60 * 1000

function getWindow(now, weekStart) {
  const mon0 = weekStart.getTime()
  const mon12 = mon0 + 12 * 60 * 60 * 1000
  const grabEnd = mon0 + 2 * ONE_DAY  // 周二 24:00 抢选截止（官方值日安排表）
  const swapEnd = mon0 + 3 * ONE_DAY  // 周四 00:00 互换截止
  if (now < mon12) return { status: 'waiting' }
  if (now < grabEnd) return { status: 'grabbing' }
  if (now < swapEnd) return { status: 'swapOnly' } // 抢选已截止，互换仍开放
  return { status: 'makeup' }
}

const dict = {
  zh: {
    NOT_BOUND: '未绑定值日生',
    NOT_YOUR_WEEK: '本周不是你的值日周',
    TARGET_NOT_EXIST: '对方值日生号不存在',
    YOU_HAVE_NO_JOB: '你还没有工作，请先选一项',
    TARGET_NO_JOB: '对方没有工作，无法申请互换',
    SWAP_SELF_SUBMITTED: '你已提交过检查点照片，无法申请互换。如需调整请联系管理员',
    SWAP_PEER_SUBMITTED: '对方已提交过检查点照片，无法与其互换。如需调整请联系管理员',
    SWAP_WINDOW_CLOSED: '互换申请已于周四 00:00 截止',
    LIMIT_REACHED: '申请次数达到上限',
    PENDING_EXISTS: '{from} 已在和 {to} 申请互换，请联系 {from} 和 {to} 解决或等待 {to} 回应',
    PENDING_SAME_TARGET: '你已向对方发过互换申请，请等待对方回应',
    PENDING_SELF_OTHER: '你已有待处理的互换申请（对方：{to}），请先撤销或等待对方回应',
    PENDING_SELF_INCOMING: '有人向你发起了互换申请，请先处理该申请',
    APPLY_SENT: '申请已发送',
    NO_REASON: '无理由',
    NOTIFY_APPLY_TITLE: '收到互换申请',
    NOTIFY_APPLY_CONTENT: '{name} 申请与你互换工作，理由：{reason}',
    REQUEST_NOT_EXIST: '申请不存在',
    NO_CANCEL_RIGHT: '无权撤销',
    ALREADY_HANDLED: '申请已处理',
    CANCELLED: '已撤销',
    NOTIFY_CANCEL_TITLE: '互换申请已撤销',
    NOTIFY_CANCEL_CONTENT: '{name} 撤销了互换申请',
    REJECTED: '已拒绝',
    NOTIFY_REJECT_TITLE: '互换申请被拒绝',
    NOTIFY_REJECT_CONTENT: '{name} 拒绝了你的互换申请。理由：{reason}',
    JOB_NOT_EXIST: '工作已不存在',
    EXCHANGE_FAIL: '交换失败',
    AUTO_REJECT_REASON: '对方已同意其他互换申请',
    SWAP_INVALIDATED: '互换申请已失效',
    SWAP_INVALIDATED_REASON: '互换失效：一方已提交照片',
    NOTIFY_AUTO_REJECT_TITLE: '互换申请自动拒绝',
    NOTIFY_AUTO_REJECT_CONTENT: '由于 {fromName} 与 {toName} 已完成互换，你的申请被自动拒绝',
    NOTIFY_INVALIDATED_TITLE: '互换申请已失效',
    NOTIFY_INVALIDATED_CONTENT: '{name}已提交过检查点照片，互换申请自动失效',
    ACCEPTED: '已同意并交换',
    NOTIFY_ACCEPT_TITLE: '互换申请已通过',
    NOTIFY_ACCEPT_CONTENT: '{name} 同意了互换申请',
    ADMIN_NOTIFY_APPLY_TITLE: '收到互换申请',
    ADMIN_NOTIFY_APPLY_CONTENT: '{fromName} 申请与 {toName} 互换工作',
    ADMIN_NOTIFY_CANCEL_TITLE: '互换申请已撤销',
    ADMIN_NOTIFY_CANCEL_CONTENT: '{fromName} 撤销了与 {toName} 的互换申请',
    ADMIN_NOTIFY_REJECT_TITLE: '互换申请被拒绝',
    ADMIN_NOTIFY_REJECT_CONTENT: '{toName} 拒绝了 {fromName} 的互换申请',
    ADMIN_NOTIFY_ACCEPT_TITLE: '互换申请已通过',
    ADMIN_NOTIFY_ACCEPT_CONTENT: '{fromName} 与 {toName} 已互换工作',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NOT_BOUND: 'Not bound to a duty student.',
    NOT_YOUR_WEEK: 'This week is not your duty week.',
    TARGET_NOT_EXIST: 'Target student ID does not exist.',
    YOU_HAVE_NO_JOB: 'You do not have a job yet. Please grab one first.',
    TARGET_NO_JOB: 'The other student does not have a job.',
    SWAP_SELF_SUBMITTED: 'You have submitted checkpoint photos and cannot request a swap. Please contact the admin if you need to adjust.',
    SWAP_PEER_SUBMITTED: 'The other party has submitted checkpoint photos; you cannot swap with them. Please contact the admin if you need to adjust.',
    SWAP_WINDOW_CLOSED: 'Swap requests closed at 00:00 Thursday.',
    LIMIT_REACHED: 'Request limit reached.',
    PENDING_EXISTS: '{from} already has a pending swap with {to}. Please contact {from} and {to} or wait for {to} to respond.',
    PENDING_SAME_TARGET: 'You have already sent a swap request to this student. Please wait for their response.',
    PENDING_SELF_OTHER: 'You have a pending swap request (target: {to}). Cancel it or wait for a response first.',
    PENDING_SELF_INCOMING: 'Someone has sent you a swap request. Please handle it first.',
    APPLY_SENT: 'Request sent.',
    NO_REASON: 'No reason given.',
    NOTIFY_APPLY_TITLE: 'New Swap Request',
    NOTIFY_APPLY_CONTENT: '{name} requested a swap with you. Reason: {reason}',
    REQUEST_NOT_EXIST: 'Request does not exist.',
    NO_CANCEL_RIGHT: 'No permission to cancel.',
    ALREADY_HANDLED: 'Request already handled.',
    CANCELLED: 'Cancelled.',
    NOTIFY_CANCEL_TITLE: 'Swap Request Cancelled',
    NOTIFY_CANCEL_CONTENT: '{name} cancelled the swap request.',
    REJECTED: 'Rejected.',
    NOTIFY_REJECT_TITLE: 'Swap Request Rejected',
    NOTIFY_REJECT_CONTENT: '{name} rejected your swap request. Reason: {reason}',
    JOB_NOT_EXIST: 'Job no longer exists.',
    EXCHANGE_FAIL: 'Exchange failed.',
    AUTO_REJECT_REASON: 'The other party accepted another swap request.',
    SWAP_INVALIDATED: 'Swap request invalidated.',
    SWAP_INVALIDATED_REASON: 'Swap invalidated: a party has submitted photos.',
    NOTIFY_AUTO_REJECT_TITLE: 'Swap Request Auto-Rejected',
    NOTIFY_AUTO_REJECT_CONTENT: 'Your request was auto-rejected because {fromName} and {toName} have completed their swap.',
    NOTIFY_INVALIDATED_TITLE: 'Swap Request Invalidated',
    NOTIFY_INVALIDATED_CONTENT: '{name} has submitted checkpoint photos; the swap request is no longer valid.',
    ACCEPTED: 'Accepted and swapped.',
    NOTIFY_ACCEPT_TITLE: 'Swap Request Accepted',
    NOTIFY_ACCEPT_CONTENT: '{name} accepted the swap request.',
    ADMIN_NOTIFY_APPLY_TITLE: 'New Swap Request',
    ADMIN_NOTIFY_APPLY_CONTENT: '{fromName} requested a swap with {toName}.',
    ADMIN_NOTIFY_CANCEL_TITLE: 'Swap Request Cancelled',
    ADMIN_NOTIFY_CANCEL_CONTENT: '{fromName} cancelled the swap request with {toName}.',
    ADMIN_NOTIFY_REJECT_TITLE: 'Swap Request Rejected',
    ADMIN_NOTIFY_REJECT_CONTENT: '{toName} rejected {fromName}\'s swap request.',
    ADMIN_NOTIFY_ACCEPT_TITLE: 'Swap Request Accepted',
    ADMIN_NOTIFY_ACCEPT_CONTENT: '{fromName} and {toName} have swapped jobs.',
    UNKNOWN_ACTION: 'Unknown action.'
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

async function writeLog({ actorNo = '', actorName = '', action, params = {} }) {
  try {
    await db.collection('op_logs').add({
      data: { actorNo, actorName, action, params, createdAt: new Date() }
    })
  } catch (e) {
    console.error('写操作日志失败', e)
  }
}

async function getLangByOpenid(openid) {
  if (!openid) return 'zh'
  try {
    const { data } = await db.collection('duty_students').where({ openid }).get()
    return data.length ? (data[0].lang || 'zh') : 'zh'
  } catch (e) {
    return 'zh'
  }
}

async function getAdminOpenids() {
  try {
    const { data } = await db.collection('admins').get()
    return data.map(x => x.openid).filter(Boolean)
  } catch (e) {
    return []
  }
}

async function getStudent(studentNo) {
  try {
    const { data } = await db.collection('duty_students').where({ studentNo }).get()
    return data[0] || null
  } catch (e) {
    return null
  }
}

async function hasSubmission(weekStart, studentNo) {
  try {
    const { total } = await db.collection('submissions').where({ weekStart, studentNo, status: _.neq('withdrawn') }).count()
    return total > 0
  } catch (e) {
    return false
  }
}

async function apply(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = new Date(event.weekStart)

  const window = getWindow(Date.now(), ws)
  if (window.status !== 'grabbing' && window.status !== 'swapOnly') return { code: -1, msg: t('SWAP_WINDOW_CLOSED', lang) }

  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const fromStudent = stuRes.data[0]
  if (!fromStudent.dutyWeekStart || fromStudent.dutyWeekStart.getTime() !== ws.getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }
  const toStudent = await getStudent(event.toStudentNo)
  if (!toStudent) return { code: -1, msg: t('TARGET_NOT_EXIST', lang) }

  const [fromAssign, toAssign] = await Promise.all([
    db.collection('assignments').where({ weekStart: ws, studentNo: fromStudent.studentNo }).get(),
    db.collection('assignments').where({ weekStart: ws, studentNo: toStudent.studentNo }).get()
  ])
  if (!fromAssign.data.length) return { code: -1, msg: t('YOU_HAVE_NO_JOB', lang) }
  if (!toAssign.data.length) return { code: -1, msg: t('TARGET_NO_JOB', lang) }

  const [fromSubmitted, toSubmitted] = await Promise.all([
    hasSubmission(ws, fromStudent.studentNo),
    hasSubmission(ws, toStudent.studentNo)
  ])
  if (fromSubmitted) return { code: -1, msg: t('SWAP_SELF_SUBMITTED', lang) }
  if (toSubmitted) return { code: -1, msg: t('SWAP_PEER_SUBMITTED', lang) }

  const counterRes = await db.collection('swap_counters').where({
    weekStart: ws,
    fromStudent: fromStudent.studentNo,
    toStudent: toStudent.studentNo
  }).get()
  if (counterRes.data.length && counterRes.data[0].rejectCount >= 3) {
    return { code: -1, msg: t('LIMIT_REACHED', lang) }
  }

  const myOutRes = await db.collection('swap_requests').where({
    weekStart: ws,
    status: 'pending',
    fromStudent: fromStudent.studentNo
  }).get()
  if (myOutRes.data.length) {
    const p = myOutRes.data[0]
    if (p.toStudent === toStudent.studentNo) {
      return { code: -1, msg: t('PENDING_SAME_TARGET', lang) }
    }
    const otherStu = await getStudent(p.toStudent)
    return { code: -1, msg: t('PENDING_SELF_OTHER', lang, { to: otherStu ? otherStu.name : '' }) }
  }

  const myInRes = await db.collection('swap_requests').where({
    weekStart: ws,
    status: 'pending',
    toStudent: fromStudent.studentNo
  }).get()
  if (myInRes.data.length) {
    return { code: -1, msg: t('PENDING_SELF_INCOMING', lang) }
  }

  const pendingRes = await db.collection('swap_requests').where({
    weekStart: ws,
    status: 'pending',
    $or: [
      { fromStudent: toStudent.studentNo },
      { toStudent: toStudent.studentNo }
    ]
  }).get()
  if (pendingRes.data.length) {
    const p = pendingRes.data[0]
    const [fromStu, toStu] = await Promise.all([
      getStudent(p.fromStudent),
      getStudent(p.toStudent)
    ])
    return { code: -1, msg: t('PENDING_EXISTS', lang, { from: fromStu ? fromStu.name : '对方', to: toStu ? toStu.name : '对方' }) }
  }

  await db.collection('swap_requests').add({
    data: {
      weekStart: ws,
      fromStudent: fromStudent.studentNo,
      toStudent: toStudent.studentNo,
      fromJobId: fromAssign.data[0].jobId,
      toJobId: toAssign.data[0].jobId,
      reason: event.reason || '',
      status: 'pending',
      replyReason: '',
      createdAt: new Date(),
      handledAt: null
    }
  })
  const title = t('NOTIFY_APPLY_TITLE', 'zh')
  const content = t('NOTIFY_APPLY_CONTENT', 'zh', { name: fromStudent.name, reason: event.reason || t('NO_REASON', 'zh') })
  const titleEn = t('NOTIFY_APPLY_TITLE', 'en')
  const contentEn = t('NOTIFY_APPLY_CONTENT', 'en', { name: fromStudent.name, reason: event.reason || t('NO_REASON', 'en') })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenid: toStudent.openid,
      toRole: toStudent.studentNo,
      type: 'swap',
      title, content, titleEn, contentEn,
      relatedId: ''
    }
  })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('ADMIN_NOTIFY_APPLY_TITLE', 'zh'),
      content: t('ADMIN_NOTIFY_APPLY_CONTENT', 'zh', { fromName: fromStudent.name, toName: toStudent.name }),
      titleEn: t('ADMIN_NOTIFY_APPLY_TITLE', 'en'),
      contentEn: t('ADMIN_NOTIFY_APPLY_CONTENT', 'en', { fromName: fromStudent.name, toName: toStudent.name }),
      relatedId: ''
    }
  })
  await writeLog({ actorNo: fromStudent.studentNo, actorName: fromStudent.name, action: 'swap.apply', params: { to: toStudent.name } })
  return { code: 0, msg: t('APPLY_SENT', lang) }
}

async function cancel(event, openid) {
  const lang = await getLangByOpenid(openid)
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  const reqRes = await db.collection('swap_requests').doc(event.requestId).get()
  if (!reqRes.data) return { code: -1, msg: t('REQUEST_NOT_EXIST', lang) }
  const req = reqRes.data
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== new Date(req.weekStart).getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }
  if (req.fromStudent !== student.studentNo) return { code: -1, msg: t('NO_CANCEL_RIGHT', lang) }
  if (req.status !== 'pending') return { code: -1, msg: t('ALREADY_HANDLED', lang) }

  await db.collection('swap_requests').doc(event.requestId).update({
    data: { status: 'cancelled', handledAt: new Date() }
  })
  const toStudent = await getStudent(req.toStudent)
  if (toStudent) {
    const title = t('NOTIFY_CANCEL_TITLE', 'zh')
    const content = t('NOTIFY_CANCEL_CONTENT', 'zh', { name: student.name })
    const titleEn = t('NOTIFY_CANCEL_TITLE', 'en')
    const contentEn = t('NOTIFY_CANCEL_CONTENT', 'en', { name: student.name })
    await cloud.callFunction({
      name: 'notify',
      data: {
        action: 'send',
        toOpenid: toStudent.openid,
        toRole: toStudent.studentNo,
        type: 'swap',
        title, content, titleEn, contentEn,
        relatedId: ''
      }
    })
  }
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('ADMIN_NOTIFY_CANCEL_TITLE', 'zh'),
      content: t('ADMIN_NOTIFY_CANCEL_CONTENT', 'zh', { fromName: student.name, toName: toStudent ? toStudent.name : req.toStudent }),
      titleEn: t('ADMIN_NOTIFY_CANCEL_TITLE', 'en'),
      contentEn: t('ADMIN_NOTIFY_CANCEL_CONTENT', 'en', { fromName: student.name, toName: toStudent ? toStudent.name : req.toStudent }),
      relatedId: ''
    }
  })
  await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'swap.cancel', params: { to: toStudent ? toStudent.name : req.toStudent } })
  return { code: 0, msg: t('CANCELLED', lang) }
}

async function respond(event, openid) {
  const lang = await getLangByOpenid(openid)
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  const reqRes = await db.collection('swap_requests').doc(event.requestId).get()
  if (!reqRes.data) return { code: -1, msg: t('REQUEST_NOT_EXIST', lang) }
  const req = reqRes.data
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== new Date(req.weekStart).getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }
  if (req.toStudent !== student.studentNo) return { code: -1, msg: t('NO_CANCEL_RIGHT', lang) }
  if (req.status !== 'pending') return { code: -1, msg: t('ALREADY_HANDLED', lang) }

  // 周四 00:00 互换截止后，待处理申请不允许再同意/拒绝（撤销不受限）
  const window = getWindow(Date.now(), new Date(req.weekStart))
  if (window.status !== 'grabbing' && window.status !== 'swapOnly') return { code: -1, msg: t('SWAP_WINDOW_CLOSED', lang) }

  if (event.decision === 'reject') {
    await db.collection('swap_requests').doc(event.requestId).update({
      data: { status: 'rejected', replyReason: event.replyReason || '', handledAt: new Date() }
    })
    const counterRes = await db.collection('swap_counters').where({
      weekStart: req.weekStart,
      fromStudent: req.fromStudent,
      toStudent: req.toStudent
    }).get()
    let count = 1
    if (counterRes.data.length) {
      count = counterRes.data[0].rejectCount + 1
      await db.collection('swap_counters').doc(counterRes.data[0]._id).update({ data: { rejectCount: count } })
    } else {
      await db.collection('swap_counters').add({
        data: { weekStart: req.weekStart, fromStudent: req.fromStudent, toStudent: req.toStudent, rejectCount: count }
      })
    }
    const fromStudent = await getStudent(req.fromStudent)
    if (fromStudent) {
      const title = t('NOTIFY_REJECT_TITLE', 'zh')
      const content = t('NOTIFY_REJECT_CONTENT', 'zh', { name: student.name, reason: event.replyReason || '-' })
      const titleEn = t('NOTIFY_REJECT_TITLE', 'en')
      const contentEn = t('NOTIFY_REJECT_CONTENT', 'en', { name: student.name, reason: event.replyReason || '-' })
      await cloud.callFunction({
        name: 'notify',
        data: {
          action: 'send',
          toOpenid: fromStudent.openid,
          toRole: fromStudent.studentNo,
          type: 'swap',
          title, content, titleEn, contentEn,
          relatedId: ''
        }
      })
    }
    await cloud.callFunction({
      name: 'notify',
      data: {
        action: 'send',
        toOpenids: await getAdminOpenids(),
        type: 'admin',
        toRole: 'admin',
        title: t('ADMIN_NOTIFY_REJECT_TITLE', 'zh'),
        content: t('ADMIN_NOTIFY_REJECT_CONTENT', 'zh', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: student.name }),
        titleEn: t('ADMIN_NOTIFY_REJECT_TITLE', 'en'),
        contentEn: t('ADMIN_NOTIFY_REJECT_CONTENT', 'en', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: student.name }),
        relatedId: ''
      }
    })
    await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'swap.reject', params: { from: fromStudent ? fromStudent.name : req.fromStudent, reason: event.replyReason || '' } })
    return { code: 0, msg: t('REJECTED', lang) }
  }

  if (event.decision === 'accept') {
    const transaction = await db.startTransaction()
    try {
      // 事务内禁止并发请求，必须串行执行（Promise.all 会导致事务随机失败）
      const fromAssign = await transaction.collection('assignments').where({ weekStart: req.weekStart, studentNo: req.fromStudent }).get()
      const toAssign = await transaction.collection('assignments').where({ weekStart: req.weekStart, studentNo: req.toStudent }).get()
      const fromSubmitted = await transaction.collection('submissions').where({ weekStart: req.weekStart, studentNo: req.fromStudent, status: _.neq('withdrawn') }).get()
      const toSubmitted = await transaction.collection('submissions').where({ weekStart: req.weekStart, studentNo: req.toStudent, status: _.neq('withdrawn') }).get()
      if (!fromAssign.data.length || !toAssign.data.length) {
        await transaction.rollback()
        return { code: -1, msg: t('JOB_NOT_EXIST', lang) }
      }
      if (fromSubmitted.data.length || toSubmitted.data.length) {
        const submittedByNo = fromSubmitted.data.length ? req.fromStudent : req.toStudent
        await transaction.collection('swap_requests').doc(event.requestId).update({
          data: { status: 'rejected', replyReason: t('SWAP_INVALIDATED_REASON', 'zh'), handledAt: new Date() }
        })
        await transaction.commit()
        const submittedBy = await getStudent(submittedByNo)
        const submittedByName = submittedBy ? submittedBy.name : ''
        const [fromStudent, toStudent] = await Promise.all([
          getStudent(req.fromStudent),
          getStudent(req.toStudent)
        ])
        const invalidatedTitle = t('NOTIFY_INVALIDATED_TITLE', 'zh')
        const invalidatedContent = t('NOTIFY_INVALIDATED_CONTENT', 'zh', { name: submittedByName })
        const invalidatedTitleEn = t('NOTIFY_INVALIDATED_TITLE', 'en')
        const invalidatedContentEn = t('NOTIFY_INVALIDATED_CONTENT', 'en', { name: submittedByName })
        for (const target of [fromStudent, toStudent]) {
          if (!target) continue
          await cloud.callFunction({
            name: 'notify',
            data: {
              action: 'send',
              toOpenid: target.openid,
              toRole: target.studentNo,
              type: 'swap',
              title: invalidatedTitle,
              content: invalidatedContent,
              titleEn: invalidatedTitleEn,
              contentEn: invalidatedContentEn,
              relatedId: ''
            }
          })
        }
        return { code: -1, msg: t('SWAP_INVALIDATED', lang) }
      }
      await transaction.collection('assignments').doc(fromAssign.data[0]._id).update({ data: { studentNo: req.toStudent, source: '互换' } })
      await transaction.collection('assignments').doc(toAssign.data[0]._id).update({ data: { studentNo: req.fromStudent, source: '互换' } })
      await transaction.collection('swap_requests').doc(event.requestId).update({
        data: { status: 'accepted', replyReason: event.replyReason || '', handledAt: new Date() }
      })
      await transaction.commit()
    } catch (e) {
      await transaction.rollback().catch(() => {})
      console.error('互换执行失败', e)
      return { code: -1, msg: t('EXCHANGE_FAIL', lang) }
    }
    try {
      await db.collection('swap_counters').where({
        weekStart: req.weekStart,
        fromStudent: req.fromStudent,
        toStudent: req.toStudent
      }).remove()
    } catch (e) {
      console.error('清空互换计数器失败', e)
    }

    const [others, studentsPair] = await Promise.all([
      db.collection('swap_requests').where({
        weekStart: req.weekStart,
        status: 'pending',
        _id: _.neq(event.requestId),
        $or: [
          { fromStudent: req.fromStudent },
          { toStudent: req.fromStudent },
          { fromStudent: req.toStudent },
          { toStudent: req.toStudent }
        ]
      }).get(),
      Promise.all([getStudent(req.fromStudent), getStudent(req.toStudent)])
    ])
    const [fromStudent, toStudent] = studentsPair
    const notifyJobs = []
    for (const o of others.data) {
      await db.collection('swap_requests').doc(o._id).update({
        data: { status: 'rejected', replyReason: t('AUTO_REJECT_REASON', 'zh'), handledAt: new Date() }
      })
      const other = await getStudent(o.fromStudent)
      if (other) {
        const autoRejectTitle = t('NOTIFY_AUTO_REJECT_TITLE', 'zh')
        const autoRejectContent = t('NOTIFY_AUTO_REJECT_CONTENT', 'zh', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: toStudent ? toStudent.name : req.toStudent })
        const autoRejectTitleEn = t('NOTIFY_AUTO_REJECT_TITLE', 'en')
        const autoRejectContentEn = t('NOTIFY_AUTO_REJECT_CONTENT', 'en', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: toStudent ? toStudent.name : req.toStudent })
        notifyJobs.push(cloud.callFunction({
          name: 'notify',
          data: {
            action: 'send',
            toOpenid: other.openid,
            toRole: other.studentNo,
            type: 'swap',
            title: autoRejectTitle,
            content: autoRejectContent,
            titleEn: autoRejectTitleEn,
            contentEn: autoRejectContentEn,
            relatedId: ''
          }
        }).catch(e => console.error('自动拒绝通知发送失败', e)))
      }
    }

    if (fromStudent) {
      const acceptTitle = t('NOTIFY_ACCEPT_TITLE', 'zh')
      const acceptContent = t('NOTIFY_ACCEPT_CONTENT', 'zh', { name: student.name })
      const acceptTitleEn = t('NOTIFY_ACCEPT_TITLE', 'en')
      const acceptContentEn = t('NOTIFY_ACCEPT_CONTENT', 'en', { name: student.name })
      notifyJobs.push(cloud.callFunction({
        name: 'notify',
        data: {
          action: 'send',
          toOpenid: fromStudent.openid,
          toRole: fromStudent.studentNo,
          type: 'swap',
          title: acceptTitle,
          content: acceptContent,
          titleEn: acceptTitleEn,
          contentEn: acceptContentEn,
          relatedId: ''
        }
      }).catch(e => console.error('互换通过通知发送失败', e)))
    }
    notifyJobs.push(cloud.callFunction({
      name: 'notify',
      data: {
        action: 'send',
        toOpenids: await getAdminOpenids(),
        type: 'admin',
        toRole: 'admin',
        title: t('ADMIN_NOTIFY_ACCEPT_TITLE', 'zh'),
        content: t('ADMIN_NOTIFY_ACCEPT_CONTENT', 'zh', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: toStudent ? toStudent.name : req.toStudent }),
        titleEn: t('ADMIN_NOTIFY_ACCEPT_TITLE', 'en'),
        contentEn: t('ADMIN_NOTIFY_ACCEPT_CONTENT', 'en', { fromName: fromStudent ? fromStudent.name : req.fromStudent, toName: toStudent ? toStudent.name : req.toStudent }),
        relatedId: ''
      }
    }).catch(e => console.error('管理员通知发送失败', e)))
    await Promise.all(notifyJobs)
    await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'swap.accept', params: { from: fromStudent ? fromStudent.name : req.fromStudent } })
    return { code: 0, msg: t('ACCEPTED', lang) }
  }

  return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    const lang = await getLangByOpenid(openid)
    if (event.action === 'apply') return await apply(event, openid)
    if (event.action === 'cancel') return await cancel(event, openid)
    if (event.action === 'respond') return await respond(event, openid)
    return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}
