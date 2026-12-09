const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const SUBSCRIPTION_TMPL_ID = ''
const BEIJING = 8 * 3600 * 1000

// 推送字段压缩：thing 类字段微信硬限 20 字符。
// 去书名号、去括号及括号内容（如“（第 1 版）”“(version 1)”）、中文去空格、超长截 17 字加省略号
function compactForPush(text, isEn) {
  let s = String(text || '')
    .replace(/[「」]/g, '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
  s = isEn ? s.replace(/\s+/g, ' ') : s.replace(/\s+/g, '')
  if (s.length > 20) s = s.slice(0, 17) + '…'
  return s
}

// 订阅消息模板字段映射（模板：审批结果通知，键名已按模板详情核对）
// thing1=审批类型、thing13=审批标题、phrase3=审批结果、thing12=审批意见、time2=发起时间
// 模板固定标签（审批类型/审批意见等）由微信模板定义，不随用户语言变化；值按接收人语言发送
function buildSubscribeData(title, content, isEn) {
  const now = new Date(Date.now() + BEIJING)
  const pad = n => String(n).padStart(2, '0')
  const timeStr = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`
  const titleStr = String(title || '值日通知')
  let result
  if (isEn) {
    const tl = titleStr.toLowerCase()
    result = (tl.includes('approv') || tl.includes('accept')) ? 'Pass' : (tl.includes('reject') || tl.includes('declin')) ? 'Fail' : 'New'
  } else {
    result = '待处理'
    if (titleStr.includes('通过') || titleStr.includes('同意')) result = '通过'
    else if (titleStr.includes('打回') || titleStr.includes('拒绝')) result = '打回'
  }
  return {
    thing1: { value: compactForPush(titleStr, isEn) },
    thing13: { value: compactForPush(titleStr, isEn) },
    phrase3: { value: result },
    thing12: { value: compactForPush(content, isEn) },
    time2: { value: timeStr }
  }
}

// 接收人语言查询（管理员/值日生均可存 lang 字段，默认中文）
const langCache = {}
async function langOf(openid) {
  if (langCache[openid]) return langCache[openid]
  let lang = 'zh'
  try {
    const a = await db.collection('admins').where({ openid }).limit(1).get()
    if (a.data.length && a.data[0].lang) lang = a.data[0].lang
    else {
      const s = await db.collection('duty_students').where({ openid }).limit(1).get()
      if (s.data.length && s.data[0].lang) lang = s.data[0].lang
    }
  } catch (e) {}
  langCache[openid] = lang
  return lang
}

const dict = {
  zh: {
    WEEKLY_CODE_TITLE: '本周值日周序号已生成',
    WEEKLY_CODE_CONTENT: '本周值日周序号已生成：{code}，请发放给值日生',
    API_USAGE_ALERT_TITLE: 'DeepSeek 翻译接口频繁调用报警',
    API_USAGE_ALERT_CONTENT: '最近 60 分钟 DeepSeek 翻译接口调用已达 {count} 次，超过 50 次阈值，请关注。',
    API_USAGE_DAILY_TITLE: 'DeepSeek 翻译接口昨日用量日报',
    API_USAGE_DAILY_CONTENT: '昨日 DeepSeek 翻译接口共调用 {count} 次。',
    NO_PERMISSION: '无管理员权限',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    WEEKLY_CODE_TITLE: 'Weekly Duty Code Generated',
    WEEKLY_CODE_CONTENT: 'This week\'s duty code has been generated: {code}. Please distribute it to students.',
    API_USAGE_ALERT_TITLE: 'DeepSeek Translation API Usage Alert',
    API_USAGE_ALERT_CONTENT: 'DeepSeek translation API has been called {count} times in the last 60 minutes, exceeding the threshold of 50. Please check.',
    API_USAGE_DAILY_TITLE: 'DeepSeek Translation API Daily Report',
    API_USAGE_DAILY_CONTENT: 'DeepSeek translation API was called {count} times yesterday.',
    NO_PERMISSION: 'No admin permission.',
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

async function isAdmin(openid) {
  if (!openid) return false
  try {
    const r = await db.collection('admins').where({ openid }).limit(1).count()
    return r.total > 0
  } catch (e) {
    return false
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

async function sendMessage(event) {
  const { toOpenids, toOpenid, toRole, type, title, content, titleEn, contentEn, relatedId, push } = event
  let list = (toOpenids || (toOpenid ? [toOpenid] : [])).filter(Boolean)
  // 接收方未绑定微信时也留档（toOpenid 留空），重绑后按角色仍可见
  if (!list.length && toRole) list = ['']
  if (!list.length) return { code: 0 }
  const now = new Date()
  try {
    for (const id of list) {
      await db.collection('messages').add({
        data: { toOpenid: id, toRole: toRole || '', type: type || 'notice', title, content, titleEn: titleEn || '', contentEn: contentEn || '', relatedId: relatedId || '', read: false, createdAt: now }
      })
    }
  } catch (e) {
    console.log('写入 messages 失败', e)
  }

  // 订阅消息推送（增量层）：对所有有 openid 的接收人（学生单发/管理员群发统一）逐个并行发送
  // 单个失败（未授权/接口错误）不影响其他人，也不影响应用内消息
  if (SUBSCRIPTION_TMPL_ID && push !== false) {
    const targets = list.filter(Boolean)
    if (targets.length) {
      // 落地页按受众分流：管理员进管理员消息中心，值日生进值日生消息中心
      const landingPage = type === 'admin' ? 'pages/admin-messages/admin-messages' : 'pages/messages/messages'
      await Promise.all(targets.map(async id => {
        // 按接收人语言选择推送内容（titleEn/contentEn 为空时回退中文）
        const lang = await langOf(id)
        const useEn = lang === 'en'
        const titleText = useEn && titleEn ? titleEn : title
        const contentText = useEn && contentEn ? contentEn : content
        const subscribeData = buildSubscribeData(titleText, contentText, useEn)
        return cloud.openapi.subscribeMessage.send({
          touser: id,
          templateId: SUBSCRIPTION_TMPL_ID,
          data: subscribeData,
          page: landingPage,
          miniprogramState: 'formal' // 跳转正式版（体验期用 'trial'，已于发布前切换）
        })
          .then(async () => {
            console.log('订阅消息发送成功', id)
            // 推送额度自维护计数：发送成功 -1（仅管理员追踪，学生不追踪）
            try {
              const r = await db.collection('admins').where({ openid: id }).get()
              if (r.data.length) {
                const q = r.data[0].pushQuota || 0
                await db.collection('admins').doc(r.data[0]._id).update({ data: { pushQuota: Math.max(0, q - 1) } })
              }
            } catch (e) {}
          })
          .catch(e => console.log('订阅消息发送失败或用户未授权', id, e))
      }))
    } else {
      console.log('订阅消息跳过', '接收人均未绑定微信')
    }
  } else {
    console.log('订阅消息跳过', push === false ? '该消息按分级策略不推送' : '模板ID未配置')
  }
  return { code: 0 }
}

async function listMessages(event, openid) {
  const { toRole } = event
  if (!openid || !toRole) return { code: 0, data: [] }
  try {
    if (toRole === 'admin') {
      // 管理员消息按 openid 查（每个管理员一份副本，互不干扰已读状态）
      const { data } = await db.collection('messages').where({ toOpenid: openid }).orderBy('createdAt', 'desc').limit(200).get()
      const filtered = data.filter(m => (m.toRole || (m.type === 'admin' ? 'admin' : '')) === 'admin')
      return { code: 0, data: filtered }
    }
    // 学生消息：校验调用者身份后按角色查，解绑重绑/换手机后历史消息仍可见
    const stuRes = await db.collection('duty_students').where({ openid }).get()
    if (!stuRes.data.length || stuRes.data[0].studentNo !== toRole) return { code: 0, data: [] }
    const { data } = await db.collection('messages').where({ toRole }).orderBy('createdAt', 'desc').limit(200).get()
    return { code: 0, data }
  } catch (e) {
    return { code: 0, data: [] }
  }
}

async function markRead(event) {
  try {
    await db.collection('messages').doc(event.messageId).update({ data: { read: true } })
  } catch (e) {}
  return { code: 0 }
}

// 一键全部已读（管理员消息按本人 openid 批量标记）
async function markAllRead(event, openid) {
  try {
    const res = await db.collection('messages').where({ toOpenid: openid, read: false }).update({ data: { read: true } })
    return { code: 0, data: { count: res.stats ? res.stats.updated : 0 } }
  } catch (e) {
    return { code: 0 }
  }
}

// 每周自动清理 12 周前的旧数据（防云存储撑满）：打卡提交（记录+照片文件）、聊天图片消息（记录+文件）
// 模范照片、反馈、文字聊天记录、近 12 周数据一律不动
async function cleanupOldData() {
  const KEEP_WEEKS = 12
  const cutoff = new Date(Date.now() - KEEP_WEEKS * 7 * 24 * 3600 * 1000)
  // 分批：每批 100 条记录，先删云文件（每次最多 50 个），再逐条删记录
  const purge = async (coll, where, fileField) => {
    let records = 0, files = 0
    for (let round = 0; round < 50; round++) {
      const res = await db.collection(coll).where(where).limit(100).get()
      if (!res.data.length) break
      const list = []
      for (const item of res.data) {
        if (Array.isArray(item[fileField])) list.push(...item[fileField].filter(Boolean))
      }
      for (let i = 0; i < list.length; i += 50) {
        try { await cloud.deleteFile({ fileList: list.slice(i, i + 50) }) } catch (e) { console.error('deleteFile 失败', e) }
      }
      files += list.length
      for (const item of res.data) {
        try { await db.collection(coll).doc(item._id).remove(); records++ } catch (e) {}
      }
    }
    return { records, files }
  }
  const subs = await purge('submissions', { weekStart: _.lt(cutoff) }, 'photoFileIDs')
  const chat = await purge('chat_messages', { type: 'image', createdAt: _.lt(cutoff) }, 'fileIDs')
  const stats = {
    cutoff: cutoff.toISOString().slice(0, 10),
    submissions: subs.records,
    submissionFiles: subs.files,
    chatImages: chat.records,
    chatFiles: chat.files
  }
  // 每周写一条日志（即使没删东西），供总览页「上次清理」展示
  await db.collection('op_logs').add({
    data: { actorNo: '', actorName: 'system', action: 'system.cleanup', params: stats, createdAt: new Date() }
  })
  return stats
}

async function triggerAutoAssign() {
  const res = await cloud.callFunction({ name: 'grab', data: { action: 'autoAssign' } })
  return res.result
}

async function triggerWeeklyCode() {
  const res = await cloud.callFunction({ name: 'admin', data: { action: 'generateWeekCode' } })
  if (res.result.code === 0 && res.result.data && res.result.data.code) {
    const { code } = res.result.data
    await cloud.callFunction({
      name: 'notify',
      data: {
        action: 'send',
        toOpenids: await getAdminOpenids(),
        type: 'admin',
        toRole: 'admin',
        title: t('WEEKLY_CODE_TITLE', 'zh'),
        content: t('WEEKLY_CODE_CONTENT', 'zh', { code }),
        titleEn: t('WEEKLY_CODE_TITLE', 'en'),
        contentEn: t('WEEKLY_CODE_CONTENT', 'en', { code }),
        relatedId: ''
      }
    })
  }
  // 每周自动清除未使用的管理员邀请码（防滥用，已激活记录不受影响）
  try {
    const cleaned = await db.collection('admins').where({ openid: '' }).remove()
    const count = cleaned.stats ? cleaned.stats.removed : 0
    if (count > 0) {
      await db.collection('op_logs').add({
        data: { actorNo: '', actorName: 'system', action: 'admin.invite.autoclean', params: { count }, createdAt: new Date() }
      })
    }
  } catch (e) {
    console.error('每周清除未使用邀请码失败', e)
  }
  // 每周自动清理 12 周前的打卡与聊天图片（防云存储撑满）
  try {
    await cleanupOldData()
  } catch (e) {
    console.error('每周清理旧数据失败', e)
  }
  return res.result
}

async function sendApiUsageAlert(event) {
  const { count } = event
  return await sendMessage({
    toOpenids: await getAdminOpenids(),
    type: 'admin',
    toRole: 'admin',
    title: t('API_USAGE_ALERT_TITLE', 'zh'),
    content: t('API_USAGE_ALERT_CONTENT', 'zh', { count }),
    titleEn: t('API_USAGE_ALERT_TITLE', 'en'),
    contentEn: t('API_USAGE_ALERT_CONTENT', 'en', { count }),
    relatedId: ''
  })
}

async function dailyApiUsageReport(event) {
  const now = new Date()
  const beijingNow = new Date(now.getTime() + BEIJING)
  const y = beijingNow.getUTCFullYear()
  const m = beijingNow.getUTCMonth()
  const d = beijingNow.getUTCDate()
  const todayStart = new Date(Date.UTC(y, m, d) - BEIJING)
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000)
  const { total } = await db.collection('api_usage').where({
    type: 'deepseek-translate',
    createdAt: _.gte(yesterdayStart).and(_.lt(todayStart))
  }).count()
  return await sendMessage({
    toOpenids: await getAdminOpenids(),
    type: 'admin',
    toRole: 'admin',
    title: t('API_USAGE_DAILY_TITLE', 'zh'),
    content: t('API_USAGE_DAILY_CONTENT', 'zh', { count: total }),
    titleEn: t('API_USAGE_DAILY_TITLE', 'en'),
    contentEn: t('API_USAGE_DAILY_CONTENT', 'en', { count: total }),
    relatedId: ''
  })
}

exports.main = async (event, context) => {
  try {
    // 定时触发器入口：按触发器名路由（触发器调用不带 action）
    const triggerName = event.TriggerName || ''
    if (triggerName) {
      if (triggerName === 'autoAssignTrigger') return await triggerAutoAssign()
      if (triggerName === 'weeklyCodeTrigger') return await triggerWeeklyCode()
      if (triggerName === 'dailyApiUsageReportTrigger') return await dailyApiUsageReport()
      return { code: 0, msg: 'unknown trigger: ' + triggerName }
    }
    const openid = cloud.getWXContext().OPENID || ''
    const lang = event.lang || 'zh'
    if (event.action === 'send') return await sendMessage(event)
    if (event.action === 'listMessages') return await listMessages(event, openid)
    if (event.action === 'markRead') return await markRead(event)
    if (event.action === 'markAllRead') return await markAllRead(event, openid)
    // 手动触发类 action：仅管理员可调（定时触发器走 TriggerName 分支，不受影响）
    if (event.action === 'triggerAutoAssign') {
      if (!await isAdmin(openid)) return { code: -1, msg: t('NO_PERMISSION', lang) }
      return await triggerAutoAssign()
    }
    if (event.action === 'triggerWeeklyCode') {
      if (!await isAdmin(openid)) return { code: -1, msg: t('NO_PERMISSION', lang) }
      return await triggerWeeklyCode()
    }
    if (event.action === 'sendApiUsageAlert') return await sendApiUsageAlert(event)
    if (event.action === 'dailyApiUsageReport') return await dailyApiUsageReport(event)
    return { code: -1, msg: t('UNKNOWN_ACTION', lang) }
  } catch (e) {
    console.error(e)
    return { code: -1, msg: 'System not initialized or data error.' }
  }
}
