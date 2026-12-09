const cloud = require('wx-server-sdk')
const crypto = require('crypto')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const PAGE_SIZE = 100
const GROUP_BATCH_SIZE = 10
const RESET_BATCH_SIZE = 50

const MESSAGES = {
  zh: {
    NO_PERMISSION: '无管理员权限',
    INIT_CREATED: '创建成功',
    INIT_EXISTS: '已存在',
    NOT_ENOUGH_USERS: '至少需要 2 名已签到人员才能组队',
    ALREADY_GROUPED: '本轮已完成随机组队，请勿重复操作',
    GROUP_NOT_READY: '当前阶段不能执行此操作，请刷新后查看',
    GROUP_CONFLICT: '组队数据冲突，已停止操作，请检查人员记录后重试',
    DUPLICATE_IDENTITY: '发现重复的微信身份记录，请先清理重复人员',
    RESET_BLOCKED: '已有打卡、任务或积分记录，不能重新组队',
    ACTIVITY_NOT_READY: '请先在工作人员后台初始化系统',
    EVENT_FINISHED: '活动已结束，相关数据已锁定',
    PENDING_REMAIN: '还有内容待审核，处理完后才能结束活动',
    INVALID_GOOSE_COUNT: '呆塔鹅数量需为 1 到 999 之间的整数',
    USER_NOT_FOUND: '参与者不存在，请刷新名单',
    PARAM_ERROR: '参数错误',
    REJECT_REASON_REQUIRED: '打回时必须填写理由',
    ALREADY_HANDLED: '该记录已被处理，请刷新列表',
    INVALID_DELTA: '分值需为 -100 到 100 之间的非零整数',
    REASON_REQUIRED: '请填写补录/调整原因（200 字以内）',
    TEAM_NOT_FOUND: '队伍不存在',
    INVALID_REQUEST: '请求编号无效，请刷新页面后重试',
    ADJUST_OK: '已调整积分',
    INVITE_CREATED: '管理员邀请码已生成',
    OP_FAIL: '操作失败，请重试',
    UNKNOWN_ACTION: '未知操作'
  },
  en: {
    NO_PERMISSION: 'No admin access',
    INIT_CREATED: 'created',
    INIT_EXISTS: 'already exists',
    NOT_ENOUGH_USERS: 'At least 2 checked-in participants are required',
    ALREADY_GROUPED: 'Random team-up is already complete. Do not run it again',
    GROUP_NOT_READY: 'This action is unavailable in the current phase. Refresh and try again',
    GROUP_CONFLICT: 'A team-up data conflict stopped the operation. Check participant records and retry',
    DUPLICATE_IDENTITY: 'Duplicate WeChat identities found. Remove duplicate participant records first',
    RESET_BLOCKED: 'Check-ins, challenges or score records already exist. Team-up cannot be reset',
    ACTIVITY_NOT_READY: 'Initialize the system from the staff console first',
    EVENT_FINISHED: 'The event has ended and its data is locked',
    PENDING_REMAIN: 'Pending reviews remain. Finish them before closing the event',
    INVALID_GOOSE_COUNT: 'Goose count must be an integer between 1 and 999',
    USER_NOT_FOUND: 'Participant not found. Refresh the list',
    PARAM_ERROR: 'Invalid parameters',
    REJECT_REASON_REQUIRED: 'A reason is required when rejecting',
    ALREADY_HANDLED: 'This record has already been handled. Please refresh',
    INVALID_DELTA: 'Points must be a non-zero integer between -100 and 100',
    REASON_REQUIRED: 'Enter an adjustment reason (max 200 characters)',
    TEAM_NOT_FOUND: 'Team not found',
    INVALID_REQUEST: 'Invalid request ID. Refresh the page and try again',
    ADJUST_OK: 'Score adjusted',
    INVITE_CREATED: 'Admin invite code created',
    OP_FAIL: 'Operation failed. Please try again',
    UNKNOWN_ACTION: 'Unknown action'
  }
}

function t(key, lang) {
  return (MESSAGES[lang] || MESSAGES.zh)[key] || key
}

async function assertAdmin(openid) {
  if (!openid) throw new Error('NO_PERMISSION')
  const res = await db.collection('goose_admins').where({ openid }).count()
  if (!res.total) throw new Error('NO_PERMISSION')
}

async function getEvent() {
  const res = await db.collection('goose_event').doc('main').get().catch(() => null)
  return res ? res.data : null
}

function newInviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.randomBytes(8), byte => alphabet[byte & 31]).join('')
}

async function getAdminInvite() {
  const res = await db.collection('goose_admins').where({ openid: '' }).limit(1).get()
  const invite = res.data[0]
  if (!invite || !invite.expireAt || new Date(invite.expireAt).getTime() <= Date.now()) {
    return { ok: true, invite: null }
  }
  return {
    ok: true,
    invite: { inviteCode: invite.inviteCode, expireAt: invite.expireAt }
  }
}

async function createAdminInvite(openid) {
  await db.collection('goose_admins').where({ openid: '' }).remove()
  const inviteCode = newInviteCode()
  const expireAt = new Date(Date.now() + 3 * 60 * 60 * 1000)
  await db.collection('goose_admins').doc(`invite_${inviteCode}`).set({
    data: {
      openid: '',
      name: '',
      inviteCode,
      createdBy: openid,
      createdAt: db.serverDate(),
      expireAt
    }
  })
  return { ok: true, invite: { inviteCode, expireAt } }
}

function newSessionId() {
  return `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e8).toString(36)}`
}

async function ensureSession() {
  let eventData = await getEvent()
  if (!eventData) return null
  if (!eventData.sessionId) {
    await db.collection('goose_event').doc('main').update({
      data: {
        sessionId: newSessionId(),
        sessionCode: 'S001',
        sessionNumber: 1,
        mode: 'test',
        sessionCreatedAt: db.serverDate()
      }
    })
    eventData = await getEvent()
    for (const name of ['goose_users', 'goose_teams', 'goose_checkins', 'goose_tasks', 'goose_adjustments']) {
      const records = await fetchAll(db.collection(name))
      for (const record of records) {
        if (!record.sessionId) {
          await db.collection(name).doc(record._id).update({ data: { sessionId: eventData.sessionId } })
        }
      }
    }
  }
  return eventData
}

async function startSession(mode) {
  if (!['test', 'official'].includes(mode)) throw new Error('PARAM_ERROR')
  const previous = await getEvent()
  if (!previous || !previous.sessionId) throw new Error('ACTIVITY_NOT_READY')
  if (!['checkin', 'grouped', 'finished'].includes(previous.phase)) throw new Error('GROUP_NOT_READY')
  const sessionId = newSessionId()
  const sessionNumber = (Number(previous.sessionNumber) || 1) + 1
  const sessionCode = `S${String(sessionNumber).padStart(3, '0')}`
  await db.runTransaction(async (transaction) => {
    const current = await getEventForUpdate(transaction)
    if (current.sessionId !== previous.sessionId) throw new Error('GROUP_NOT_READY')
    if (!['checkin', 'grouped', 'finished'].includes(current.phase)) throw new Error('GROUP_NOT_READY')
    const archiveRef = transaction.collection('goose_sessions').doc(current.sessionId)
    const archive = await archiveRef.get().catch(() => null)
    if (!archive || !archive.data) {
      await archiveRef.set({
        data: {
          ...current,
          _id: current.sessionId,
          previousPhase: current.phase,
          phase: 'archived',
          archivedAt: db.serverDate()
        }
      })
    }
    await transaction.collection('goose_event').doc('main').update({
      data: {
        phase: 'checkin',
        sessionId,
        sessionCode,
        sessionNumber,
        mode,
        sessionCreatedAt: db.serverDate(),
        runId: '',
        plan: [],
        nextIndex: 0,
        totalTeams: 0,
        totalParticipants: 0,
        startedBy: '',
        startedAt: null,
        groupedAt: null,
        finishedAt: null
      }
    })
  })
  return { ok: true, sessionId, sessionCode, mode }
}

async function getEventForUpdate(transaction) {
  const res = await transaction.collection('goose_event').doc('main').get().catch(() => null)
  if (!res || !res.data) throw new Error('ACTIVITY_NOT_READY')
  return res.data
}

function requireGrouped(eventData) {
  if (eventData.phase === 'finished') throw new Error('EVENT_FINISHED')
  if (eventData.phase !== 'grouped') throw new Error('GROUP_NOT_READY')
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

function countSafe(query) {
  return query.count().catch(() => ({ total: 0 }))
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function makeGroups(users) {
  const groups = []
  for (let i = 0; i < users.length; i += 2) {
    if (users.length - i === 3) {
      groups.push(users.slice(i, i + 3))
      break
    }
    groups.push(users.slice(i, i + 2))
  }
  return groups
}

function publicPlan(plan) {
  return (plan || []).map(team => ({
    code: team.code,
    memberNames: team.members.map(member => member.name).join('、')
  }))
}

async function createTeam(team) {
  await db.runTransaction(async (transaction) => {
    const teamRef = transaction.collection('goose_teams').doc(team.teamId)
    const existingTeam = await teamRef.get().catch(() => null)
    if (!existingTeam || !existingTeam.data) {
      await teamRef.set({
        data: {
          code: team.code,
          members: team.members.map(member => member.openid),
          memberNames: team.members.map(member => member.name),
          score: 0,
          sessionId: team.sessionId,
          runId: team.runId,
          createdAt: db.serverDate()
        }
      })
    } else if (existingTeam.data.code !== team.code) {
      throw new Error('GROUP_CONFLICT')
    }
    for (const member of team.members) {
      const userRef = transaction.collection('goose_users').doc(member._id)
      const user = await userRef.get().catch(() => null)
      if (!user || !user.data || !user.data.signedIn) throw new Error('GROUP_CONFLICT')
      if (user.data.sessionId !== team.sessionId) throw new Error('GROUP_CONFLICT')
      if (user.data.teamId && user.data.teamId !== team.teamId) throw new Error('GROUP_CONFLICT')
      if (user.data.teamId !== team.teamId) {
        await userRef.update({ data: { teamId: team.teamId } })
      }
    }
  })
}

async function startGrouping(openid) {
  let eventData = await getEvent()
  if (!eventData) throw new Error('ACTIVITY_NOT_READY')
  if (eventData.phase === 'finished') throw new Error('EVENT_FINISHED')
  if (eventData.phase === 'grouped') {
    return {
      ok: true,
      done: true,
      already: true,
      totalTeams: eventData.totalTeams || (eventData.plan || []).length,
      totalParticipants: eventData.totalParticipants || 0,
      created: publicPlan(eventData.plan)
    }
  }
  if (eventData.phase !== 'checkin' && eventData.phase !== 'grouping') {
    throw new Error('GROUP_NOT_READY')
  }
  if (eventData.phase === 'grouping') {
    if (Array.isArray(eventData.plan) && eventData.plan.length) return null
    await db.collection('goose_event').doc('main').update({
      data: { phase: 'checkin', runId: '', nextIndex: 0 }
    })
    eventData = await getEvent()
  }

  const runId = `g${Date.now().toString(36)}${Math.floor(Math.random() * 1e8).toString(36)}`
  await db.runTransaction(async (transaction) => {
    const current = await getEventForUpdate(transaction)
    if (current.phase !== 'checkin') throw new Error('GROUP_NOT_READY')
    await transaction.collection('goose_event').doc('main').update({
      data: {
        phase: 'grouping',
        runId,
        startedBy: openid,
        startedAt: db.serverDate(),
        nextIndex: 0,
        plan: [],
        totalTeams: 0,
        totalParticipants: 0
      }
    })
  })

  const existingTeams = await db.collection('goose_teams').where({ sessionId: eventData.sessionId }).count()
  if (existingTeams.total) {
    await db.collection('goose_event').doc('main').update({ data: { phase: 'grouped' } })
    return { ok: true, done: true, already: true, created: [] }
  }

  const users = await fetchAll(db.collection('goose_users').where({
    signedIn: true,
    sessionId: eventData.sessionId
  }))
  if (users.length < 2) {
    await db.collection('goose_event').doc('main').update({
      data: { phase: 'checkin', runId: '', nextIndex: 0 }
    })
    return { ok: false, code: 'NOT_ENOUGH_USERS', message: t('NOT_ENOUGH_USERS', 'zh') }
  }
  const identitySet = new Set(users.map(user => user.openid))
  if (identitySet.size !== users.length) throw new Error('DUPLICATE_IDENTITY')

  const groups = makeGroups(shuffle(users))
  const plan = groups.map((members, index) => ({
    teamId: `team_${runId}_${index + 1}`,
    code: `G${String(index + 1).padStart(3, '0')}`,
    sessionId: eventData.sessionId,
    runId,
    members: members.map(user => ({ _id: user._id, openid: user.openid, name: user.name }))
  }))
  await db.collection('goose_event').doc('main').update({
    data: {
      plan,
      nextIndex: 0,
      totalTeams: plan.length,
      totalParticipants: users.length
    }
  })
  return null
}

async function randomTeams(openid, lang) {
  const prepared = await startGrouping(openid)
  if (prepared) {
    if (prepared.code === 'NOT_ENOUGH_USERS') prepared.message = t('NOT_ENOUGH_USERS', lang)
    return prepared
  }
  let eventData = await getEvent()
  if (!eventData || eventData.phase !== 'grouping' || !Array.isArray(eventData.plan)) {
    throw new Error('GROUP_NOT_READY')
  }
  const start = Number(eventData.nextIndex) || 0
  const end = Math.min(start + GROUP_BATCH_SIZE, eventData.plan.length)
  for (const team of eventData.plan.slice(start, end)) await createTeam(team)
  if (end > start) {
    await db.collection('goose_event').where({
      _id: 'main',
      phase: 'grouping',
      runId: eventData.runId,
      nextIndex: start
    }).update({ data: { nextIndex: end } })
  }

  eventData = await getEvent()
  if (eventData.phase === 'grouping' && eventData.nextIndex >= eventData.plan.length) {
    await db.runTransaction(async (transaction) => {
      const current = await getEventForUpdate(transaction)
      if (current.phase === 'grouping' && current.nextIndex >= current.plan.length) {
        await transaction.collection('goose_event').doc('main').update({
          data: { phase: 'grouped', groupedAt: db.serverDate() }
        })
      }
    })
    eventData = await getEvent()
  }
  const done = eventData.phase === 'grouped'
  return {
    ok: true,
    done,
    completed: Math.min(Number(eventData.nextIndex) || 0, eventData.plan.length),
    totalTeams: eventData.plan.length,
    totalParticipants: eventData.totalParticipants,
    created: publicPlan(done ? eventData.plan : eventData.plan.slice(start, end))
  }
}

async function resetTeams(lang) {
  let eventData = await getEvent()
  if (!eventData) throw new Error('ACTIVITY_NOT_READY')
  if (eventData.phase === 'checkin') return { ok: true, done: true }
  if (eventData.phase === 'finished') throw new Error('EVENT_FINISHED')
  if (eventData.phase === 'grouped') {
    await db.runTransaction(async (transaction) => {
      const current = await getEventForUpdate(transaction)
      if (current.phase !== 'grouped') throw new Error('GROUP_NOT_READY')
      await transaction.collection('goose_event').doc('main').update({ data: { phase: 'resetting' } })
    })
    eventData = await getEvent()
  }
  if (eventData.phase !== 'resetting') throw new Error('GROUP_NOT_READY')

  const [checkins, tasks, adjustments, scoredTeams] = await Promise.all([
    db.collection('goose_checkins').where({ sessionId: eventData.sessionId }).count(),
    db.collection('goose_tasks').where({ sessionId: eventData.sessionId }).count(),
    db.collection('goose_adjustments').where({ sessionId: eventData.sessionId }).count(),
    db.collection('goose_teams').where({ sessionId: eventData.sessionId, score: _.neq(0) }).count()
  ])
  if (checkins.total || tasks.total || adjustments.total || scoredTeams.total) {
    await db.collection('goose_event').doc('main').update({ data: { phase: 'grouped' } })
    return { ok: false, code: 'RESET_BLOCKED', message: t('RESET_BLOCKED', lang) }
  }

  const teams = await db.collection('goose_teams')
    .where({ sessionId: eventData.sessionId })
    .limit(RESET_BATCH_SIZE).get()
  for (const team of teams.data) {
    await db.collection('goose_teams').doc(team._id).remove().catch(() => {})
  }
  if (teams.data.length) return { ok: true, done: false }

  const assigned = await db.collection('goose_users')
    .where({ sessionId: eventData.sessionId, teamId: _.neq(null) })
    .limit(PAGE_SIZE).get()
  for (const user of assigned.data) {
    await db.collection('goose_users').doc(user._id).update({ data: { teamId: null } })
  }
  if (assigned.data.length) return { ok: true, done: false }

  await db.collection('goose_event').doc('main').update({
    data: {
      phase: 'checkin',
      runId: '',
      plan: [],
      nextIndex: 0,
      totalTeams: 0,
      totalParticipants: 0,
      groupedAt: null
    }
  })
  return { ok: true, done: true }
}

async function finishEvent(lang) {
  let eventData = await getEvent()
  if (!eventData) throw new Error('ACTIVITY_NOT_READY')
  if (eventData.phase === 'finished') return { ok: true, already: true }
  if (eventData.phase === 'grouped') {
    await db.runTransaction(async (transaction) => {
      const current = await getEventForUpdate(transaction)
      if (current.phase !== 'grouped') throw new Error('GROUP_NOT_READY')
      await transaction.collection('goose_event').doc('main').update({ data: { phase: 'finishing' } })
    })
    eventData = await getEvent()
  }
  if (eventData.phase !== 'finishing') throw new Error('GROUP_NOT_READY')
  const [checkins, tasks] = await Promise.all([
    db.collection('goose_checkins').where({ sessionId: eventData.sessionId, status: 'pending' }).count(),
    db.collection('goose_tasks').where({ sessionId: eventData.sessionId, kind: 'npc', status: 'pending' }).count()
  ])
  if (checkins.total + tasks.total) {
    await db.collection('goose_event').doc('main').update({ data: { phase: 'grouped' } })
    return { ok: false, code: 'PENDING_REMAIN', message: t('PENDING_REMAIN', lang) }
  }
  await db.collection('goose_event').doc('main').update({
    data: { phase: 'finished', finishedAt: db.serverDate() }
  })
  return { ok: true }
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const OPENID = wxContext.FROM_OPENID || wxContext.OPENID
  const { action } = event
  const lang = event.lang === 'en' ? 'en' : 'zh'

  try {
    await assertAdmin(OPENID)

    if (action === 'init') {
      const collections = [
        'goose_users',
        'goose_teams',
        'goose_checkins',
        'goose_tasks',
        'goose_adjustments',
        'goose_event',
        'goose_sessions'
      ]
      const results = []
      for (const name of collections) {
        try {
          await db.createCollection(name)
          results.push(`${name}: ${t('INIT_CREATED', lang)}`)
        } catch (e) {
          results.push(`${name}: ${t('INIT_EXISTS', lang)}`)
        }
      }
      if (!(await getEvent())) {
        await db.collection('goose_event').doc('main').set({
          data: {
            phase: 'checkin',
            sessionId: newSessionId(),
            sessionCode: 'S001',
            sessionNumber: 1,
            mode: 'test',
            sessionCreatedAt: db.serverDate(),
            gooseCount: 30,
            runId: '',
            plan: [],
            nextIndex: 0,
            totalTeams: 0,
            totalParticipants: 0,
            createdAt: db.serverDate()
          }
        })
      }
      await ensureSession()
      return { ok: true, results }
    }

    if (action === 'getAdminInvite') return await getAdminInvite()

    if (action === 'createAdminInvite') return await createAdminInvite(OPENID)

    if (action === 'overview') {
      const eventData = await getEvent()
      const sessionId = eventData ? eventData.sessionId : ''
      const [registered, signedIn, teams, pendingCheckins, pendingTasks] = await Promise.all([
        countSafe(db.collection('goose_users').where({ sessionId })),
        countSafe(db.collection('goose_users').where({ sessionId, signedIn: true })),
        countSafe(db.collection('goose_teams').where({ sessionId })),
        countSafe(db.collection('goose_checkins').where({ sessionId, status: 'pending' })),
        countSafe(db.collection('goose_tasks').where({ sessionId, kind: 'npc', status: 'pending' }))
      ])
      return {
        ok: true,
        registered: registered.total,
        enrolled: registered.total,
        signedIn: signedIn.total,
        teams: teams.total,
        pending: pendingCheckins.total + pendingTasks.total,
        eventPhase: eventData ? eventData.phase : 'checkin',
        sessionCode: eventData ? eventData.sessionCode : '',
        sessionMode: eventData ? eventData.mode : 'test',
        gooseCount: eventData ? eventData.gooseCount : 30,
        groupingCompleted: eventData ? Number(eventData.nextIndex) || 0 : 0,
        groupingTotal: eventData ? Number(eventData.totalTeams) || 0 : 0
      }
    }

    if (action === 'setGooseCount') {
      const gooseCount = Number(event.gooseCount)
      if (!Number.isInteger(gooseCount) || gooseCount < 1 || gooseCount > 999) {
        return { ok: false, message: t('INVALID_GOOSE_COUNT', lang) }
      }
      await db.runTransaction(async (transaction) => {
        const current = await getEventForUpdate(transaction)
        if (current.phase === 'finished') throw new Error('EVENT_FINISHED')
        if (current.phase !== 'checkin') throw new Error('GROUP_NOT_READY')
        await transaction.collection('goose_event').doc('main').update({ data: { gooseCount } })
      })
      return { ok: true }
    }

    if (action === 'listUsers') {
      const eventData = await getEvent()
      if (!eventData || !eventData.sessionId) throw new Error('ACTIVITY_NOT_READY')
      const [users, teams] = await Promise.all([
        fetchAll(db.collection('goose_users').where({ sessionId: eventData.sessionId })),
        fetchAll(db.collection('goose_teams').where({ sessionId: eventData.sessionId }))
      ])
      users.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      const teamMap = {}
      teams.forEach(team => { teamMap[team._id] = team.code })
      return {
        ok: true,
        eventPhase: eventData.phase,
        list: users.map(user => ({
          _id: user._id,
          name: user.name,
          signedIn: !!user.signedIn,
          teamCode: user.teamId ? (teamMap[user.teamId] || '') : ''
        }))
      }
    }

    if (action === 'signin') {
      await db.runTransaction(async (transaction) => {
        const current = await getEventForUpdate(transaction)
        if (current.phase === 'finished') throw new Error('EVENT_FINISHED')
        if (current.phase !== 'checkin') throw new Error('GROUP_NOT_READY')
        const userRef = transaction.collection('goose_users').doc(event.userId)
        const user = await userRef.get().catch(() => null)
        if (!user || !user.data) throw new Error('USER_NOT_FOUND')
        if (user.data.sessionId !== current.sessionId) throw new Error('USER_NOT_FOUND')
        if (user.data.teamId) throw new Error('GROUP_NOT_READY')
        await userRef.update({ data: { signedIn: !!event.signedIn } })
      })
      return { ok: true }
    }

    if (action === 'randomTeams') return await randomTeams(OPENID, lang)
    if (action === 'resetTeams') return await resetTeams(lang)
    if (action === 'startSession') return await startSession(event.mode)

    if (action === 'listPending') {
      const eventData = await getEvent()
      if (!eventData || !eventData.sessionId) throw new Error('ACTIVITY_NOT_READY')
      const [checkins, tasks] = await Promise.all([
        fetchAll(db.collection('goose_checkins').where({ sessionId: eventData.sessionId, status: 'pending' })),
        fetchAll(db.collection('goose_tasks').where({ sessionId: eventData.sessionId, kind: 'npc', status: 'pending' }))
      ])
      const toTime = value => value ? new Date(value).getTime() : 0
      const list = [
        ...checkins.map(record => ({
          _id: record._id,
          collection: 'checkins',
          teamCode: record.teamCode,
          gooseCode: record.gooseCode,
          fileID: record.fileID,
          score: record.score,
          time: toTime(record.createdAt)
        })),
        ...tasks.map(record => ({
          _id: record._id,
          collection: 'tasks',
          teamCode: record.teamCode,
          type: record.type,
          fileID: record.fileID || '',
          score: record.score,
          time: toTime(record.createdAt)
        }))
      ].sort((a, b) => a.time - b.time)
      return { ok: true, list }
    }

    if (action === 'review') {
      const { collection, id, reason: rawReason } = event
      const approve = event.approve
      const reason = String(rawReason || '').trim()
      const collectionMap = { checkins: 'goose_checkins', tasks: 'goose_tasks' }
      if (!collectionMap[collection] || typeof approve !== 'boolean' || reason.length > 200) {
        return { ok: false, message: t('PARAM_ERROR', lang) }
      }
      if (!approve && !reason) {
        return { ok: false, message: t('REJECT_REASON_REQUIRED', lang) }
      }
      await db.runTransaction(async (transaction) => {
        const current = await getEventForUpdate(transaction)
        requireGrouped(current)
        const recordRef = transaction.collection(collectionMap[collection]).doc(id)
        const record = await recordRef.get().catch(() => null)
        if (
          !record ||
          !record.data ||
          record.data.sessionId !== current.sessionId ||
          record.data.status !== 'pending'
        ) {
          throw new Error('ALREADY_HANDLED')
        }
        await recordRef.update({
          data: {
            status: approve ? 'approved' : 'rejected',
            rejectReason: approve ? '' : reason,
            reviewedBy: OPENID,
            reviewedAt: db.serverDate()
          }
        })
        if (approve) {
          await transaction.collection('goose_teams').doc(record.data.teamId).update({
            data: { score: _.inc(record.data.score) }
          })
        }
      })
      return { ok: true }
    }

    if (action === 'adjust') {
      const delta = Number(event.delta)
      const reason = String(event.reason || '').trim()
      const requestId = String(event.requestId || '')
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100) {
        return { ok: false, message: t('INVALID_DELTA', lang) }
      }
      if (!reason || reason.length > 200) {
        return { ok: false, message: t('REASON_REQUIRED', lang) }
      }
      if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
        return { ok: false, message: t('INVALID_REQUEST', lang) }
      }
      const adjustmentId = `adjustment_${requestId}`
      await db.runTransaction(async (transaction) => {
        const adjustmentRef = transaction.collection('goose_adjustments').doc(adjustmentId)
        const existing = await adjustmentRef.get().catch(() => null)
        if (existing && existing.data) {
          if (
            existing.data.teamId !== event.teamId ||
            existing.data.delta !== delta ||
            existing.data.reason !== reason
          ) throw new Error('PARAM_ERROR')
          return
        }
        const current = await getEventForUpdate(transaction)
        requireGrouped(current)
        const teamRef = transaction.collection('goose_teams').doc(event.teamId)
        const team = await teamRef.get().catch(() => null)
        if (!team || !team.data || team.data.sessionId !== current.sessionId) {
          throw new Error('TEAM_NOT_FOUND')
        }
        await teamRef.update({ data: { score: _.inc(delta) } })
        await adjustmentRef.set({
          data: {
            sessionId: current.sessionId,
            teamId: event.teamId,
            teamCode: team.data.code,
            delta,
            reason,
            requestId,
            operator: OPENID,
            createdAt: db.serverDate()
          }
        })
      })
      return { ok: true, message: t('ADJUST_OK', lang) }
    }

    if (action === 'listTeams') {
      const eventData = await getEvent()
      if (!eventData || !eventData.sessionId) throw new Error('ACTIVITY_NOT_READY')
      const teams = await fetchAll(db.collection('goose_teams').where({ sessionId: eventData.sessionId }))
      teams.sort((a, b) => String(a.code).localeCompare(String(b.code)))
      return {
        ok: true,
        list: teams.map(team => ({
          _id: team._id,
          code: team.code,
          memberNames: team.memberNames,
          score: team.score
        }))
      }
    }

    if (action === 'finishEvent') return await finishEvent(lang)

    return { ok: false, message: t('UNKNOWN_ACTION', lang) }
  } catch (err) {
    console.error(err)
    const known = MESSAGES.zh[err.message] ? err.message : 'OP_FAIL'
    return {
      ok: false,
      code: err.message === 'NO_PERMISSION' ? 'NO_PERMISSION' : known,
      message: t(known, lang)
    }
  }
}
