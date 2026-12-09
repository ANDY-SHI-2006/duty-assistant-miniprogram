// app.js
// 云开发控制台"设置"页复制你的环境 ID
const CLOUD_ENV = 'YOUR_CLOUD_ENV_ID'
const i18n = require('./utils/i18n.js')

App({
  globalData: {
    openid: null,
    env: CLOUD_ENV,
    lang: i18n.getLang()
  },

  onLaunch() {
    wx.cloud.init({
      env: CLOUD_ENV,
      traceUser: true
    })
    this.getOpenid()
  },

  getLang() {
    return i18n.getLang()
  },

  setLang(lang) {
    i18n.setLang(lang)
    this.globalData.lang = lang
  },

  t(key, params) {
    return i18n.t(key, params)
  },

  getOpenid() {
    if (this._openidPromise) return this._openidPromise
    this._openidPromise = wx.cloud.callFunction({
      name: 'login'
    }).then(res => {
      this.globalData.openid = res.result.openid
      return res.result.openid
    }).catch(err => {
      console.error('获取 openid 失败', err)
      throw err
    })
    return this._openidPromise
  }
})
