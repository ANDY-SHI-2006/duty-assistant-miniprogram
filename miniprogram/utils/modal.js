// 统一模态框入口（根治"英文界面出现中文按钮"问题）
// 根因：wx.showModal 的按钮默认文案跟随【微信客户端语言】，与小程序自身 i18n 无关，
// 直接调 wx.showModal 且忘记传 cancelText/confirmText 时，英文界面会显示中文"取消/确定"。
// 约定：全项目禁止直接调 wx.showModal，一律改用本模块，按钮文案自动跟随界面语言。
const i18n = require('./i18n.js')

// 确认框（取消/确定 双按钮），opts 同 wx.showModal（title/content/editable/success 等）
function confirm(opts) {
  return wx.showModal({
    cancelText: i18n.t('COMMON_CANCEL'),
    confirmText: i18n.t('COMMON_CONFIRM'),
    ...opts
  })
}

// 提示框（仅"确定"单按钮），opts 同 wx.showModal
function alert(opts) {
  return wx.showModal({
    showCancel: false,
    confirmText: i18n.t('COMMON_CONFIRM'),
    ...opts
  })
}

module.exports = { confirm, alert }
