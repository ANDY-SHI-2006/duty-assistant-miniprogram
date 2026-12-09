const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const ONE_DAY = 24 * 60 * 60 * 1000
const BEIJING = 8 * 3600 * 1000

const dict = {
  zh: {
    NOT_BOUND: '未绑定值日生',
    NOT_GRAB_TIME: '当前不在抢选时间',
    NOT_YOUR_WEEK: '本周不是你的值日周',
    JOB_NOT_EXIST: '工作不存在',
    JOB_TAKEN: '该工作已被抢选',
    ALREADY_GRABBED: '你已抢选过工作',
    SWITCH_SUCCESS: '已换到新工作',
    SWITCH_BLOCKED_SUBMITTED: '你已提交过打卡，不能更换工作',
    SWITCH_BLOCKED_PENDING_SWAP: '你有待处理的互换申请，请先处理或撤销',
    NOTIFY_SWITCH_TITLE: '值日生更换工作',
    NOTIFY_SWITCH_CONTENT: '{name} 将工作从「{oldTitle}」更换为「{newTitle}」',
    GRAB_SUCCESS: '抢选成功',
    GRAB_FAIL: '抢选失败',
    NOT_STARTED: '抢选未开始',
    AUTO_ASSIGN_DONE: '自动分配完成',
    NOTIFY_GRAB_TITLE: '工作已被抢选',
    NOTIFY_GRAB_CONTENT: '{name} 抢选了 {title}',
    NOTIFY_AUTO_TITLE: '值日工作已自动分配',
    NOTIFY_AUTO_CONTENT: '本周你负责：{title}',
    NOTIFY_ADMIN_AUTO_TITLE: '自动分配完成',
    NOTIFY_ADMIN_AUTO_CONTENT: '本周 {count} 位值日生已自动分配工作',
    NOTIFY_ADMIN_JOB_GAP_TITLE: '工作分配缺口提醒',
    NOTIFY_ADMIN_JOB_GAP_CONTENT: '本周有 {count} 项工作无人认领（值日生人数不足）',
    NOTIFY_ADMIN_STUDENT_GAP_TITLE: '工作分配缺口提醒',
    NOTIFY_ADMIN_STUDENT_GAP_CONTENT: '本周有 {count} 名值日生未分配到工作（工作数量不足）',
    NO_PERMISSION: '无管理员权限',
    UNKNOWN_ACTION: '未知操作',
    JOB_SOURCE_GRAB: '抢选',
    JOB_SOURCE_AUTO: '自动分配',
    JOB_SOURCE_SWAP: '互换',
    GRAB_JOB_FLOW_INITIAL: '{source} · 持有者：{holder}',
    GRAB_JOB_FLOW_SWAPPED: '{fromName} 与 {toName} 互换成功'
  },
  en: {
    NOT_BOUND: 'Not bound to a duty student.',
    NOT_GRAB_TIME: 'Grabbing is not open now.',
    NOT_YOUR_WEEK: 'This week is not your duty week.',
    JOB_NOT_EXIST: 'Job does not exist.',
    JOB_TAKEN: 'This job has already been taken.',
    ALREADY_GRABBED: 'You have already grabbed a job.',
    SWITCH_SUCCESS: 'Switched to the new job.',
    SWITCH_BLOCKED_SUBMITTED: 'You have submitted check-ins and cannot switch jobs.',
    SWITCH_BLOCKED_PENDING_SWAP: 'You have a pending swap request. Please handle or cancel it first.',
    NOTIFY_SWITCH_TITLE: 'Student Switched Job',
    NOTIFY_SWITCH_CONTENT: '{name} switched from "{oldTitle}" to "{newTitle}".',
    GRAB_SUCCESS: 'Grabbed successfully.',
    GRAB_FAIL: 'Failed to grab.',
    NOT_STARTED: 'Grabbing has not started.',
    AUTO_ASSIGN_DONE: 'Auto-assignment complete.',
    NOTIFY_GRAB_TITLE: 'Job Grabbed',
    NOTIFY_GRAB_CONTENT: '{name} grabbed {title}.',
    NOTIFY_AUTO_TITLE: 'Duty Job Auto-Assigned',
    NOTIFY_AUTO_CONTENT: 'You are assigned to: {title} this week.',
    NOTIFY_ADMIN_AUTO_TITLE: 'Auto-Assignment Complete',
    NOTIFY_ADMIN_AUTO_CONTENT: '{count} students have been auto-assigned this week.',
    NOTIFY_ADMIN_JOB_GAP_TITLE: 'Assignment Gap Alert',
    NOTIFY_ADMIN_JOB_GAP_CONTENT: '{count} jobs are unclaimed this week (not enough students).',
    NOTIFY_ADMIN_STUDENT_GAP_TITLE: 'Assignment Gap Alert',
    NOTIFY_ADMIN_STUDENT_GAP_CONTENT: '{count} students have no job this week (not enough jobs).',
    NO_PERMISSION: 'No admin permission.',
    UNKNOWN_ACTION: 'Unknown action.',
    JOB_SOURCE_GRAB: 'Grab',
    JOB_SOURCE_AUTO: 'Auto-assigned',
    JOB_SOURCE_SWAP: 'Swap',
    GRAB_JOB_FLOW_INITIAL: '{source} · Holder: {holder}',
    GRAB_JOB_FLOW_SWAPPED: '{fromName} swapped with {toName}'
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

function getWeekStart(date) {
  const d = new Date(new Date(date).getTime() + BEIJING)
  d.setUTCHours(0, 0, 0, 0)
  const day = d.getUTCDay()
  const diff = d.getUTCDate() - (day === 0 ? 6 : day - 1)
  d.setUTCDate(diff)
  return new Date(d.getTime() - BEIJING)
}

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

async function getStudentLang(studentNo) {
  try {
    const { data } = await db.collection('duty_students').where({ studentNo }).get()
    return data.length ? (data[0].lang || 'zh') : 'zh'
  } catch (e) {
    return 'zh'
  }
}

async function getStudentOpenid(studentNo) {
  try {
    const { data } = await db.collection('duty_students').where({ studentNo }).get()
    return data.length ? data[0].openid : ''
  } catch (e) {
    return ''
  }
}

async function listJobs(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = new Date(event.weekStart)

  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== ws.getTime()) {
    return { code: 2, msg: t('NOT_YOUR_WEEK', lang), data: { dutyWeekStart: formatDateOnly(student.dutyWeekStart) } }
  }
  const [jobsRes, assignRes, myAssignRes, swapRes, allStudentsRes, subRes, counterRes, checkpointsRes] = await Promise.all([
    db.collection('job_templates').where({ enabled: true }).orderBy('order', 'asc').get(),
    db.collection('assignments').where({ weekStart: ws }).get(),
    db.collection('assignments').where({ weekStart: ws, studentNo: student.studentNo }).get(),
    db.collection('swap_requests').where({
      weekStart: ws,
      status: 'pending',
      $or: [{ fromStudent: student.studentNo }, { toStudent: student.studentNo }]
    }).orderBy('createdAt', 'desc').get(),
    db.collection('duty_students').limit(500).get(),
    db.collection('submissions').where({ weekStart: ws, status: _.neq('withdrawn') }).get(),
    db.collection('swap_counters').where({ weekStart: ws, fromStudent: student.studentNo }).get(),
    db.collection('checkpoints').where({ enabled: true }).orderBy('order', 'asc').limit(500).get()
  ])
  const nameMap = {}
  for (const s of allStudentsRes.data) nameMap[s.studentNo] = s.name
  const jobTitleMap = {}
  for (const j of jobsRes.data) jobTitleMap[j._id] = { title: j.title, titleEn: j.titleEn || '' }
  const curAssignMap = {}
  for (const a of assignRes.data) curAssignMap[a.studentNo] = a.jobId
  const submittedMap = {}
  for (const s of subRes.data) submittedMap[s.studentNo] = true
  const rejectCountMap = {}
  for (const c of counterRes.data) rejectCountMap[c.toStudent] = c.rejectCount || 0
  const selfSubmitted = !!submittedMap[student.studentNo]
  const window = getWindow(Date.now(), ws)
  const canGrabWindow = window.status === 'grabbing'
  const canApplyWindow = canGrabWindow || window.status === 'swapOnly'
  const cpMap = {}
  for (const c of checkpointsRes.data) {
    if (!cpMap[c.jobId]) cpMap[c.jobId] = []
    cpMap[c.jobId].push({ name: c.name, nameEn: c.nameEn || '' })
  }
  const jobs = jobsRes.data.map(j => {
    const assignment = assignRes.data.find(a => a.jobId === j._id) || null
    return {
      ...j,
      checkpoints: cpMap[j._id] || [],
      assignment: assignment ? {
        ...assignment,
        occupantName: nameMap[assignment.studentNo] || '',
        occupantSubmitted: !!submittedMap[assignment.studentNo],
        pairRejectCount: rejectCountMap[assignment.studentNo] || 0
      } : null
    }
  })
  let myAssignment = myAssignRes.data[0] || null
  if (myAssignment && myAssignment.jobId) {
    const myJob = jobsRes.data.find(j => j._id === myAssignment.jobId)
    if (myJob) myAssignment = { ...myAssignment, jobTitle: myJob.title, jobTitleEn: myJob.titleEn || '' }
  }
  const swapRequests = swapRes.data.map(r => ({
    ...r,
    fromName: nameMap[r.fromStudent] || '',
    toName: nameMap[r.toStudent] || '',
    fromCurrentJob: (curAssignMap[r.fromStudent] && jobTitleMap[curAssignMap[r.fromStudent]]) ? jobTitleMap[curAssignMap[r.fromStudent]] : null
  }))
  const hasPendingSwap = swapRes.data.some(r => r.status === 'pending')
  return {
    code: 0,
    data: {
      student,
      jobs,
      myAssignment,
      swapRequests,
      selfSubmitted,
      canApplyWindow,
      canGrabWindow,
      hasPendingSwap
    }
  }
}

async function grabJob(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = new Date(event.weekStart)

  const window = getWindow(Date.now(), ws)
  if (window.status !== 'grabbing') return { code: -1, msg: t('NOT_GRAB_TIME', lang) }

  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  if (student.dutyWeekStart.getTime() !== ws.getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }

  const pendingSwapRes = await db.collection('swap_requests').where({
    weekStart: ws,
    status: 'pending',
    $or: [{ fromStudent: student.studentNo }, { toStudent: student.studentNo }]
  }).get()
  const hasPendingSwap = pendingSwapRes.data.length > 0

  const transaction = await db.startTransaction()
  try {
    const job = await transaction.collection('job_templates').doc(event.jobId).get()
    if (!job.data || !job.data.enabled) {
      await transaction.rollback()
      return { code: -1, msg: t('JOB_NOT_EXIST', lang) }
    }
    const existing = await transaction.collection('assignments').where({ weekStart: ws, jobId: event.jobId }).get()
    if (existing.data.length) {
      await transaction.rollback()
      return { code: -1, msg: t('JOB_TAKEN', lang) }
    }
    const my = await transaction.collection('assignments').where({ weekStart: ws, studentNo: student.studentNo }).get()
    if (my.data.length) {
      if (hasPendingSwap) {
        await transaction.rollback()
        return { code: -1, msg: t('SWITCH_BLOCKED_PENDING_SWAP', lang) }
      }
      const mySubs = await transaction.collection('submissions').where({ weekStart: ws, studentNo: student.studentNo, status: _.neq('withdrawn') }).get()
      if (mySubs.data.length) {
        await transaction.rollback()
        return { code: -1, msg: t('SWITCH_BLOCKED_SUBMITTED', lang) }
      }
      const myAssignmentId = my.data[0]._id
      const oldJobId = my.data[0].jobId
      await transaction.collection('assignments').doc(myAssignmentId).update({
        data: { jobId: event.jobId, source: '抢选', switchedAt: new Date() }
      })
      await transaction.commit()
      let oldTitle = oldJobId
      try {
        const oldJobRes = await db.collection('job_templates').doc(oldJobId).get()
        oldTitle = oldJobRes.data ? oldJobRes.data.title : oldJobId
        const oldTitleEn = oldJobRes.data && oldJobRes.data.titleEn ? oldJobRes.data.titleEn : oldTitle
        await cloud.callFunction({
          name: 'notify',
          data: {
            action: 'send',
            toOpenids: await getAdminOpenids(),
            type: 'grab',
            toRole: 'admin',
            title: t('NOTIFY_SWITCH_TITLE', 'zh'),
            content: t('NOTIFY_SWITCH_CONTENT', 'zh', { name: student.name, oldTitle, newTitle: job.data.title }),
            titleEn: t('NOTIFY_SWITCH_TITLE', 'en'),
            contentEn: t('NOTIFY_SWITCH_CONTENT', 'en', { name: student.name, oldTitle: oldTitleEn, newTitle: job.data.titleEn || job.data.title }),
            relatedId: ''
          }
        })
      } catch (e) {
        console.error('换岗通知发送失败', e)
      }
      await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'grab.switch', params: { oldJob: oldTitle, newJob: job.data.title } })
      return { code: 0, msg: t('SWITCH_SUCCESS', lang) }
    }
    await transaction.collection('assignments').add({
      data: { weekStart: ws, jobId: event.jobId, studentNo: student.studentNo, source: '抢选', createdAt: new Date() }
    })
    await transaction.commit()
    await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'grab.grab', params: { job: job.data.title } })
    await cloud.callFunction({
      name: 'notify',
      data: {
        action: 'send',
        toOpenids: await getAdminOpenids(),
        type: 'grab',
        toRole: 'admin',
        title: t('NOTIFY_GRAB_TITLE', 'zh'),
        content: t('NOTIFY_GRAB_CONTENT', 'zh', { name: student.name, title: job.data.title }),
        titleEn: t('NOTIFY_GRAB_TITLE', 'en'),
        contentEn: t('NOTIFY_GRAB_CONTENT', 'en', { name: student.name, title: job.data.titleEn || job.data.title }),
        relatedId: ''
      }
    })
    return { code: 0, msg: t('GRAB_SUCCESS', lang) }
  } catch (e) {
    await transaction.rollback().catch(() => {})
    console.error(e)
    return { code: -1, msg: t('GRAB_FAIL', lang) }
  }
}

async function autoAssign(event) {
  try {
    const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  
    const window = getWindow(Date.now(), ws)
    if (window.status === 'waiting') return { code: -1, msg: t('NOT_STARTED', 'zh') }

    const [studentsRes, jobsRes, assignRes] = await Promise.all([
      db.collection('duty_students').where({ dutyWeekStart: ws }).get(),
      db.collection('job_templates').where({ enabled: true }).orderBy('order', 'asc').get(),
      db.collection('assignments').where({ weekStart: ws }).get()
    ])
    const assignedNos = new Set(assignRes.data.map(a => a.studentNo))
    const assignedJobIds = new Set(assignRes.data.map(a => a.jobId))
    const unassignedStudents = studentsRes.data.filter(s => !assignedNos.has(s.studentNo))
    const unassignedJobs = jobsRes.data.filter(j => !assignedJobIds.has(j._id))

    let count = 0
    const pairs = []
    // 通知统一收集为并行任务，单个失败只记日志不影响整体（防止拖垮/超时）
    const notifyJobs = []
    const sendNotify = (data) => {
      notifyJobs.push(cloud.callFunction({ name: 'notify', data }).catch(e => console.error('autoAssign 通知失败', e)))
    }
    for (let i = 0; i < unassignedStudents.length && i < unassignedJobs.length; i++) {
      const s = unassignedStudents[i]
      const j = unassignedJobs[i]
      pairs.push(`${s.name}→${j.title}`)
      await db.collection('assignments').add({
        data: { weekStart: ws, jobId: j._id, studentNo: s.studentNo, source: '自动分配', createdAt: new Date() }
      })
      if (s.studentNo) {
        const title = t('NOTIFY_AUTO_TITLE', 'zh')
        const content = t('NOTIFY_AUTO_CONTENT', 'zh', { title: j.title })
        const titleEn = t('NOTIFY_AUTO_TITLE', 'en')
        const contentEn = t('NOTIFY_AUTO_CONTENT', 'en', { title: j.titleEn || j.title })
        sendNotify({
          action: 'send',
          toOpenid: s.openid,
          toRole: s.studentNo,
          type: 'autoAssign',
          title, content, titleEn, contentEn,
          relatedId: ''
        })
      }
      count++
    }
    if (count > 0) {
      await writeLog({ action: 'grab.autoAssign', params: { pairs: pairs.join('、'), count } })
    }
    const adminOpenids = await getAdminOpenids()
    sendNotify({
      action: 'send',
      toOpenids: adminOpenids,
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_ADMIN_AUTO_TITLE', 'zh'),
      content: t('NOTIFY_ADMIN_AUTO_CONTENT', 'zh', { count }),
      titleEn: t('NOTIFY_ADMIN_AUTO_TITLE', 'en'),
      contentEn: t('NOTIFY_ADMIN_AUTO_CONTENT', 'en', { count }),
      relatedId: ''
    })
    const jobGap = unassignedJobs.length - unassignedStudents.length
    if (jobGap > 0) {
      sendNotify({
        action: 'send',
        toOpenids: adminOpenids,
        type: 'admin',
        toRole: 'admin',
        title: t('NOTIFY_ADMIN_JOB_GAP_TITLE', 'zh'),
        content: t('NOTIFY_ADMIN_JOB_GAP_CONTENT', 'zh', { count: jobGap }),
        titleEn: t('NOTIFY_ADMIN_JOB_GAP_TITLE', 'en'),
        contentEn: t('NOTIFY_ADMIN_JOB_GAP_CONTENT', 'en', { count: jobGap }),
        relatedId: ''
      })
    }
    const studentGap = unassignedStudents.length - unassignedJobs.length
    if (studentGap > 0) {
      sendNotify({
        action: 'send',
        toOpenids: adminOpenids,
        type: 'admin',
        toRole: 'admin',
        title: t('NOTIFY_ADMIN_STUDENT_GAP_TITLE', 'zh'),
        content: t('NOTIFY_ADMIN_STUDENT_GAP_CONTENT', 'zh', { count: studentGap }),
        titleEn: t('NOTIFY_ADMIN_STUDENT_GAP_TITLE', 'en'),
        contentEn: t('NOTIFY_ADMIN_STUDENT_GAP_CONTENT', 'en', { count: studentGap }),
        relatedId: ''
      })
    }
    await Promise.all(notifyJobs)
    return { code: 0, msg: t('AUTO_ASSIGN_DONE', 'zh'), data: { assignedCount: count } }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'Auto-assign skipped due to missing data.' }
  }
}

async function ensureAutoAssigned(event) {
  try {
    const ws = new Date(event.weekStart)
  
    const window = getWindow(Date.now(), ws)
    if (window.status !== 'makeup') return { code: 0, data: { ran: false } }
    const [studentsRes, assignRes] = await Promise.all([
      db.collection('duty_students').where({ dutyWeekStart: ws }).get(),
      db.collection('assignments').where({ weekStart: ws }).get()
    ])
    const assignedNos = new Set(assignRes.data.map(a => a.studentNo))
    const hasUnassigned = studentsRes.data.some(s => !assignedNos.has(s.studentNo))
    if (!hasUnassigned) return { code: 0, data: { ran: false } }
    const res = await autoAssign({ weekStart: ws })
    return { code: res.code, data: { ran: true, result: res } }
  } catch (e) {
    return { code: 0, data: { ran: false } }
  }
}

function formatSource(source, lang) {
  const map = {
    '抢选': 'JOB_SOURCE_GRAB',
    '自动分配': 'JOB_SOURCE_AUTO',
    '互换': 'JOB_SOURCE_SWAP'
  }
  return t(map[source] || 'JOB_SOURCE_SWAP', lang)
}

function formatTime(date, lang) {
  if (!date) return ''
  const t = new Date(new Date(date).getTime() + BEIJING)
  const pad = n => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`
}

function formatDateOnly(date) {
  if (!date) return ''
  const d = new Date(new Date(date).getTime() + BEIJING)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

async function jobFlow(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = new Date(event.weekStart)

  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  if (student.dutyWeekStart.getTime() !== ws.getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }

  const jobId = event.jobId
  if (!jobId) return { code: -1, msg: t('JOB_NOT_EXIST', lang) }

  const [assignRes, swapRes, studentsRes] = await Promise.all([
    db.collection('assignments').where({ weekStart: ws, jobId }).get(),
    db.collection('swap_requests').where({
      weekStart: ws,
      status: 'accepted',
      $or: [{ fromJobId: jobId }, { toJobId: jobId }]
    }).orderBy('handledAt', 'asc').get(),
    db.collection('duty_students').limit(500).get()
  ])

  const nameMap = {}
  for (const s of studentsRes.data) nameMap[s.studentNo] = s.name

  const currentAssignment = assignRes.data[0] || null
  const currentHolder = currentAssignment ? (nameMap[currentAssignment.studentNo] || '') : ''

  const flow = []

  if (swapRes.data.length > 0) {
    const earliestSwap = swapRes.data[0]
    const initialHolderNo = earliestSwap.fromStudent
    const initialHolder = nameMap[initialHolderNo] || ''
    const initialSource = formatSource(currentAssignment ? currentAssignment.source : '', lang)
    flow.push({
      time: currentAssignment ? currentAssignment.createdAt : earliestSwap.createdAt,
      timeStr: formatTime(currentAssignment ? currentAssignment.createdAt : earliestSwap.createdAt, lang),
      text: t('GRAB_JOB_FLOW_INITIAL', lang, { source: initialSource, holder: initialHolder })
    })
  } else {
    const source = formatSource(currentAssignment ? currentAssignment.source : '', lang)
    flow.push({
      time: currentAssignment ? currentAssignment.createdAt : null,
      timeStr: formatTime(currentAssignment ? currentAssignment.createdAt : null, lang),
      text: t('GRAB_JOB_FLOW_INITIAL', lang, { source, holder: currentHolder })
    })
  }

  for (const s of swapRes.data) {
    const fromName = nameMap[s.fromStudent] || ''
    const toName = nameMap[s.toStudent] || ''
    flow.push({
      time: s.handledAt,
      timeStr: formatTime(s.handledAt, lang),
      text: t('GRAB_JOB_FLOW_SWAPPED', lang, { fromName, toName })
    })
  }

  return {
    code: 0,
    data: {
      flow,
      currentHolder
    }
  }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    const lang = await getLangByOpenid(openid)
    if (event.action === 'listJobs') return await listJobs(event, openid)
    if (event.action === 'grabJob') return await grabJob(event, openid)
    // autoAssign 权限闸门：客户端直调必须是管理员；云函数间调用（定时触发器 / notify 转发）OPENID 为空，放行
    // 注意不能放在 autoAssign() 内部——ensureAutoAssigned 是客户端可调 action，内部本地调用 autoAssign，
    // 若闸门在函数内，周四补做阶段学生打开状态页触发的兜底分配会被误拦
    if (event.action === 'autoAssign') {
      if (openid) {
        const admins = await getAdminOpenids()
        if (!admins.includes(openid)) return { code: -1, msg: t('NO_PERMISSION', 'zh') }
      }
      return await autoAssign(event)
    }
    if (event.action === 'ensureAutoAssigned') return await ensureAutoAssigned(event)
    if (event.action === 'jobFlow') return await jobFlow(event, openid)
    return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}
