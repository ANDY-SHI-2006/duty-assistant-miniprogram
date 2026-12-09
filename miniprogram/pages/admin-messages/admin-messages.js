const i18n = require('../../utils/i18n.js')
const { formatTime } = require('../../utils/util.js')

Page({
  data: {
    loading: true,
    error: false,
    messages: [],
    modalVisible: false,
    currentMessage: null,
    texts: {}
  },

  onShow() {
    this.setTexts()
    this.load()
  },

  setTexts() {
    const texts = {
      title: i18n.t('MESSAGES_TITLE'),
      loading: i18n.t('COMMON_LOADING'),
      empty: i18n.t('MESSAGES_EMPTY'),
      unread: i18n.t('MESSAGES_UNREAD'),
      loadFail: i18n.t('ADMIN_MESSAGES_LOAD_FAIL'),
      retry: i18n.t('ADMIN_MESSAGES_RETRY'),
      detailTitle: i18n.t('MESSAGES_DETAIL_TITLE'),
      close: i18n.t('MESSAGES_CLOSE'),
      markAllRead: i18n.t('MESSAGES_MARK_ALL_READ')
    }
    this.setData({ texts })
    wx.setNavigationBarTitle({ title: texts.title })
  },

  async load() {
    this.setData({ loading: true, error: false })
    try {
      const loginRes = await wx.cloud.callFunction({ name: 'login' })
      const openid = loginRes.result && loginRes.result.openid
      if (!openid) {
        wx.showToast({ title: i18n.t('MESSAGES_LOGIN_REQUIRED'), icon: 'none' })
        this.setData({ loading: false, error: true })
        return
      }
      const res = await wx.cloud.callFunction({ name: 'notify', data: { action: 'listMessages', toRole: 'admin' } })
      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg, icon: 'none' })
        this.setData({ loading: false, error: true })
        return
      }
      const currentLang = i18n.getLang()
      this.setData({
        messages: res.result.data.map(m => ({
          ...m,
          displayTitle: currentLang === 'en' && m.titleEn ? m.titleEn : m.title,
          displayContent: currentLang === 'en' && m.contentEn ? m.contentEn : m.content,
          timeStr: formatTime(m.createdAt)
        })),
        loading: false
      })
    } catch (err) {
      console.error(err)
      this.setData({ loading: false, error: true })
      wx.showToast({ title: i18n.t('ADMIN_MESSAGES_LOAD_FAIL'), icon: 'none' })
    }
  },

  openDetail(e) {
    const id = e.currentTarget.dataset.id
    const message = this.data.messages.find(m => m._id === id)
    if (!message) return
    this.setData({ modalVisible: true, currentMessage: message })
    this.markRead(id)
  },

  closeModal() {
    this.setData({ modalVisible: false, currentMessage: null })
  },

  onModalContentTap() {
    // 阻止冒泡，避免点击弹层内容时关闭
  },

  async markAllRead() {
    try {
      await wx.cloud.callFunction({ name: 'notify', data: { action: 'markAllRead' } })
      const messages = this.data.messages.map(m => ({ ...m, read: true }))
      this.setData({ messages })
    } catch (err) {
      console.error(err)
    }
  },

  async markRead(id) {
    try {
      await wx.cloud.callFunction({ name: 'notify', data: { action: 'markRead', messageId: id } })
      const messages = this.data.messages.map(m => m._id === id ? { ...m, read: true } : m)
      this.setData({ messages })
    } catch (err) {
      console.error(err)
    }
  }
})
