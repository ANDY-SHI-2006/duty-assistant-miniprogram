const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const PAGE_SIZE = 100
const GOOSE_PREFIX = 'DAITAE:GOOSE:'

const MESSAGES = {
  zh: {
    INVALID_GOOSE: '呆塔鹅编号无效，请扫描本活动玩偶上的二维码',
    NEED_PHOTO: '请上传与呆塔鹅及搭档的合影',
    INVALID_PHOTO: '照片无效，请重新上传',
    NO_TEAM: '你还未组队，请先到签到处完成组队',
    DUP_GOOSE: '你们队伍已打卡过这只呆塔鹅，不能重复积分',
    ACTIVITY_NOT_READY: '活动尚未开放打卡，请联系工作人员',
    EVENT_FINISHED: '活动已结束，不能继续提交',
    SUBMIT_OK: '打卡已提交，审核通过后积分到账',
    OP_FAIL: '操作失败，请重试',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    INVALID_GOOSE: 'Invalid goose code. Please scan a QR code from this event',
    NEED_PHOTO: 'Please upload a photo of you and your partner with the goose',
    INVALID_PHOTO: 'Invalid photo. Please upload it again',
    NO_TEAM: 'You are not in a team yet. Please finish team-up at the check-in desk first',
    DUP_GOOSE: 'Your team has already checked in this goose. Duplicate scoring is not allowed',
    ACTIVITY_NOT_READY: 'Check-in is not open yet. Please contact staff',
    EVENT_FINISHED: 'The event has ended. Submissions are closed',
    SUBMIT_OK: 'Check-in submitted. Points arrive after approval',
    OP_FAIL: 'Operation failed. Please try again',
    UNKNOWN_ACTION: 'Unknown action'
  }
}

function t(key, lang) {
  return (MESSAGES[lang] || MESSAGES.zh)[key] || key
}

function normalizeGooseCode(value, gooseCount) {
  let raw = String(value || '').trim().toUpperCase()
  if (raw.startsWith(GOOSE_PREFIX)) raw = raw.slice(GOOSE_PREFIX.length)
  if (!/^\d{1,3}$/.test(raw)) return null
  const number = Number(raw)
  if (!Number.isSafeInteger(number) || number < 1 || number > gooseCount) return null
  return String(number).padStart(2, '0')
}

async function getMyTeam(openid) {
  const eventRes = await db.collection('goose_event').doc('main').get().catch(() => null)
  if (!eventRes || !eventRes.data || !eventRes.data.sessionId) return null
  const userRes = await db.collection('goose_users')
    .where({ openid, sessionId: eventRes.data.sessionId }).limit(1).get()
  const user = userRes.data[0]
  if (!user || !user.teamId) return null
  const teamRes = await db.collection('goose_teams').doc(user.teamId).get().catch(() => null)
  return teamRes ? teamRes.data : null
}

async function fetchAll(query) {
  const list = []
  let skip = 0
  while (true) {
    const res = await query.skip(skip).limit(PAGE_SIZE).get()
    list.push(...res.data)
    if (res.data.length < PAGE_SIZE) break
    skip += PAGE_SIZE
  }
  return list
}

async function requireGrouped(transaction) {
  const eventRes = await transaction.collection('goose_event').doc('main').get().catch(() => null)
  if (!eventRes || !eventRes.data) throw new Error('ACTIVITY_NOT_READY')
  if (eventRes.data.phase === 'finished') throw new Error('EVENT_FINISHED')
  if (eventRes.data.phase !== 'grouped') throw new Error('ACTIVITY_NOT_READY')
  return eventRes.data
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const OPENID = wxContext.FROM_OPENID || wxContext.OPENID
  const { action } = event
  const lang = event.lang === 'en' ? 'en' : 'zh'

  try {
    if (action === 'submit') {
      const fileID = String(event.fileID || '')
      if (!fileID) return { ok: false, message: t('NEED_PHOTO', lang) }
      if (!fileID.includes('/goose/checkins/')) {
        return { ok: false, message: t('INVALID_PHOTO', lang) }
      }
      const team = await getMyTeam(OPENID)
      if (!team) return { ok: false, message: t('NO_TEAM', lang) }

      await db.runTransaction(async (transaction) => {
        const eventData = await requireGrouped(transaction)
        const gooseCode = normalizeGooseCode(event.gooseCode, Number(eventData.gooseCount) || 30)
        if (!gooseCode) throw new Error('INVALID_GOOSE')
        const recordId = `checkin_${team._id}_${gooseCode}`
        const recordRef = transaction.collection('goose_checkins').doc(recordId)
        const existing = await recordRef.get().catch(() => null)
        if (existing && existing.data && ['pending', 'approved'].includes(existing.data.status)) {
          throw new Error('DUP_GOOSE')
        }
        const data = {
          sessionId: eventData.sessionId,
          teamId: team._id,
          teamCode: team.code,
          gooseCode,
          fileID,
          status: 'pending',
          score: 1,
          rejectReason: '',
          reviewedBy: '',
          reviewedAt: null,
          createdAt: db.serverDate()
        }
        if (existing && existing.data) {
          await recordRef.update({ data })
        } else {
          await recordRef.set({ data })
        }
      })
      return { ok: true, message: t('SUBMIT_OK', lang) }
    }

    if (action === 'myList') {
      const team = await getMyTeam(OPENID)
      if (!team) return { ok: true, list: [] }
      const list = await fetchAll(db.collection('goose_checkins')
        .where({ teamId: team._id, sessionId: team.sessionId }))
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      return { ok: true, list }
    }

    return { ok: false, message: t('UNKNOWN_ACTION', lang) }
  } catch (err) {
    console.error(err)
    const key = MESSAGES.zh[err.message] ? err.message : 'OP_FAIL'
    return { ok: false, message: t(key, lang) }
  }
}
