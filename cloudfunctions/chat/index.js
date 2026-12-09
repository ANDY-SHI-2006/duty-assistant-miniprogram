const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const dict = {
  zh: {
    NO_PERMISSION: '你没有权限访问本周聊天室',
    CONTENT_REQUIRED: '请输入内容',
    CONTENT_TOO_LONG: '内容不能超过500字',
    IMAGE_REQUIRED: '请选择图片',
    SEND_SUCCESS: '已发送',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NO_PERMISSION: 'You do not have access to this week\'s chat room.',
    CONTENT_REQUIRED: 'Please enter content.',
    CONTENT_TOO_LONG: 'Content cannot exceed 500 characters.',
    IMAGE_REQUIRED: 'Please select an image.',
    SEND_SUCCESS: 'Sent.',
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

const BEIJING = 8 * 3600 * 1000

// 统一房间口径：任何来源的 weekStart（ISO 串、'YYYY-MM-DD'、Date）都归一化为北京时间周一 00:00
// 与 duty_students.dutyWeekStart 的服务器存储口径一致（UTC 表示为周日 16:00）
function normalizeWeekStart(input) {
  const d = new Date(input)
  if (isNaN(d.getTime())) return d
  const bj = new Date(d.getTime() + BEIJING)
  const diff = (bj.getUTCDay() + 6) % 7 // 距周一的天数
  return new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() - diff) - BEIJING)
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

// 返回 { role: 'student'|'admin', senderNo, senderName } 或 null（无权限）
// asRole: 'student' | 'admin'，由前端入口显式声明身份，
// 避免同一微信既是值日生又是管理员时身份串号；不传则保持原顺序兼容旧调用
async function resolveSender(openid, ws, asRole) {
  if (!openid) return null
  if (asRole !== 'admin') {
    try {
      const stuRes = await db.collection('duty_students').where({ openid }).get()
      if (stuRes.data.length) {
        const s = stuRes.data[0]
        if (s.dutyWeekStart && s.dutyWeekStart.getTime() === ws.getTime()) {
          return { role: 'student', senderNo: s.studentNo, senderName: s.name }
        }
      }
    } catch (e) {}
  }
  if (asRole !== 'student') {
    try {
      const adminRes = await db.collection('admins').where({ openid }).get()
      if (adminRes.data.length) {
        return { role: 'admin', senderNo: 'admin', senderName: adminRes.data[0].name || '' }
      }
    } catch (e) {}
  }
  return null
}

async function send(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = normalizeWeekStart(event.weekStart)
  const sender = await resolveSender(openid, ws, event.asRole)
  if (!sender) return { code: -1, msg: t('NO_PERMISSION', lang) }

  const type = event.type === 'image' ? 'image' : 'text'
  const content = String(event.content || '').trim()
  const fileIDs = Array.isArray(event.fileIDs) ? event.fileIDs.filter(Boolean) : []
  if (type === 'text') {
    if (!content) return { code: -1, msg: t('CONTENT_REQUIRED', lang) }
    if (content.length > 500) return { code: -1, msg: t('CONTENT_TOO_LONG', lang) }
  } else {
    if (!fileIDs.length) return { code: -1, msg: t('IMAGE_REQUIRED', lang) }
  }

  await db.collection('chat_messages').add({
    data: {
      weekStart: ws,
      senderOpenid: openid,
      senderRole: sender.role,
      senderNo: sender.senderNo,
      senderName: sender.senderName,
      type,
      content,
      fileIDs,
      createdAt: new Date()
    }
  })
  return { code: 0, msg: t('SEND_SUCCESS', lang) }
}

async function list(event, openid) {
  const lang = await getLangByOpenid(openid)
  const ws = normalizeWeekStart(event.weekStart)
  const sender = await resolveSender(openid, ws, event.asRole)
  if (!sender) return { code: -1, msg: t('NO_PERMISSION', lang), data: { myRole: '', messages: [] } }

  const where = { weekStart: ws }
  if (event.before) where.createdAt = _.lt(new Date(event.before))
  const { data } = await db.collection('chat_messages')
    .where(where)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()
  return {
    code: 0,
    data: {
      myRole: sender.role,
      myNo: sender.senderNo,
      myOpenid: openid,
      messages: data.reverse()
    }
  }
}

async function markRead(event, openid) {
  const ws = normalizeWeekStart(event.weekStart)
  if (!openid) return { code: 0 }
  try {
    const { data } = await db.collection('chat_reads').where({ openid, weekStart: ws }).get()
    if (data.length) {
      await db.collection('chat_reads').doc(data[0]._id).update({ data: { lastReadAt: new Date() } })
    } else {
      await db.collection('chat_reads').add({ data: { openid, weekStart: ws, lastReadAt: new Date() } })
    }
  } catch (e) {}
  return { code: 0 }
}

async function unreadCount(event, openid) {
  const ws = normalizeWeekStart(event.weekStart)
  if (!openid) return { code: 0, data: { count: 0 } }
  try {
    const readRes = await db.collection('chat_reads').where({ openid, weekStart: ws }).get()
    const lastReadAt = readRes.data.length ? readRes.data[0].lastReadAt : new Date(0)
    const { total } = await db.collection('chat_messages').where({
      weekStart: ws,
      createdAt: _.gt(lastReadAt),
      senderOpenid: _.neq(openid)
    }).count()
    return { code: 0, data: { count: total } }
  } catch (e) {
    return { code: 0, data: { count: 0 } }
  }
}

exports.main = async (event, context) => {
  try {
    const openid = cloud.getWXContext().OPENID || ''
    if (event.action === 'send') return await send(event, openid)
    if (event.action === 'list') return await list(event, openid)
    if (event.action === 'markRead') return await markRead(event, openid)
    if (event.action === 'unreadCount') return await unreadCount(event, openid)
    return { code: -1, msg: t('UNKNOWN_ACTION', event.lang || 'zh') }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'Error: ' + String((e && e.message) || e) }
  }
}
