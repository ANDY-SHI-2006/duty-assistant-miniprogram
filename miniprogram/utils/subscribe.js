// 订阅消息授权静默补额工具
// 每个微信账号（本机本地存储）每天最多弹 1 次授权窗；
// 已勾"总是保持以上选择"的用户本无弹窗，静默补额不受节流影响。
// 注意：wx.requestSubscribeMessage 必须在用户点击手势内同步调用，
// 本模块全部使用同步 API（wx.getStorageSync），可在 bindtap 里直接调用。
const config = require('./config.js')

const KEY = 'subscribeAskDate'

function today() {
  const d = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 在点击手势内同步调用：今天已弹过则直接跳过，未弹则记日期并调起授权
function askSilent() {
  if (!config.SUBSCRIBE_TMPL_ID) return
  const t = today()
  if (wx.getStorageSync(KEY) === t) return
  wx.setStorageSync(KEY, t)
  wx.requestSubscribeMessage({ tmplIds: [config.SUBSCRIBE_TMPL_ID], complete: () => {} })
}

module.exports = { askSilent }
