const i18n = require('../../utils/i18n.js')
const modal = require('../../utils/modal.js')
const { formatTime } = require('../../utils/util.js')
const app = getApp()

Page({
  data: {
    loading: true,
    student: null,
    weekStart: '',
    weekStartStr: '',
    dutyWeekStr: '',
    window: {},
    windowLabel: '',
    isDutyWeek: false,
    assignment: null,
    pendingSwapCount: 0,
    unreadCount: 0,
    isAdmin: false,
    texts: {}
  },

  onLoad() {
    this.setTexts()
    this.load()
  },

  onShow() {
    this.setTexts()
    const tb = this.getTabBar && this.getTabBar()
    if (tb) tb.setData({ selected: 0 })
    this.refreshUnreadCount()
  },

  setTabBarBadge(count) {
    const tb = this.getTabBar && this.getTabBar()
    if (tb) tb.setData({ badge: count || 0 })
  },

  async refreshUnreadCount() {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) return
    try {
      const res = await wx.cloud.callFunction({ name: 'auth', data: { action: 'getStatus', weekStart, lang: i18n.getLang() } })
      if (res.result.code === 0 && res.result.data) {
        const unreadCount = res.result.data.unreadCount || 0
        this.setData({ unreadCount, unreadMessagesDesc: i18n.t('STATUS_UNREAD_MESSAGES_DESC', { count: unreadCount }) })
        this.setTabBarBadge(unreadCount)
      }
    } catch (err) {
      console.error(err)
    }
    try {
      const chatRes = await wx.cloud.callFunction({ name: 'chat', data: { action: 'unreadCount', weekStart } })
      const chatBadge = (chatRes.result && chatRes.result.data && chatRes.result.data.count) || 0
      const tb = this.getTabBar && this.getTabBar()
      if (tb) tb.setData({ chatBadge })
    } catch (e) {}
  },

  setTexts() {
    const texts = {
      title: i18n.t('STATUS_TITLE'),
      currentStatus: i18n.t('STATUS_CURRENT_STATUS'),
      dutyWeek: i18n.t('STATUS_DUTY_WEEK'),
      dutyStudent: i18n.t('STATUS_DUTY_STUDENT'),
      notMyWeek: i18n.t('STATUS_NOT_MY_WEEK', { week: this.data.dutyWeekStr || '--' }),
      waitingTitle: i18n.t('STATUS_WAITING_TITLE'),
      waitingDesc: i18n.t('STATUS_WAITING_DESC'),
      makeupTitle: i18n.t('STATUS_MAKEUP_TITLE'),
      makeupDesc: i18n.t('STATUS_MAKEUP_DESC'),
      myJob: i18n.t('STATUS_MY_JOB'),
      noJob: i18n.t('STATUS_NO_JOB'),
      jobSource: i18n.t('STATUS_JOB_SOURCE'),
      pendingSwap: i18n.t('STATUS_PENDING_SWAP'),
      pendingSwapDesc: i18n.t('STATUS_PENDING_SWAP_DESC'),
      unreadMessages: i18n.t('STATUS_UNREAD_MESSAGES'),
      unreadMessagesDesc: i18n.t('STATUS_UNREAD_MESSAGES_DESC', { count: this.data.unreadCount || 0 }),
      goGrab: i18n.t('STATUS_GO_GRAB'),
      goDuty: i18n.t('STATUS_GO_DUTY'),
      adminEntry: i18n.t('STATUS_ADMIN_ENTRY'),
      logout: i18n.t('STATUS_LOGOUT'),
      feedback: i18n.t('STATUS_FEEDBACK'),
      logoutConfirm: i18n.t('STATUS_LOGOUT_CONFIRM'),
      langLabel: i18n.t('LANG_SWITCH'),
      langZh: i18n.t('LANG_ZH'),
      langEn: i18n.t('LANG_EN')
    }
    this.setData({ texts })
    this.setData({
      windowLabel: this.windowLabelText(this.data.window && this.data.window.status),
      pendingSwapDesc: i18n.t('STATUS_PENDING_SWAP_DESC', { count: this.data.pendingSwapCount || 0 }),
      unreadMessagesDesc: i18n.t('STATUS_UNREAD_MESSAGES_DESC', { count: this.data.unreadCount || 0 })
    })
    if (this.data.assignment && this.data.assignment.source) {
      const isEnNow = i18n.getLang() === 'en'
      this.setData({
        'assignment.sourceText': i18n.sourceText(this.data.assignment.source),
        'assignment.jobTitle': (isEnNow && this.data.assignment.jobTitleEn) ? this.data.assignment.jobTitleEn : this.data.assignment.jobTitleZh
      })
    }
    wx.setNavigationBarTitle({ title: texts.title })
  },

  windowLabelText(status) {
    const key = {
      waiting: 'STATUS_WINDOW_WAITING',
      grabbing: 'STATUS_WINDOW_GRABBING',
      swapOnly: 'STATUS_WINDOW_SWAP_ONLY',
      makeup: 'STATUS_WINDOW_MAKEUP'
    }[status]
    return key ? i18n.t(key) : (this.data.window.label || '')
  },

  async load() {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) {
      wx.redirectTo({ url: '/pages/entry/entry' })
      return
    }
    this.setData({ loading: true })
    wx.cloud.callFunction({ name: 'auth', data: { action: 'setLang', lang: i18n.getLang() } }).catch(() => {})
    try {
      const [statusRes, adminRes] = await Promise.all([
        wx.cloud.callFunction({ name: 'auth', data: { action: 'getStatus', weekStart, lang: i18n.getLang() } }),
        wx.cloud.callFunction({ name: 'admin', data: { action: 'checkAdminStatus' } })
      ])
      if (statusRes.result.code !== 0) {
        wx.showToast({ title: statusRes.result.msg, icon: 'none' })
        return
      }
      const d = statusRes.result.data
      const isEn = i18n.getLang() === 'en'
      const dutyWeekStr = d.student.dutyWeekStart ? formatTime(d.student.dutyWeekStart) : '--'
      let assignment = d.assignment
      if (assignment) {
        assignment = {
          ...assignment,
          jobTitleZh: assignment.jobTitle,
          jobTitle: (isEn && assignment.jobTitleEn) ? assignment.jobTitleEn : assignment.jobTitle,
          sourceText: i18n.sourceText(assignment.source)
        }
      }
      this.setData({
        student: d.student,
        weekStart: d.weekStart,
        weekStartStr: formatTime(d.weekStart),
        dutyWeekStr,
        'texts.notMyWeek': i18n.t('STATUS_NOT_MY_WEEK', { week: dutyWeekStr }),
        window: d.window,
        windowLabel: this.windowLabelText(d.window && d.window.status),
        isDutyWeek: d.isDutyWeek,
        assignment,
        pendingSwapCount: d.pendingSwapCount,
        pendingSwapDesc: i18n.t('STATUS_PENDING_SWAP_DESC', { count: d.pendingSwapCount }),
        unreadCount: d.unreadCount || 0,
        unreadMessagesDesc: i18n.t('STATUS_UNREAD_MESSAGES_DESC', { count: d.unreadCount || 0 }),
        isAdmin: adminRes.result.data.isAdmin,
        loading: false
      })
      this.setTabBarBadge(d.unreadCount || 0)
      // 兜底自动分配：仅补做阶段（周四 00:00 后）发起；其他阶段不调，避免无效云调用
      if (d.window.status === 'makeup') {
        wx.cloud.callFunction({ name: 'grab', data: { action: 'ensureAutoAssigned', weekStart } }).catch(() => {})
      }
    } catch (err) {
      console.error(err)
      wx.showToast({ title: i18n.t('COMMON_LOAD_FAIL'), icon: 'none' })
    }
  },

  async toggleLang() {
    const next = i18n.getLang() === 'zh' ? 'en' : 'zh'
    app.setLang(next)
    const tb = this.getTabBar && this.getTabBar()
    if (tb && tb.refresh) tb.refresh()
    try {
      await wx.cloud.callFunction({ name: 'auth', data: { action: 'setLang', lang: next } })
    } catch (err) {
      console.error('sync lang failed', err)
    }
    this.setTexts()
  },

  goGrab() {
    wx.switchTab({ url: '/pages/grab/grab' })
  },

  goDuty() {
    wx.switchTab({ url: '/pages/duty/duty' })
  },

  goFeedback() {
    wx.navigateTo({ url: '/pages/feedback/feedback' })
  },

  goMessages() {
    wx.switchTab({ url: '/pages/messages/messages' })
  },

  goAdmin() {
    wx.navigateTo({ url: '/pages/admin/admin' })
  },

  logout() {
    modal.confirm({
      title: this.data.texts.logout,
      content: this.data.texts.logoutConfirm,
      success: (r) => {
        if (!r.confirm) return
        wx.removeStorageSync('dutyStudent')
        wx.removeStorageSync('dutyWeekStart')
        wx.removeStorageSync('dutyWindow')
        wx.removeStorageSync('autoLogin')
        wx.reLaunch({ url: '/pages/entry/entry' })
      }
    })
  }
})
