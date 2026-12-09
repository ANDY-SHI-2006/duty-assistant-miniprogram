const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const PAGE_SIZE = 100
const ICEBREAK_SCORE = 2
const NPC_TASKS = {
  feet: { score: 2, needPhoto: false },
  photo: { score: 2, needPhoto: true },
  seven: { score: 2, needPhoto: false },
  opposite: { score: 3, needPhoto: false },
  mime: { score: 2, needPhoto: false },
  frog: { score: 3, needPhoto: false }
}
const ICEBREAK_FIELDS = ['partnerName', 'partnerFrom', 'hobby', 'happy', 'superpower']

const MESSAGES = {
  zh: {
    ICEBREAK_INCOMPLETE: '认识卡还有内容没填完，和搭档一起补全吧',
    ICEBREAK_TOO_LONG: '认识卡每项不能超过 200 字',
    NO_TEAM: '你还未组队，请先到签到处完成组队',
    ICEBREAK_DUP: '你们队伍已提交过搭子认识卡',
    ICEBREAK_OK: '认识卡提交成功，+2 分！',
    UNKNOWN_TASK: '未知任务类型',
    NEED_TASK_PHOTO: '该任务需要上传合影照片',
    INVALID_PHOTO: '照片无效，请重新上传',
    NPC_DUP: '你们队伍已提交过该任务，每队每个任务只能完成一次',
    NPC_OK: '已提交，NPC 确认后积分到账',
    ACTIVITY_NOT_READY: '活动尚未开放任务，请联系工作人员',
    EVENT_FINISHED: '活动已结束，不能继续提交',
    OP_FAIL: '操作失败，请重试',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    ICEBREAK_INCOMPLETE: 'The partner card is not finished yet. Complete it with your partner',
    ICEBREAK_TOO_LONG: 'Each partner-card answer must be 200 characters or fewer',
    NO_TEAM: 'You are not in a team yet. Please finish team-up at the check-in desk first',
    ICEBREAK_DUP: 'Your team has already submitted the partner card',
    ICEBREAK_OK: 'Partner card submitted, +2 pts!',
    UNKNOWN_TASK: 'Unknown challenge type',
    NEED_TASK_PHOTO: 'This challenge requires a group photo',
    INVALID_PHOTO: 'Invalid photo. Please upload it again',
    NPC_DUP: 'Your team has already submitted this challenge. Each challenge can only be done once per team',
    NPC_OK: 'Submitted. Points arrive after the NPC confirms',
    ACTIVITY_NOT_READY: 'Challenges are not open yet. Please contact staff',
    EVENT_FINISHED: 'The event has ended. Submissions are closed',
    OP_FAIL: 'Operation failed. Please try again',
    UNKNOWN_ACTION: 'Unknown action'
  }
}

function t(key, lang) {
  return (MESSAGES[lang] || MESSAGES.zh)[key] || key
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
    if (action === 'submitIcebreak') {
      const answers = {}
      for (const field of ICEBREAK_FIELDS) {
        const value = String((event.answers || {})[field] || '').trim()
        if (!value) return { ok: false, message: t('ICEBREAK_INCOMPLETE', lang) }
        if (value.length > 200) return { ok: false, message: t('ICEBREAK_TOO_LONG', lang) }
        answers[field] = value
      }
      const team = await getMyTeam(OPENID)
      if (!team) return { ok: false, message: t('NO_TEAM', lang) }
      const recordId = `task_${team._id}_icebreak`

      await db.runTransaction(async (transaction) => {
        const eventData = await requireGrouped(transaction)
        const recordRef = transaction.collection('goose_tasks').doc(recordId)
        const existing = await recordRef.get().catch(() => null)
        if (existing && existing.data) throw new Error('ICEBREAK_DUP')
        await recordRef.set({
          data: {
            sessionId: eventData.sessionId,
            teamId: team._id,
            teamCode: team.code,
            kind: 'icebreak',
            type: 'icebreak',
            answers,
            status: 'approved',
            score: ICEBREAK_SCORE,
            createdAt: db.serverDate()
          }
        })
        await transaction.collection('goose_teams').doc(team._id).update({
          data: { score: _.inc(ICEBREAK_SCORE) }
        })
      })
      return { ok: true, message: t('ICEBREAK_OK', lang) }
    }

    if (action === 'submitNpc') {
      const type = event.type || ''
      const fileID = String(event.fileID || '')
      const taskDef = NPC_TASKS[type]
      if (!taskDef) return { ok: false, message: t('UNKNOWN_TASK', lang) }
      if (taskDef.needPhoto && !fileID) {
        return { ok: false, message: t('NEED_TASK_PHOTO', lang) }
      }
      if (fileID && !fileID.includes('/goose/tasks/')) {
        return { ok: false, message: t('INVALID_PHOTO', lang) }
      }
      const team = await getMyTeam(OPENID)
      if (!team) return { ok: false, message: t('NO_TEAM', lang) }
      const recordId = `task_${team._id}_npc_${type}`

      await db.runTransaction(async (transaction) => {
        const eventData = await requireGrouped(transaction)
        const recordRef = transaction.collection('goose_tasks').doc(recordId)
        const existing = await recordRef.get().catch(() => null)
        if (existing && existing.data && ['pending', 'approved'].includes(existing.data.status)) {
          throw new Error('NPC_DUP')
        }
        const data = {
          sessionId: eventData.sessionId,
          teamId: team._id,
          teamCode: team.code,
          kind: 'npc',
          type,
          fileID,
          status: 'pending',
          score: taskDef.score,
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
      return { ok: true, message: t('NPC_OK', lang) }
    }

    if (action === 'myList') {
      const team = await getMyTeam(OPENID)
      if (!team) return { ok: true, list: [] }
      const list = await fetchAll(db.collection('goose_tasks')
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
