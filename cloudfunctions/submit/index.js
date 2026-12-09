const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const BEIJING = 8 * 3600 * 1000

const dict = {
  zh: {
    NOT_BOUND: '未绑定值日生',
    NOT_YOUR_WEEK: '本周不是你的值日周',
    UPLOAD_PHOTO: '请上传照片',
    ALREADY_PENDING: '该检查点已有待审批记录，请勿重复提交',
    SUBMIT_SUCCESS: '提交成功',
    NOTE_TOO_LONG: '备注不能超过200字',
    WITHDRAW_SUCCESS: '已撤回',
    WITHDRAW_NOT_FOUND: '提交记录不存在',
    WITHDRAW_NOT_PENDING: '只能撤回审批中的提交',
    WITHDRAW_NO_PERMISSION: '只能撤回自己的提交',
    NOTIFY_TITLE: '待审批检查点照片',
    NOTIFY_CONTENT: '{name} 提交了 {cpName} 照片，请审批',
    NOTIFY_WITHDRAW_TITLE: '提交已撤回',
    NOTIFY_WITHDRAW_CONTENT: '{name} 撤回了「{cpName}」的提交（第{version}版）',
    FB_CONTENT_REQUIRED: '请填写反馈内容',
    FB_TOO_LONG: '反馈内容不能超过500字',
    FB_SUBMITTED: '反馈已提交，管理员会尽快处理',
    NOTIFY_FB_TITLE: '收到新意见反馈',
    NOTIFY_FB_CONTENT: '{name} 提交了一条意见反馈，请查看',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NOT_BOUND: 'Not bound to a duty student.',
    NOT_YOUR_WEEK: 'This week is not your duty week.',
    UPLOAD_PHOTO: 'Please upload at least one photo.',
    ALREADY_PENDING: 'This checkpoint already has a pending submission.',
    SUBMIT_SUCCESS: 'Submitted successfully.',
    NOTE_TOO_LONG: 'Note cannot exceed 200 characters.',
    WITHDRAW_SUCCESS: 'Withdrawn.',
    WITHDRAW_NOT_FOUND: 'Submission not found.',
    WITHDRAW_NOT_PENDING: 'Only pending submissions can be withdrawn.',
    WITHDRAW_NO_PERMISSION: 'You can only withdraw your own submission.',
    NOTIFY_TITLE: 'Checkpoint Photo Pending Review',
    NOTIFY_CONTENT: '{name} submitted photos for {cpName}. Please review.',
    NOTIFY_WITHDRAW_TITLE: 'Submission Withdrawn',
    NOTIFY_WITHDRAW_CONTENT: '{name} withdrew the submission for 「{cpName}」 (version {version}).',
    FB_CONTENT_REQUIRED: 'Please write your feedback.',
    FB_TOO_LONG: 'Feedback cannot exceed 500 characters.',
    FB_SUBMITTED: 'Feedback submitted. Admins will handle it soon.',
    NOTIFY_FB_TITLE: 'New Feedback Received',
    NOTIFY_FB_CONTENT: '{name} submitted a piece of feedback.',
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

function formatDateOnly(date) {
  if (!date) return ''
  const d = new Date(new Date(date).getTime() + BEIJING)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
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

async function listCheckpoints(event, openid) {
  const ws = new Date(event.weekStart)
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', 'zh') }
  const student = stuRes.data[0]
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== ws.getTime()) {
    return { code: 2, msg: t('NOT_YOUR_WEEK', 'zh'), data: { dutyWeekStart: formatDateOnly(student.dutyWeekStart) } }
  }
  const assignRes = await db.collection('assignments').where({ weekStart: ws, studentNo: student.studentNo }).get()
  const assignment = assignRes.data[0] || null
  if (!assignment) {
    return { code: 0, data: { student, assignment: null, checkpoints: [] } }
  }
  const [cpRes, subRes, hasSubmissionRes] = await Promise.all([
    db.collection('checkpoints').where({ enabled: true, jobId: assignment.jobId }).orderBy('order', 'asc').get(),
    db.collection('submissions').where({ weekStart: ws, studentNo: student.studentNo }).orderBy('version', 'desc').get(),
    db.collection('submissions').where({ weekStart: ws, studentNo: student.studentNo }).count()
  ])
  const historyMap = {}
  for (const s of subRes.data) {
    if (!historyMap[s.checkpointId]) historyMap[s.checkpointId] = []
    historyMap[s.checkpointId].push(s)
  }
  const checkpoints = cpRes.data.map(cp => ({
    ...cp,
    latestSubmission: historyMap[cp._id] ? historyMap[cp._id][0] : null,
    history: historyMap[cp._id] || []
  }))
  return { code: 0, data: { student, assignment, checkpoints, hasSubmission: hasSubmissionRes.total > 0 } }
}

async function submitCheckpoint(event, openid) {
  const lang = await getLangByOpenid(openid)
  const { weekStart, checkpointId, photoFileIDs, note } = event
  if (!photoFileIDs || !photoFileIDs.length) return { code: -1, msg: t('UPLOAD_PHOTO', lang) }
  const ws = new Date(weekStart)
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== ws.getTime()) return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }

  const noteText = String(note || '').trim()
  if (noteText.length > 200) return { code: -1, msg: t('NOTE_TOO_LONG', lang) }

  const latestRes = await db.collection('submissions')
    .where({ weekStart: ws, studentNo: student.studentNo, checkpointId })
    .orderBy('version', 'desc')
    .limit(1)
    .get()
  let version = 1
  if (latestRes.data.length) {
    if (latestRes.data[0].status === 'pending') return { code: -1, msg: t('ALREADY_PENDING', lang) }
    version = (latestRes.data[0].version || 1) + 1
  }

  await db.collection('submissions').add({
    data: {
      weekStart: ws,
      studentNo: student.studentNo,
      checkpointId,
      photoFileIDs,
      note: noteText,
      status: 'pending',
      rejectReason: '',
      version,
      submittedAt: new Date(),
      reviewedBy: '',
      reviewedAt: null
    }
  })
  const cpRes = await db.collection('checkpoints').doc(checkpointId).get()
  const cpName = cpRes.data ? cpRes.data.name : '检查点'
  const cpNameEn = cpRes.data ? (cpRes.data.nameEn || cpRes.data.name) : 'checkpoint'
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_TITLE', 'zh'),
      content: t('NOTIFY_CONTENT', 'zh', { name: student.name, cpName }),
      titleEn: t('NOTIFY_TITLE', 'en'),
      contentEn: t('NOTIFY_CONTENT', 'en', { name: student.name, cpName: cpNameEn }),
      relatedId: ''
    }
  })
  await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'submit.submit', params: { checkpoint: cpName, version } })
  return { code: 0, msg: t('SUBMIT_SUCCESS', lang) }
}

async function withdrawSubmission(event, openid) {
  const lang = await getLangByOpenid(openid)
  const { submissionId } = event
  if (!submissionId) return { code: -1, msg: t('WITHDRAW_NOT_FOUND', lang) }
  const subRes = await db.collection('submissions').doc(submissionId).get()
  if (!subRes.data) return { code: -1, msg: t('WITHDRAW_NOT_FOUND', lang) }
  const sub = subRes.data
  if (sub.status !== 'pending') return { code: -1, msg: t('WITHDRAW_NOT_PENDING', lang) }
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length || stuRes.data[0].studentNo !== sub.studentNo) {
    return { code: -1, msg: t('WITHDRAW_NO_PERMISSION', lang) }
  }
  const student = stuRes.data[0]
  if (!student.dutyWeekStart || student.dutyWeekStart.getTime() !== new Date(sub.weekStart).getTime()) {
    return { code: -1, msg: t('NOT_YOUR_WEEK', lang) }
  }
  const cpRes = await db.collection('checkpoints').doc(sub.checkpointId).get()
  const cpName = cpRes.data ? cpRes.data.name : sub.checkpointId
  const cpNameEn = cpRes.data ? (cpRes.data.nameEn || cpRes.data.name) : sub.checkpointId
  await db.collection('submissions').doc(submissionId).update({
    data: { status: 'withdrawn', withdrawnAt: new Date() }
  })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_WITHDRAW_TITLE', 'zh'),
      content: t('NOTIFY_WITHDRAW_CONTENT', 'zh', { name: student.name, cpName, version: sub.version || 1 }),
      titleEn: t('NOTIFY_WITHDRAW_TITLE', 'en'),
      contentEn: t('NOTIFY_WITHDRAW_CONTENT', 'en', { name: student.name, cpName: cpNameEn, version: sub.version || 1 }),
      relatedId: ''
    }
  })
  await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'submit.withdraw', params: { checkpoint: cpName, version: sub.version || 1 } })
  return { code: 0, msg: t('WITHDRAW_SUCCESS', lang) }
}

const FB_CATEGORIES = ['miniprogram', 'arrangement', 'checkpoint', 'other']

async function submitFeedback(event, openid) {
  const lang = await getLangByOpenid(openid)
  const stuRes = await db.collection('duty_students').where({ openid }).get()
  if (!stuRes.data.length) return { code: -1, msg: t('NOT_BOUND', lang) }
  const student = stuRes.data[0]
  const content = String(event.content || '').trim()
  if (!content) return { code: -1, msg: t('FB_CONTENT_REQUIRED', lang) }
  if (content.length > 500) return { code: -1, msg: t('FB_TOO_LONG', lang) }
  const category = FB_CATEGORIES.includes(event.category) ? event.category : 'other'
  const photos = (Array.isArray(event.photos) ? event.photos : []).slice(0, 3)
  const addRes = await db.collection('feedback').add({
    data: {
      studentNo: student.studentNo,
      name: student.name,
      openid,
      category,
      content,
      photos,
      weekStart: student.dutyWeekStart || null,
      status: 'pending',
      reply: '',
      replyAt: null,
      createdAt: new Date()
    }
  })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_FB_TITLE', 'zh'),
      content: t('NOTIFY_FB_CONTENT', 'zh', { name: student.name }),
      titleEn: t('NOTIFY_FB_TITLE', 'en'),
      contentEn: t('NOTIFY_FB_CONTENT', 'en', { name: student.name }),
      relatedId: addRes._id
    }
  }).catch(e => console.error('feedback 通知管理员失败', e))
  await writeLog({ actorNo: student.studentNo, actorName: student.name, action: 'submit.feedback', params: { category } })
  return { code: 0, msg: t('FB_SUBMITTED', lang) }
}

async function listMyFeedback(event, openid) {
  const lang = await getLangByOpenid(openid)
  if (!openid) return { code: -1, msg: t('NOT_BOUND', lang) }
  const res = await db.collection('feedback').where({ openid }).orderBy('createdAt', 'desc').limit(50).get()
  return { code: 0, data: res.data }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    const lang = await getLangByOpenid(openid)
    if (event.action === 'listCheckpoints') return await listCheckpoints(event, openid)
    if (event.action === 'submitCheckpoint') return await submitCheckpoint(event, openid)
    if (event.action === 'withdraw') return await withdrawSubmission(event, openid)
    if (event.action === 'submitFeedback') return await submitFeedback(event, openid)
    if (event.action === 'listMyFeedback') return await listMyFeedback(event, openid)
    return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}
