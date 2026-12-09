const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const MESSAGES = {
  zh: {
    NAME_INVALID: '请填写真实姓名（20 字以内）',
    EVENT_FINISHED: '活动已结束，不能修改签到信息',
    ACTIVITY_NOT_READY: '请联系工作人员初始化活动场次',
    SESSION_CHANGED: '当前场次已切换，请刷新后重新登记',
    NO_IDENTITY: '无法识别微信身份，请重新进入小程序',
    INVITE_INVALID: '邀请码无效或已被使用',
    INVITE_EXPIRED: '邀请码已过期，请向管理员索取新码',
    INVITE_NAME_INVALID: '请填写管理员姓名（20 字以内）',
    ALREADY_ADMIN: '你已经是管理员，无需重复兑换',
    INVITE_REDEEMED: '管理员身份已激活',
    OP_FAIL: '操作失败，请重试',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NAME_INVALID: 'Please enter your real name (max 20 characters)',
    EVENT_FINISHED: 'The event has ended. Check-in details are locked',
    ACTIVITY_NOT_READY: 'Please ask staff to initialize an event session',
    SESSION_CHANGED: 'The session has changed. Refresh and register again',
    NO_IDENTITY: 'WeChat identity unavailable. Please reopen the Mini Program',
    INVITE_INVALID: 'Invalid or already-used invite code',
    INVITE_EXPIRED: 'This invite code has expired. Ask an admin for a new one',
    INVITE_NAME_INVALID: 'Enter the admin name (max 20 characters)',
    ALREADY_ADMIN: 'You are already an admin',
    INVITE_REDEEMED: 'Admin access activated',
    OP_FAIL: 'Operation failed. Please try again',
    UNKNOWN_ACTION: 'Unknown action'
  }
}

function t(key, lang) {
  return (MESSAGES[lang] || MESSAGES.zh)[key] || key
}

async function getEvent() {
  const res = await db.collection('goose_event').doc('main').get().catch(() => null)
  return res ? res.data : null
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const OPENID = wxContext.FROM_OPENID || wxContext.OPENID
  const { action } = event
  const lang = event.lang === 'en' ? 'en' : 'zh'

  if (!OPENID) return { ok: false, message: t('NO_IDENTITY', lang) }

  try {
    if (action === 'getMyInfo') {
      const eventData = await getEvent()
      const identity = eventData && eventData.sessionId
        ? { openid: OPENID, sessionId: eventData.sessionId }
        : { openid: OPENID }
      const userRes = await db.collection('goose_users').where(identity).limit(1).get()
        .catch(() => ({ data: [] }))
      const user = userRes.data[0] || null
      let team = null
      if (user && user.teamId) {
        const teamRes = await db.collection('goose_teams').doc(user.teamId).get().catch(() => null)
        team = teamRes ? teamRes.data : null
      }
      const adminRes = await db.collection('goose_admins').where({ openid: OPENID }).count()
        .catch(() => ({ total: 0 }))
      return {
        ok: true,
        registered: !!user,
        enrolled: !!user,
        name: user ? user.name : '',
        signedIn: user ? !!user.signedIn : false,
        teamId: user ? user.teamId : null,
        team,
        isAdmin: adminRes.total > 0,
        eventPhase: eventData ? eventData.phase : 'checkin',
        sessionCode: eventData ? eventData.sessionCode : '',
        sessionMode: eventData ? eventData.mode : 'test',
        gooseCount: eventData ? eventData.gooseCount : 30
      }
    }

    if (action === 'redeemAdminInvite') {
      const inviteCode = String(event.inviteCode || '').trim().toUpperCase()
      const name = String(event.name || '').trim()
      if (!/^[A-Z0-9]{8}$/.test(inviteCode)) {
        return { ok: false, message: t('INVITE_INVALID', lang) }
      }
      if (!name || name.length > 20) {
        return { ok: false, message: t('INVITE_NAME_INVALID', lang) }
      }
      const adminRes = await db.collection('goose_admins').where({ openid: OPENID }).count()
      if (adminRes.total > 0) return { ok: false, message: t('ALREADY_ADMIN', lang) }
      const inviteRes = await db.collection('goose_admins')
        .where({ inviteCode, openid: '' }).limit(1).get()
      if (!inviteRes.data.length) return { ok: false, message: t('INVITE_INVALID', lang) }
      const inviteId = inviteRes.data[0]._id
      if (!inviteRes.data[0].expireAt || new Date(inviteRes.data[0].expireAt).getTime() <= Date.now()) {
        return { ok: false, message: t('INVITE_EXPIRED', lang) }
      }
      await db.runTransaction(async (transaction) => {
        const inviteRef = transaction.collection('goose_admins').doc(inviteId)
        const current = await inviteRef.get().catch(() => null)
        if (!current || !current.data || current.data.openid !== '' || current.data.inviteCode !== inviteCode) {
          throw new Error('INVITE_INVALID')
        }
        if (!current.data.expireAt || new Date(current.data.expireAt).getTime() <= Date.now()) {
          throw new Error('INVITE_EXPIRED')
        }
        await inviteRef.update({
          data: { openid: OPENID, name, inviteUsedAt: db.serverDate() }
        })
      })
      return { ok: true, message: t('INVITE_REDEEMED', lang) }
    }

    if (action === 'enroll') {
      const name = (event.name || '').trim()
      if (!name || name.length > 20) {
        return { ok: false, message: t('NAME_INVALID', lang) }
      }
      const eventData = await getEvent()
      if (!eventData || !eventData.sessionId) {
        return { ok: false, message: t('ACTIVITY_NOT_READY', lang) }
      }
      if (eventData.phase === 'finished') {
        return { ok: false, message: t('EVENT_FINISHED', lang) }
      }
      const exist = await db.collection('goose_users')
        .where({ openid: OPENID, sessionId: eventData.sessionId }).limit(1).get()
      if (exist.data.length) return { ok: true, existing: true }
      await db.runTransaction(async (transaction) => {
        const currentRes = await transaction.collection('goose_event').doc('main').get().catch(() => null)
        if (!currentRes || !currentRes.data) throw new Error('ACTIVITY_NOT_READY')
        if (currentRes.data.sessionId !== eventData.sessionId) throw new Error('SESSION_CHANGED')
        if (currentRes.data.phase === 'finished') throw new Error('EVENT_FINISHED')
        const userRef = transaction.collection('goose_users').doc(`${eventData.sessionId}_${OPENID}`)
        const currentUser = await userRef.get().catch(() => null)
        if (currentUser && currentUser.data) return
        await userRef.set({
          data: {
            openid: OPENID,
            sessionId: eventData.sessionId,
            name,
            signedIn: false,
            teamId: null,
            createdAt: db.serverDate()
          }
        })
      })
      return { ok: true }
    }

    return { ok: false, message: t('UNKNOWN_ACTION', lang) }
  } catch (err) {
    console.error(err)
    const key = MESSAGES.zh[err.message] ? err.message : 'OP_FAIL'
    return { ok: false, message: t(key, lang) }
  }
}
