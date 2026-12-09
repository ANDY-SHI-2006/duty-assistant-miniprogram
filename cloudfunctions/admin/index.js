const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const { randomInt } = require('crypto')
const https = require('https')

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || ''
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 8
const BEIJING = 8 * 3600 * 1000

const dict = {
  zh: {
    NO_PERMISSION: '无管理员权限',
    INIT_DONE: '初始化完成',
    ADDED: '已添加',
    DELETED: '已删除',
    UPDATED: '已更新',
    RECORD_NOT_EXIST: '记录不存在',
    REJECT_REASON_REQUIRED: '打回必须填写理由',
    REVIEW_DONE: '审批完成',
    STUDENT_NOT_EXIST: '值日生不存在',
    UNBOUND: '已解绑',
    NOTIFY_UNBIND_TITLE: '值日生号已解绑',
    NOTIFY_UNBIND_CONTENT: '{name} 的值日生号已被解绑',
    NOTIFY_APPROVE_TITLE: '检查点已通过',
    NOTIFY_APPROVE_CONTENT: '你提交的 {cpName} 检查点已通过',
    NOTIFY_REJECT_TITLE: '检查点被打回',
    NOTIFY_REJECT_CONTENT: '你提交的 {cpName} 检查点被打回，理由：{reason}',
    BATCH_NAME_REQUIRED: '姓名不能为空',
    BATCH_DATE_MISSING: '日期缺失',
    BATCH_DATE_INVALID: '日期格式无效',
    BATCH_DUPLICATE: '同名同周已存在',
    JOB_ID_REQUIRED: '请选择工作',
    JOB_NOT_EXIST: '工作不存在',
    CP_MODEL_REQUIRED: '请上传模范照片',
    NOTIFY_RESET_CODE_TITLE: '本周值日周序号已重置',
    NOTIFY_RESET_CODE_CONTENT: '本周值日周序号已被重置，新序号：{code}。旧序号已失效，请重新发放给值日生。',
    TRANSLATE_TITLE_EMPTY: '请填写中文标题',
    TRANSLATE_FAILED: '翻译失败，请稍后重试',
    MESSAGES_CLEARED: '已清空 {count} 条消息',
    INVITE_CREATED: '邀请码已生成',
    RENAMED: '已改名',
    CANNOT_DELETE_SELF: '不能删除自己',
    CANNOT_DELETE_LAST: '至少保留一名管理员',
    NAME_TAKEN: '该姓名已被其他管理员使用',
    OPENID_EXISTS: '该 openid 已是管理员，无需重复添加',
    FB_REPLY_REQUIRED: '请填写回复内容',
    FB_NOT_FOUND: '反馈记录不存在',
    FB_REPLIED: '已回复',
    FB_RESOLVED: '已标记解决',
    NOTIFY_FB_REPLY_TITLE: '你的反馈有新回复',
    NOTIFY_FB_REPLY_CONTENT: '管理员回复了你的意见反馈：{reply}',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NO_PERMISSION: 'No admin permission.',
    INIT_DONE: 'Initialization complete.',
    ADDED: 'Added.',
    DELETED: 'Deleted.',
    UPDATED: 'Updated.',
    RECORD_NOT_EXIST: 'Record does not exist.',
    REJECT_REASON_REQUIRED: 'Rejection reason is required.',
    REVIEW_DONE: 'Review complete.',
    STUDENT_NOT_EXIST: 'Student does not exist.',
    UNBOUND: 'Unbound.',
    NOTIFY_UNBIND_TITLE: 'Duty Student ID Unbound',
    NOTIFY_UNBIND_CONTENT: '{name}\'s duty student ID has been unbound.',
    NOTIFY_APPROVE_TITLE: 'Checkpoint Approved',
    NOTIFY_APPROVE_CONTENT: 'Your submission for {cpName} has been approved.',
    NOTIFY_REJECT_TITLE: 'Checkpoint Rejected',
    NOTIFY_REJECT_CONTENT: 'Your submission for {cpName} was rejected. Reason: {reason}',
    BATCH_NAME_REQUIRED: 'Name is required.',
    BATCH_DATE_MISSING: 'Date is missing.',
    BATCH_DATE_INVALID: 'Invalid date format.',
    BATCH_DUPLICATE: 'Already exists for this week.',
    JOB_ID_REQUIRED: 'Please select a job.',
    JOB_NOT_EXIST: 'Job does not exist.',
    CP_MODEL_REQUIRED: 'Example photo is required.',
    NOTIFY_RESET_CODE_TITLE: 'Weekly Duty Code Reset',
    NOTIFY_RESET_CODE_CONTENT: 'The weekly duty code has been reset. New code: {code}. The old code is no longer valid; please redistribute the new code to students.',
    TRANSLATE_TITLE_EMPTY: 'Please fill in the Chinese title.',
    TRANSLATE_FAILED: 'Translation failed. Please try again later.',
    MESSAGES_CLEARED: 'Cleared {count} messages.',
    INVITE_CREATED: 'Invite code generated.',
    RENAMED: 'Renamed.',
    CANNOT_DELETE_SELF: 'You cannot delete yourself.',
    CANNOT_DELETE_LAST: 'At least one admin must remain.',
    NAME_TAKEN: 'This name is already used by another admin.',
    OPENID_EXISTS: 'This openid is already an admin.',
    FB_REPLY_REQUIRED: 'Please write a reply.',
    FB_NOT_FOUND: 'Feedback not found.',
    FB_REPLIED: 'Replied.',
    FB_RESOLVED: 'Marked as resolved.',
    NOTIFY_FB_REPLY_TITLE: 'Your Feedback Got a Reply',
    NOTIFY_FB_REPLY_CONTENT: 'An admin replied to your feedback: {reply}',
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

async function getAdminName(openid) {
  try {
    const { data } = await db.collection('admins').where({ openid }).get()
    return data.length ? (data[0].name || '') : ''
  } catch (e) {
    return ''
  }
}

async function opLogs(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const { data } = await db.collection('op_logs').orderBy('createdAt', 'desc').limit(300).get()
  return { code: 0, data }
}

const COLLECTIONS = ['admins', 'duty_students', 'week_codes', 'job_templates', 'assignments', 'swap_requests', 'swap_counters', 'checkpoints', 'submissions', 'messages', 'locks', 'visitors', 'api_usage', 'op_logs', 'chat_messages', 'chat_reads', 'feedback']

const SEED_JOBS = [
  { title: '灶台清洁', content: '清除灶台油污与食物残渣', order: 1 },
  { title: '水槽清理', content: '清理水槽积水、厨余，防止堵塞', order: 2 },
  { title: '台面架子整理', content: '物品归位、擦拭台面架子', order: 3 },
  { title: '冰箱检查', content: '检查标签、丢弃过期物品、拍照公示无标签物品', order: 4 },
  { title: '地面桌椅', content: '清扫地面、擦净桌椅', order: 5 }
]

function getWeekStart(date) {
  const d = new Date(new Date(date).getTime() + BEIJING)
  d.setUTCHours(0, 0, 0, 0)
  const day = d.getUTCDay()
  const diff = d.getUTCDate() - (day === 0 ? 6 : day - 1)
  d.setUTCDate(diff)
  return new Date(d.getTime() - BEIJING)
}

function parseBeijingDate(str) {
  const [y, m, d] = String(str).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) - BEIJING)
}

function fmtBeijing(date) {
  if (!date) return ''
  const t = new Date(new Date(date).getTime() + BEIJING)
  const pad = n => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`
}

function randomCode(length) {
  let s = ''
  for (let i = 0; i < length; i++) s += CODE_CHARS[randomInt(CODE_CHARS.length)]
  return s
}

async function getLangByOpenid(openid) {
  if (!openid) return 'zh'
  try {
    const { data } = await db.collection('admins').where({ openid }).get()
    if (data.length) return data[0].lang || 'zh'
    const stu = await db.collection('duty_students').where({ openid }).get()
    return stu.data.length ? (stu.data[0].lang || 'zh') : 'zh'
  } catch (e) {
    return 'zh'
  }
}

function normalizeOpenid(v) {
  return String(v || '').replace(/[^A-Za-z0-9]/g, '')
}

async function isAdmin(openid) {
  if (!openid) return false
  try {
    const target = normalizeOpenid(openid)
    const { data } = await db.collection('admins').get()
    return data.some(x => normalizeOpenid(x.openid) === target)
  } catch (e) {
    return false
  }
}

async function checkAdmin(openid, lang) {
  if (!await isAdmin(openid)) return { code: -1, msg: t('NO_PERMISSION', lang || 'zh') }
  return null
}

async function getAdminOpenids() {
  try {
    const { data } = await db.collection('admins').get()
    return data.map(x => String(x.openid || '').trim()).filter(Boolean)
  } catch (e) {
    return []
  }
}

async function init(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  for (const c of COLLECTIONS) {
    try { await db.createCollection(c) } catch (e) {}
  }
  const countRes = await db.collection('job_templates').count()
  if (countRes.total === 0) {
    for (const j of SEED_JOBS) {
      await db.collection('job_templates').add({ data: { ...j, enabled: true, createdAt: new Date() } })
    }
  }
  return { code: 0, msg: t('INIT_DONE', lang) }
}

async function checkAdminStatus(event, openid) {
  // 二次诊断版：输出两边字符串的长度和字符编码，精确定位差异字符
  const norm = v => String(v || '').replace(/[^A-Za-z0-9]/g, '')
  let debug = {}
  try {
    const all = await db.collection('admins').get()
    const rec = all.data[0] || {}
    debug = {
      received: String(openid || ''),
      receivedLen: String(openid || '').length,
      normReceived: norm(openid),
      record: String(rec.openid || ''),
      recordLen: String(rec.openid || '').length,
      normRecord: norm(rec.openid || ''),
      recordCharCodes: Array.from(String(rec.openid || '')).map(c => c.charCodeAt(0)),
      receivedCharCodes: Array.from(String(openid || '')).map(c => c.charCodeAt(0))
    }
  } catch (e) {
    debug = { error: String(e && e.message || e) }
  }
  return { code: 0, data: { isAdmin: await isAdmin(openid), debug } }
}

async function generateWeekCode(event, openid) {
  const lang = await getLangByOpenid(openid)
  if (openid) {
    const err = await checkAdmin(openid, lang)
    if (err) return err
  }
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  const exist = await db.collection('week_codes').where({ weekStart: ws }).get()
  if (exist.data.length) return { code: 0, data: { weekStart: ws, code: exist.data[0].code } }
  let code, dup = true
  while (dup) {
    code = randomCode(CODE_LENGTH)
    const c = await db.collection('week_codes').where({ weekStart: ws, code }).count()
    if (c.total === 0) dup = false
  }
  await db.collection('week_codes').add({ data: { weekStart: ws, code, createdAt: new Date() } })
  return { code: 0, data: { weekStart: ws, code } }
}

async function resetWeekCode(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  const exist = await db.collection('week_codes').where({ weekStart: ws }).get()
  for (const r of exist.data) {
    try { await db.collection('week_codes').doc(r._id).remove() } catch (e) {}
  }
  let code, dup = true
  while (dup) {
    code = randomCode(CODE_LENGTH)
    const c = await db.collection('week_codes').where({ weekStart: ws, code }).count()
    if (c.total === 0) dup = false
  }
  await db.collection('week_codes').add({ data: { weekStart: ws, code, createdAt: new Date() } })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_RESET_CODE_TITLE', 'zh'),
      content: t('NOTIFY_RESET_CODE_CONTENT', 'zh', { code }),
      titleEn: t('NOTIFY_RESET_CODE_TITLE', 'en'),
      contentEn: t('NOTIFY_RESET_CODE_CONTENT', 'en', { code }),
      relatedId: ''
    }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.weekCode.reset', params: {} })
  return { code: 0, data: { weekStart: ws, code } }
}

async function addDutyStudent(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = parseBeijingDate(event.dutyWeekStart)
  let no, dup = true
  while (dup) {
    no = randomCode(CODE_LENGTH)
    const c = await db.collection('duty_students').where({ studentNo: no }).count()
    if (c.total === 0) dup = false
  }
  await db.collection('duty_students').add({
    data: { studentNo: no, name: event.name, openid: '', dutyWeekStart: ws, createdAt: new Date() }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.student.add', params: { name: event.name, week: event.dutyWeekStart } })
  return { code: 0, data: { studentNo: no }, msg: t('ADDED', lang) }
}

function isValidDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false
  const [y, m, d] = str.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

async function batchAddStudents(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const text = String(event.text || '')
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const results = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const parts = line.split(/[\t,，\s]+/).filter(Boolean)
    const name = parts[0] ? parts[0].trim() : ''
    if (!name) {
      results.push({ line: i + 1, name: line, ok: false, reason: t('BATCH_NAME_REQUIRED', lang) })
      continue
    }
    const dateStr = parts[1] ? parts[1].trim() : ''
    if (!dateStr) {
      results.push({ line: i + 1, name, ok: false, reason: t('BATCH_DATE_MISSING', lang) })
      continue
    }
    if (!isValidDate(dateStr)) {
      results.push({ line: i + 1, name, ok: false, reason: t('BATCH_DATE_INVALID', lang) })
      continue
    }
    const ws = parseBeijingDate(dateStr)
    const exist = await db.collection('duty_students').where({ name, dutyWeekStart: ws }).count()
    if (exist.total > 0) {
      results.push({ line: i + 1, name, ok: false, reason: t('BATCH_DUPLICATE', lang) })
      continue
    }
    let no, dup = true
    while (dup) {
      no = randomCode(CODE_LENGTH)
      const c = await db.collection('duty_students').where({ studentNo: no }).count()
      if (c.total === 0) dup = false
    }
    await db.collection('duty_students').add({
      data: { studentNo: no, name, openid: '', dutyWeekStart: ws, createdAt: new Date() }
    })
    results.push({ line: i + 1, name, ok: true, studentNo: no })
  }
  const okCount = results.filter(r => r.ok).length
  if (okCount > 0) {
    await writeLog({ actorName: await getAdminName(openid), action: 'admin.student.batchAdd', params: { count: okCount } })
  }
  return { code: 0, data: { results } }
}

async function listDutyStudents(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  let query = db.collection('duty_students')
  if (event.dutyWeekStart) {
    const ws = parseBeijingDate(event.dutyWeekStart)
    const dayStart = ws.getTime()
    const dayEnd = dayStart + 24 * 60 * 60 * 1000
    query = query.where({ dutyWeekStart: _.gte(new Date(dayStart)).and(_.lt(new Date(dayEnd))) })
  }
  const { data } = await query.orderBy('createdAt', 'desc').limit(500).get()
  return { code: 0, data }
}

async function studentProgress(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = event.dutyWeekStart ? parseBeijingDate(event.dutyWeekStart) : getWeekStart(new Date())
  const dayStart = ws.getTime()
  const dayEnd = dayStart + 24 * 60 * 60 * 1000
  const wsRange = _.gte(new Date(dayStart)).and(_.lt(new Date(dayEnd)))
  const [studentsRes, assignmentsRes, checkpointsRes, submissionsRes, jobsRes] = await Promise.all([
    db.collection('duty_students').where({ dutyWeekStart: wsRange }).get(),
    db.collection('assignments').where({ weekStart: ws }).get(),
    db.collection('checkpoints').where({ enabled: true }).get(),
    db.collection('submissions').where({ weekStart: ws }).get(),
    db.collection('job_templates').get()
  ])
  const jobTitleMap = {}
  for (const j of jobsRes.data) jobTitleMap[j._id] = { title: j.title, titleEn: j.titleEn || '' }
  const assignmentMap = {}
  for (const a of assignmentsRes.data) assignmentMap[a.studentNo] = a
  const checkpointsByJob = {}
  for (const cp of checkpointsRes.data) {
    if (!checkpointsByJob[cp.jobId]) checkpointsByJob[cp.jobId] = []
    checkpointsByJob[cp.jobId].push(cp)
  }
  const submissionsByStudent = {}
  for (const s of submissionsRes.data) {
    if (!submissionsByStudent[s.studentNo]) submissionsByStudent[s.studentNo] = []
    submissionsByStudent[s.studentNo].push(s)
  }
  const list = studentsRes.data.map(s => {
    const assignment = assignmentMap[s.studentNo] || null
    if (!assignment) {
      return { studentNo: s.studentNo, name: s.name, status: 'notGrabbed' }
    }
    const total = (checkpointsByJob[assignment.jobId] || []).length
    const subs = submissionsByStudent[s.studentNo] || []
    const approved = subs.filter(x => x.status === 'approved').length
    const jobInfo = jobTitleMap[assignment.jobId] || { title: '', titleEn: '' }
    const jobTitle = jobInfo.title
    const jobTitleEn = jobInfo.titleEn
    let status = 'notStarted'
    if (total === 0) status = 'noCheckpoints'
    else if (approved >= total) status = 'completed'
    else if (approved > 0) status = 'inProgress'
    return { studentNo: s.studentNo, name: s.name, status, approved, total, jobTitle, jobTitleEn }
  })
  return { code: 0, data: list }
}

async function deleteDutyStudent(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const delStuRes = await db.collection('duty_students').doc(event.studentId).get()
  await db.collection('duty_students').doc(event.studentId).remove()
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.student.delete', params: { name: delStuRes.data ? delStuRes.data.name : event.studentId } })
  return { code: 0, msg: t('DELETED', lang) }
}

async function unbindStudent(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const stuRes = await db.collection('duty_students').doc(event.studentId).get()
  if (!stuRes.data) return { code: -1, msg: t('STUDENT_NOT_EXIST', lang) }
  const student = stuRes.data
  await db.collection('duty_students').doc(event.studentId).update({ data: { openid: '' } })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenids: await getAdminOpenids(),
      type: 'admin',
      toRole: 'admin',
      title: t('NOTIFY_UNBIND_TITLE', 'zh'),
      content: t('NOTIFY_UNBIND_CONTENT', 'zh', { name: student.name }),
      titleEn: t('NOTIFY_UNBIND_TITLE', 'en'),
      contentEn: t('NOTIFY_UNBIND_CONTENT', 'en', { name: student.name }),
      relatedId: ''
    }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.student.unbind', params: { name: student.name } })
  return { code: 0, msg: t('UNBOUND', lang) }
}

async function listJobs(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const { data } = await db.collection('job_templates').orderBy('order', 'asc').get()
  return { code: 0, data }
}

async function addJob(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  await db.collection('job_templates').add({
    data: { title: event.title, titleEn: event.titleEn || '', content: event.content, contentEn: event.contentEn || '', order: event.order || 0, enabled: true, createdAt: new Date() }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.job.add', params: { title: event.title } })
  return { code: 0, msg: t('ADDED', lang) }
}

async function updateJob(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const data = {}
  if (event.title !== undefined) data.title = event.title
  if (event.titleEn !== undefined) data.titleEn = event.titleEn || ''
  if (event.content !== undefined) data.content = event.content
  if (event.contentEn !== undefined) data.contentEn = event.contentEn || ''
  if (event.order !== undefined) data.order = event.order
  if (event.enabled !== undefined) data.enabled = event.enabled
  await db.collection('job_templates').doc(event.jobId).update({ data })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.job.update', params: { title: event.title || event.jobId } })
  return { code: 0, msg: t('UPDATED', lang) }
}

async function deleteJob(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const delJobRes = await db.collection('job_templates').doc(event.jobId).get()
  await db.collection('job_templates').doc(event.jobId).remove()
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.job.delete', params: { title: delJobRes.data ? delJobRes.data.title : event.jobId } })
  return { code: 0, msg: t('DELETED', lang) }
}

async function listCheckpoints(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const { data } = await db.collection('checkpoints').orderBy('order', 'asc').get()
  return { code: 0, data }
}

async function addCheckpoint(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  if (!event.jobId) return { code: -1, msg: t('JOB_ID_REQUIRED', lang) }
  const job = await db.collection('job_templates').doc(event.jobId).get()
  if (!job.data) return { code: -1, msg: t('JOB_NOT_EXIST', lang) }
  const modelPhotoFileIDs = (Array.isArray(event.modelPhotoFileIDs) && event.modelPhotoFileIDs.length)
    ? event.modelPhotoFileIDs
    : (event.modelPhotoFileID ? [event.modelPhotoFileID] : [])
  if (!modelPhotoFileIDs.length) return { code: -1, msg: t('CP_MODEL_REQUIRED', lang) }
  await db.collection('checkpoints').add({
    data: {
      name: event.name,
      nameEn: event.nameEn || '',
      description: event.description,
      descriptionEn: event.descriptionEn || '',
      modelPhotoFileID: modelPhotoFileIDs[0],
      modelPhotoFileIDs,
      jobId: event.jobId,
      order: event.order || 0,
      enabled: true,
      createdAt: new Date()
    }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.cp.add', params: { name: event.name } })
  return { code: 0, msg: t('ADDED', lang) }
}

async function updateCheckpoint(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const data = {}
  if (event.name !== undefined) data.name = event.name
  if (event.nameEn !== undefined) data.nameEn = event.nameEn || ''
  if (event.description !== undefined) data.description = event.description
  if (event.descriptionEn !== undefined) data.descriptionEn = event.descriptionEn || ''
  if (event.modelPhotoFileIDs !== undefined) {
    if (!Array.isArray(event.modelPhotoFileIDs) || !event.modelPhotoFileIDs.length) return { code: -1, msg: t('CP_MODEL_REQUIRED', lang) }
    data.modelPhotoFileIDs = event.modelPhotoFileIDs
    data.modelPhotoFileID = event.modelPhotoFileIDs[0]
  } else if (event.modelPhotoFileID !== undefined) {
    if (!event.modelPhotoFileID) return { code: -1, msg: t('CP_MODEL_REQUIRED', lang) }
    data.modelPhotoFileID = event.modelPhotoFileID
    data.modelPhotoFileIDs = [event.modelPhotoFileID]
  }
  if (event.jobId !== undefined) {
    if (!event.jobId) return { code: -1, msg: t('JOB_ID_REQUIRED', lang) }
    const job = await db.collection('job_templates').doc(event.jobId).get()
    if (!job.data) return { code: -1, msg: t('JOB_NOT_EXIST', lang) }
    data.jobId = event.jobId
  }
  if (event.order !== undefined) data.order = event.order
  if (event.enabled !== undefined) data.enabled = event.enabled
  await db.collection('checkpoints').doc(event.checkpointId).update({ data })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.cp.update', params: { name: event.name || event.checkpointId } })
  return { code: 0, msg: t('UPDATED', lang) }
}

async function deleteCheckpoint(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const delCpRes = await db.collection('checkpoints').doc(event.checkpointId).get()
  await db.collection('checkpoints').doc(event.checkpointId).remove()
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.cp.delete', params: { name: delCpRes.data ? delCpRes.data.name : event.checkpointId } })
  return { code: 0, msg: t('DELETED', lang) }
}

async function listSubmissions(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  const where = { weekStart: ws }
  if (event.status) where.status = event.status
  const { data } = await db.collection('submissions').where(where).orderBy('submittedAt', 'desc').limit(200).get()
  const list = []
  for (const s of data) {
    const [stu, cp] = await Promise.all([
      db.collection('duty_students').where({ studentNo: s.studentNo }).get(),
      db.collection('checkpoints').doc(s.checkpointId).get()
    ])
    list.push({
      ...s,
      studentName: stu.data.length ? stu.data[0].name : s.studentNo,
      checkpointName: cp.data ? cp.data.name : s.checkpointId,
      checkpointDescription: cp.data ? cp.data.description : '',
      checkpointModelPhotoFileID: cp.data ? cp.data.modelPhotoFileID : '',
      checkpointModelPhotoFileIDs: cp.data ? (Array.isArray(cp.data.modelPhotoFileIDs) && cp.data.modelPhotoFileIDs.length ? cp.data.modelPhotoFileIDs : (cp.data.modelPhotoFileID ? [cp.data.modelPhotoFileID] : [])) : []
    })
  }
  return { code: 0, data: list }
}

async function reviewSubmission(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  if (event.reviewAction === 'reject' && !event.reason) return { code: -1, msg: t('REJECT_REASON_REQUIRED', lang) }
  const subRes = await db.collection('submissions').doc(event.submissionId).get()
  if (!subRes.data) return { code: -1, msg: t('RECORD_NOT_EXIST', lang) }
  const sub = subRes.data
  const status = event.reviewAction === 'approve' ? 'approved' : 'rejected'
  await db.collection('submissions').doc(event.submissionId).update({
    data: { status, rejectReason: event.reason || '', reviewedBy: openid, reviewedAt: new Date() }
  })
  const stuRes = await db.collection('duty_students').where({ studentNo: sub.studentNo }).get()
  const cpRes = await db.collection('checkpoints').doc(sub.checkpointId).get()
  const cpName = cpRes.data ? cpRes.data.name : sub.checkpointId
  const cpNameEn = cpRes.data ? (cpRes.data.nameEn || cpRes.data.name) : sub.checkpointId
  const msgKey = status === 'approved' ? 'NOTIFY_APPROVE' : 'NOTIFY_REJECT'
  const title = t(`${msgKey}_TITLE`, 'zh')
  const content = t(`${msgKey}_CONTENT`, 'zh', { cpName, reason: event.reason || '-' })
  const titleEn = t(`${msgKey}_TITLE`, 'en')
  const contentEn = t(`${msgKey}_CONTENT`, 'en', { cpName: cpNameEn, reason: event.reason || '-' })
  if (stuRes.data.length) {
    await cloud.callFunction({
      name: 'notify',
      data: { action: 'send', toOpenid: stuRes.data[0].openid, toRole: stuRes.data[0].studentNo, type: 'duty', title, content, titleEn, contentEn, relatedId: '' }
    })
  }
  await writeLog({ actorName: await getAdminName(openid), action: status === 'approved' ? 'admin.review.approve' : 'admin.review.reject', params: { student: stuRes.data.length ? stuRes.data[0].name : sub.studentNo, checkpoint: cpName, reason: event.reason || '' } })
  return { code: 0, msg: t('REVIEW_DONE', lang) }
}

async function swapLog(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  const { data } = await db.collection('swap_requests').where({ weekStart: ws }).orderBy('createdAt', 'desc').limit(200).get()
  const nos = [...new Set(data.flatMap(r => [r.fromStudent, r.toStudent]))]
  const nameMap = {}
  if (nos.length) {
    const { data: students } = await db.collection('duty_students').where({ studentNo: _.in(nos) }).limit(500).get()
    for (const s of students) nameMap[s.studentNo] = s.name
  }
  return { code: 0, data: data.map(r => ({ ...r, fromName: nameMap[r.fromStudent] || '', toName: nameMap[r.toStudent] || '' })) }
}

async function dashboard(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const ws = event.weekStart ? new Date(event.weekStart) : getWeekStart(new Date())
  const dayStart = ws.getTime()
  const dayEnd = dayStart + 24 * 60 * 60 * 1000
  const wsRange = _.gte(new Date(dayStart)).and(_.lt(new Date(dayEnd)))
  const [students, jobs, assignments, pendingSubs, approvedSubs, pendingSwaps] = await Promise.all([
    db.collection('duty_students').where({ dutyWeekStart: wsRange }).count(),
    db.collection('job_templates').where({ enabled: true }).count(),
    db.collection('assignments').where({ weekStart: wsRange }).count(),
    db.collection('submissions').where({ weekStart: ws, status: 'pending' }).count(),
    db.collection('submissions').where({ weekStart: ws, status: 'approved' }).count(),
    db.collection('swap_requests').where({ weekStart: ws, status: 'pending' }).count()
  ])
  let lastCleanup = null
  try {
    const r = await db.collection('op_logs').where({ action: 'system.cleanup' }).orderBy('createdAt', 'desc').limit(1).get()
    if (r.data.length) lastCleanup = { createdAt: r.data[0].createdAt, params: r.data[0].params || {} }
  } catch (e) {}
  return {
    code: 0,
    data: {
      weekStart: ws,
      totalStudents: students.total,
      totalJobs: jobs.total,
      assigned: assignments.total,
      unassignedStudents: students.total - assignments.total,
      unclaimedJobs: jobs.total - assignments.total,
      pendingSubmissions: pendingSubs.total,
      approvedSubmissions: approvedSubs.total,
      pendingSwaps: pendingSwaps.total,
      pushQuota: await getAdminPushQuota(openid),
      lastCleanup
    }
  }
}

async function getAdminPushQuota(openid) {
  try {
    const r = await db.collection('admins').where({ openid }).get()
    return r.data.length ? (r.data[0].pushQuota || 0) : 0
  } catch (e) {
    return 0
  }
}

// 管理员补充推送额度（前端在点击手势内完成静默授权后调用，计数 +1）
async function recordSubscribe(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const r = await db.collection('admins').where({ openid }).get()
  if (!r.data.length) return { code: -1, msg: t('NO_PERMISSION', lang) }
  const quota = (r.data[0].pushQuota || 0) + 1
  await db.collection('admins').doc(r.data[0]._id).update({ data: { pushQuota: quota } })
  return { code: 0, data: { pushQuota: quota } }
}

async function listAdmins(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const { data } = await db.collection('admins').get()
  return { code: 0, data }
}

async function addAdmin(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const newOpenid = String(event.openid || '').trim()
  const name = String(event.name || '').trim()
  if (!newOpenid || !name) return { code: -1, msg: t('BATCH_NAME_REQUIRED', lang) }
  // 防重复：同 openid 不重复添加
  const openidDup = await db.collection('admins').where({ openid: newOpenid }).count()
  if (openidDup.total > 0) return { code: -1, msg: t('OPENID_EXISTS', lang) }
  // 防重复：姓名不与其他管理员相同
  const nameDup = await db.collection('admins').where({ name, openid: _.neq('') }).count()
  if (nameDup.total > 0) return { code: -1, msg: t('NAME_TAKEN', lang) }
  await db.collection('admins').add({ data: { openid: newOpenid, name, createdAt: new Date() } })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.admin.add', params: { name } })
  return { code: 0, msg: t('ADDED', lang) }
}

async function deleteAdmin(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const delAdminRes = await db.collection('admins').doc(event.adminId).get()
  const target = delAdminRes.data
  if (target && target.openid) {
    // 未使用的邀请码不受以下两条限制；正式管理员：不能删自己、至少保留一人
    if (String(target.openid) === String(openid)) return { code: -1, msg: t('CANNOT_DELETE_SELF', lang) }
    const realAdmins = await db.collection('admins').where({ openid: _.neq('') }).count()
    if (realAdmins.total <= 1) return { code: -1, msg: t('CANNOT_DELETE_LAST', lang) }
  }
  await db.collection('admins').doc(event.adminId).remove()
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.admin.delete', params: { name: target ? (target.name || target.inviteCode) : event.adminId } })
  return { code: 0, msg: t('DELETED', lang) }
}

async function renameDutyStudent(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const name = String(event.name || '').trim()
  if (!name) return { code: -1, msg: t('BATCH_NAME_REQUIRED', lang) }
  const { data: doc } = await db.collection('duty_students').doc(event.studentId).get().catch(() => ({ data: null }))
  if (!doc) return { code: -1, msg: t('STUDENT_NOT_EXIST', lang) }
  // 同一周内不允许与现有值日生同名
  const dup = await db.collection('duty_students').where({ name, weekStart: doc.weekStart, _id: _.neq(event.studentId) }).count()
  if (dup.total > 0) return { code: -1, msg: t('BATCH_DUPLICATE', lang) }
  await db.collection('duty_students').doc(event.studentId).update({ data: { name } })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.student.rename', params: { oldName: doc.name, name } })
  return { code: 0, msg: t('RENAMED', lang) }
}

async function createAdminInvite(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  // 单码制：生成新码前删除所有未使用旧码
  await db.collection('admins').where({ openid: '' }).remove()
  let code, dup = true
  while (dup) {
    code = randomCode(CODE_LENGTH)
    const c = await db.collection('admins').where({ inviteCode: code, openid: '' }).count()
    if (c.total === 0) dup = false
  }
  // 3 小时时效：过期即废（兑换时校验；周一清除仅作残留保洁）
  await db.collection('admins').add({ data: { openid: '', inviteCode: code, name: '', createdAt: new Date(), expireAt: new Date(Date.now() + 3 * 3600 * 1000) } })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.invite.create', params: { code } })
  return { code: 0, data: { inviteCode: code }, msg: t('INVITE_CREATED', lang) }
}

async function renameAdmin(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const name = String(event.name || '').trim()
  if (!name) return { code: -1, msg: t('BATCH_NAME_REQUIRED', lang) }
  // 不允许改成与其他管理员相同的名字（排除自己）
  const dup = await db.collection('admins').where({ name, openid: _.neq(''), _id: _.neq(event.adminId) }).count()
  if (dup.total > 0) return { code: -1, msg: t('NAME_TAKEN', lang) }
  await db.collection('admins').doc(event.adminId).update({ data: { name } })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.admin.rename', params: { name } })
  return { code: 0, msg: t('RENAMED', lang) }
}

async function clearMessages(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const scope = event.scope || 'all'
  let query
  if (scope === 'admin') query = { toRole: 'admin' }
  else if (scope === 'student') query = { toRole: _.neq('admin') }
  else query = { _id: _.exists(true) }
  const res = await db.collection('messages').where(query).remove()
  const count = res.stats ? res.stats.removed : 0
  return { code: 0, msg: t('MESSAGES_CLEARED', lang, { count }) }
}

function maskOpenid(id) {
  const s = String(id || '')
  if (s.length <= 8) return s
  return s.slice(0, 4) + '...' + s.slice(-4)
}

async function recordVisitor(event, openid) {
  if (!openid) return { code: 0 }
  try {
    const { data } = await db.collection('visitors').where({ openid }).limit(1).get()
    const now = new Date()
    if (data.length) {
      await db.collection('visitors').doc(data[0]._id).update({ data: { lastVisitAt: now } })
    } else {
      await db.collection('visitors').add({ data: { openid, lastVisitAt: now, createdAt: now } })
    }
  } catch (e) {
    console.error('recordVisitor error', e)
  }
  return { code: 0 }
}

async function listVisitors(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  try {
    const [{ data: visitors }, { data: admins }, { data: boundStudents }] = await Promise.all([
      db.collection('visitors').orderBy('lastVisitAt', 'desc').limit(500).get(),
      db.collection('admins').get(),
      db.collection('duty_students').where({ openid: _.neq('') }).limit(1000).get()
    ])
    const adminOpenids = new Set(admins.map(x => String(x.openid || '').trim()).filter(Boolean))
    const nameByOpenid = {}
    boundStudents.forEach(s => { const k = String(s.openid || '').trim(); if (k && s.name) nameByOpenid[k] = s.name })
    const list = visitors
      .filter(v => !adminOpenids.has(String(v.openid || '').trim()))
      .map(v => {
        const nm = nameByOpenid[String(v.openid || '').trim()] || ''
        return {
          openid: v.openid,
          name: nm,
          lastVisitAt: v.lastVisitAt,
          maskedOpenid: nm ? `${nm}（${maskOpenid(v.openid)}）` : maskOpenid(v.openid),
          timeStr: v.lastVisitAt ? fmtBeijing(v.lastVisitAt) : ''
        }
      })
    return { code: 0, data: list }
  } catch (e) {
    console.error('listVisitors error', e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}

async function listAllVisitors(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  try {
    const [{ data }, { data: boundStudents }] = await Promise.all([
      db.collection('visitors').orderBy('lastVisitAt', 'desc').limit(500).get(),
      db.collection('duty_students').where({ openid: _.neq('') }).limit(1000).get()
    ])
    const nameByOpenid = {}
    boundStudents.forEach(s => { const k = String(s.openid || '').trim(); if (k && s.name) nameByOpenid[k] = s.name })
    const list = data.map(v => {
      const nm = nameByOpenid[String(v.openid || '').trim()] || ''
      return {
        openid: v.openid,
        name: nm,
        lastVisitAt: v.lastVisitAt,
        maskedOpenid: nm ? `${nm}（${maskOpenid(v.openid)}）` : maskOpenid(v.openid),
        timeStr: v.lastVisitAt ? fmtBeijing(v.lastVisitAt) : ''
      }
    })
    return { code: 0, data: list }
  } catch (e) {
    console.error('listAllVisitors error', e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}

function callDeepSeekTranslate(title, content) {
  return new Promise((resolve, reject) => {
    if (!DEEPSEEK_API_KEY) return reject(new Error('DEEPSEEK_API_KEY is not configured'))
    const userPrompt = content ? `标题：${title}\n内容：${content}` : `标题：${title}`
    const data = JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'system',
          content: '你是校园值日管理系统的翻译助手。请将用户提供的值日工作中文标题和内容翻译成简洁、地道的英文，用于微信小程序展示。只返回 JSON 格式，不要包含任何解释、markdown 代码块或其他内容。如果提供了内容，返回 {"titleEn":"...","contentEn":"..."}；如果只有标题没有内容，只返回 {"titleEn":"..."}。'
        },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.3
    })
    const options = {
      hostname: 'api.deepseek.com',
      path: '/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
        'Content-Length': Buffer.byteLength(data)
      }
    }
    const req = https.request(options, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { body += chunk })
      res.on('end', () => {
        try {
          const json = JSON.parse(body)
          const message = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content
          if (!message) return reject(new Error('Empty response'))
          const clean = message.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim()
          const parsed = JSON.parse(clean)
          resolve(parsed)
        } catch (e) {
          reject(e)
        }
      })
    })
    req.on('error', reject)
    req.write(data)
    req.end()
  })
}

async function checkApiUsageAlert(openid) {
  try {
    const now = new Date()
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)
    const { total } = await db.collection('api_usage')
      .where({ type: 'deepseek-translate', createdAt: _.gte(oneHourAgo) })
      .count()
    if (total <= 50) return

    const lockRes = await db.collection('locks')
      .where({ type: 'deepseek-alert-cooldown' })
      .limit(1)
      .get()
    const cooldownUntil = new Date(now.getTime() + 3 * 60 * 60 * 1000)
    if (lockRes.data.length) {
      const lock = lockRes.data[0]
      if (lock.lockedUntil && lock.lockedUntil.getTime() > now.getTime()) return
      await db.collection('locks').doc(lock._id).update({ data: { lockedUntil: cooldownUntil } })
    } else {
      await db.collection('locks').add({
        data: { type: 'deepseek-alert-cooldown', lockedUntil: cooldownUntil, createdAt: now }
      })
    }

    await cloud.callFunction({
      name: 'notify',
      data: { action: 'sendApiUsageAlert', count: total }
    })
  } catch (e) {
    console.error('checkApiUsageAlert error', e)
  }
}

async function translate(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err

  const title = String(event.title || '').trim()
  const content = event.content === undefined ? '' : String(event.content).trim()
  if (!title) return { code: -1, msg: t('TRANSLATE_TITLE_EMPTY', lang) }

  let titleEn = ''
  let contentEn = ''
  try {
    const result = await callDeepSeekTranslate(title, content)
    titleEn = result.titleEn || ''
    contentEn = result.contentEn || ''
  } catch (e) {
    console.error('translate error', e)
    return { code: -1, msg: t('TRANSLATE_FAILED', lang) }
  }

  try {
    await db.collection('api_usage').add({
      data: { type: 'deepseek-translate', openid, createdAt: new Date() }
    })
  } catch (e) {
    console.error('api_usage add error', e)
  }

  await checkApiUsageAlert(openid)
  return { code: 0, data: { titleEn, contentEn } }
}

async function listFeedbacks(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const res = await db.collection('feedback').orderBy('createdAt', 'desc').limit(100).get()
  return { code: 0, data: res.data }
}

async function replyFeedback(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const reply = String(event.reply || '').trim()
  if (!reply) return { code: -1, msg: t('FB_REPLY_REQUIRED', lang) }
  if (reply.length > 500) return { code: -1, msg: t('FB_REPLY_REQUIRED', lang) }
  const doc = await db.collection('feedback').doc(event.feedbackId).get()
  if (!doc.data) return { code: -1, msg: t('FB_NOT_FOUND', lang) }
  await db.collection('feedback').doc(event.feedbackId).update({
    data: { reply, replyAt: new Date(), status: 'replied' }
  })
  await cloud.callFunction({
    name: 'notify',
    data: {
      action: 'send',
      toOpenid: doc.data.openid,
      toRole: doc.data.studentNo,
      type: 'duty',
      title: t('NOTIFY_FB_REPLY_TITLE', 'zh'),
      content: t('NOTIFY_FB_REPLY_CONTENT', 'zh', { reply }),
      titleEn: t('NOTIFY_FB_REPLY_TITLE', 'en'),
      contentEn: t('NOTIFY_FB_REPLY_CONTENT', 'en', { reply }),
      relatedId: event.feedbackId
    }
  }).catch(e => console.error('feedback 回复通知失败', e))
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.feedback.reply', params: { name: doc.data.name } })
  return { code: 0, msg: t('FB_REPLIED', lang) }
}

async function resolveFeedback(event, openid) {
  const lang = await getLangByOpenid(openid)
  const err = await checkAdmin(openid, lang)
  if (err) return err
  const doc = await db.collection('feedback').doc(event.feedbackId).get()
  if (!doc.data) return { code: -1, msg: t('FB_NOT_FOUND', lang) }
  await db.collection('feedback').doc(event.feedbackId).update({
    data: { status: 'resolved', resolvedAt: new Date() }
  })
  await writeLog({ actorName: await getAdminName(openid), action: 'admin.feedback.resolve', params: { name: doc.data.name } })
  return { code: 0, msg: t('FB_RESOLVED', lang) }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    const lang = await getLangByOpenid(openid)
    const map = {
      init,
      checkAdminStatus,
      generateWeekCode,
      resetWeekCode,
      addDutyStudent,
      batchAddStudents,
      listDutyStudents,
      studentProgress,
      deleteDutyStudent,
      unbindStudent,
      renameDutyStudent,
      listJobs,
      addJob,
      updateJob,
      deleteJob,
      listCheckpoints,
      addCheckpoint,
      updateCheckpoint,
      deleteCheckpoint,
      listSubmissions,
      reviewSubmission,
      swapLog,
      dashboard,
      listAdmins,
      addAdmin,
      deleteAdmin,
      createAdminInvite,
      renameAdmin,
      recordVisitor,
      listVisitors,
      listAllVisitors,
      translate,
      clearMessages,
      opLogs,
      listFeedbacks,
      replyFeedback,
      resolveFeedback,
      recordSubscribe
    }
    const fn = map[event.action]
    if (!fn) return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
    return await fn(event, openid)
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}
