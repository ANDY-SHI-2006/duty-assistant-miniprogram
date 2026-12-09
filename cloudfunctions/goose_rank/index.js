const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const PAGE_SIZE = 100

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

exports.main = async () => {
  const eventRes = await db.collection('goose_event').doc('main').get().catch(() => null)
  if (!eventRes || !eventRes.data || !eventRes.data.sessionId) return { ok: true, list: [] }
  const teams = await fetchAll(db.collection('goose_teams')
    .where({ sessionId: eventRes.data.sessionId }))
  teams.sort((a, b) => {
    const scoreDiff = Number(b.score || 0) - Number(a.score || 0)
    return scoreDiff || String(a.code).localeCompare(String(b.code))
  })
  let previousScore = null
  let rank = 0
  return {
    ok: true,
    sessionCode: eventRes.data.sessionCode,
    sessionMode: eventRes.data.mode,
    list: teams.map((team, index) => {
      const score = Number(team.score || 0)
      if (previousScore === null || score !== previousScore) rank = index + 1
      previousScore = score
      return {
        code: team.code,
        memberNames: team.memberNames,
        score,
        rank
      }
    })
  }
}
