const i18n = require('../../utils/i18n.js')
const config = require('../../utils/config.js')
const app = getApp()

Page({
  data: {
    weekCode: '',
    studentNo: '',
    autoLogin: true,
    isAdmin: false,
    ready: false,
    inviteVisible: false,
    inviteCode: '',
    inviteName: '',
    texts: {}
  },

  onLoad() {
    this.setTexts()
    this.recordVisitor()
    this.checkAdmin()
    const saved = wx.getStorageSync('dutyStudent')
    const autoLogin = wx.getStorageSync('autoLogin')
    if ((autoLogin !== false) && saved && saved.studentNo) {
      wx.switchTab({ url: '/pages/status/status' })
    }
  },

  onShow() {
    this.setTexts()
    this.checkAdmin()
  },

  async checkAdmin() {
    try {
      const res = await wx.cloud.callFunction({ name: 'admin', data: { action: 'checkAdminStatus' } })
      this.setData({ isAdmin: res.result.data.isAdmin, ready: true })
    } catch (err) {
      console.error(err)
      this.setData({ isAdmin: false, ready: true })
    }
  },

  async recordVisitor() {
    try {
      await wx.cloud.callFunction({ name: 'admin', data: { action: 'recordVisitor' } })
    } catch (err) {
      console.error('recordVisitor failed', err)
    }
  },

  setTexts() {
    const texts = {
      title: i18n.t('ENTRY_TITLE'),
      weekCodeLabel: i18n.t('ENTRY_WEEK_CODE'),
      studentNoLabel: i18n.t('ENTRY_STUDENT_NO'),
      weekCodePlaceholder: i18n.t('ENTRY_WEEK_CODE_PLACEHOLDER'),
      studentNoPlaceholder: i18n.t('ENTRY_STUDENT_NO_PLACEHOLDER'),
      tip: i18n.t('ENTRY_FIRST_BIND_TIP'),
      submit: i18n.t('ENTRY_SUBMIT'),
      fillRequired: i18n.t('ENTRY_FILL_REQUIRED'),
      autoLogin: i18n.t('ENTRY_AUTO_LOGIN'),
      adminEntry: i18n.t('ENTRY_ADMIN_ENTRY'),
      inviteToggle: i18n.t('ENTRY_INVITE_TOGGLE'),
      inviteCodeLabel: i18n.t('ENTRY_INVITE_CODE_LABEL'),
      inviteCodePlaceholder: i18n.t('ENTRY_INVITE_CODE_PLACEHOLDER'),
      inviteNameLabel: i18n.t('ENTRY_INVITE_NAME_LABEL'),
      inviteNamePlaceholder: i18n.t('ENTRY_INVITE_NAME_PLACEHOLDER'),
      inviteSubmit: i18n.t('ENTRY_INVITE_SUBMIT'),
      langLabel: i18n.t('LANG_SWITCH'),
      langZh: i18n.t('LANG_ZH'),
      langEn: i18n.t('LANG_EN'),
      loading: i18n.t('COMMON_LOADING')
    }
    this.setData({ texts })
    wx.setNavigationBarTitle({ title: texts.title })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    // setData 是异步的：用户输完最后一个字符立刻点提交时，this.data 可能还是旧值
    // 这里用普通 JS 属性同步镜像最新输入，提交时优先读镜像
    this['_' + field] = e.detail.value
    this.setData({ [field]: e.detail.value })
  },

  onAutoLoginChange(e) {
    this.setData({ autoLogin: e.detail.value.length > 0 })
  },

  async toggleLang() {
    const next = i18n.getLang() === 'zh' ? 'en' : 'zh'
    app.setLang(next)
    try {
      await wx.cloud.callFunction({ name: 'auth', data: { action: 'setLang', lang: next } })
    } catch (err) {
      console.error('sync lang failed', err)
    }
    this.setTexts()
  },

  toggleInvite() {
    this.setData({ inviteVisible: !this.data.inviteVisible })
  },

  async submitInvite() {
    const inviteCode = this.latest('inviteCode')
    const inviteName = this.latest('inviteName')
    const { texts } = this.data
    if (!inviteCode.trim() || !inviteName.trim()) {
      wx.showToast({ title: texts.fillRequired, icon: 'none' })
      return
    }
    wx.showLoading({ title: i18n.t('ENTRY_VERIFYING') })
    try {
      const res = await wx.cloud.callFunction({
        name: 'auth',
        data: { action: 'redeemAdminInvite', inviteCode: inviteCode.trim(), name: inviteName.trim(), lang: i18n.getLang() }
      })
      wx.hideLoading()
      const r = res.result || {}
      if (r.code === 0) {
        wx.showToast({ title: r.msg, icon: 'success' })
        this.setData({ inviteVisible: false, inviteCode: '', inviteName: '' })
        this.checkAdmin()
      } else {
        wx.showToast({ title: r.msg || i18n.t('ENTRY_VERIFY_FAIL'), icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error(err)
      wx.showToast({ title: i18n.t('ENTRY_VERIFY_FAIL'), icon: 'none' })
    }
  },

  goAdmin() {
    // 管理员进后台时也补一次订阅推送额度（授权按微信账号维度，与值日生登录同一官方弹窗）
    this.askSubscribe().then(() => {
      wx.navigateTo({ url: '/pages/admin/admin' })
    })
  },

  // 请求订阅消息授权（模板 ID 未配置时自动跳过）。
  // 微信要求 wx.requestSubscribeMessage 必须在用户点击手势内同步调用，
  // 因此本方法在"进入系统"按钮的点击事件里、任何 await 之前调用。
  // 返回 Promise：授权弹窗关闭时 resolve（10 秒超时兜底），
  // 调用方应在跳转前 await，避免 switchTab 把弹窗打断。
  // 真机上用户勾选"总是保持以上选择"后，后续调用静默自动授权；
  // 一次授权可推送一条消息，每次登录调用一次正好补充推送额度。
  askSubscribe() {
    if (!config.SUBSCRIBE_TMPL_ID) return Promise.resolve()
    return new Promise(resolve => {
      const timer = setTimeout(resolve, 10000)
      wx.requestSubscribeMessage({
        tmplIds: [config.SUBSCRIBE_TMPL_ID],
        complete: () => { clearTimeout(timer); resolve() }
      })
    })
  },

  // 读取输入的最新值：优先同步镜像，回退 this.data（详见 onInput 注释）
  latest(field) {
    const v = this['_' + field]
    return v !== undefined ? v : (this.data[field] || '')
  },

  async submit() {
    const weekCode = this.latest('weekCode')
    const studentNo = this.latest('studentNo')
    const { texts } = this.data
    if (!weekCode.trim() || !studentNo.trim()) {
      wx.showToast({ title: texts.fillRequired, icon: 'none' })
      return
    }
    const subscribeDone = this.askSubscribe() // 必须在点击手势内同步调起，不能放在 await 之后
    wx.showLoading({ title: i18n.t('ENTRY_VERIFYING') })
    try {
      const res = await wx.cloud.callFunction({
        name: 'auth',
        data: { action: 'verify', weekCode: weekCode.trim(), studentNo: studentNo.trim(), lang: i18n.getLang() }
      })
      wx.hideLoading()
      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg, icon: 'none' })
        return
      }
      const d = res.result.data
      wx.setStorageSync('dutyStudent', d.student)
      wx.setStorageSync('dutyWeekStart', d.weekStart)
      wx.setStorageSync('dutyWindow', d.window)
      wx.setStorageSync('autoLogin', this.data.autoLogin)
      await subscribeDone // 等用户点完授权弹窗再跳转，避免弹窗被打断
      wx.switchTab({ url: '/pages/status/status' })
    } catch (err) {
      wx.hideLoading()
      console.error(err)
      wx.showToast({ title: i18n.t('ENTRY_VERIFY_FAIL'), icon: 'none' })
    }
  }
})
