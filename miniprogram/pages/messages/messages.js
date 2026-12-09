const i18n = require('../../utils/i18n.js')
const { formatTime } = require('../../utils/util.js')

Page({
  data: {
    loading: true,
    messages: [],
    modalVisible: false,
    currentMessage: null,
    texts: {}
  },

  onShow() {
    this.setTexts()
    const tb = this.getTabBar && this.getTabBar()
    if (tb) {
      tb.setData({ selected: 3 })
      if (tb.refresh) tb.refresh()
    }
    this.load()
  },

  setTexts() {
    const texts = {
      title: i18n.t('MESSAGES_TITLE'),
      empty: i18n.t('MESSAGES_EMPTY'),
      unread: i18n.t('MESSAGES_UNREAD'),
      detailTitle: i18n.t('MESSAGES_DETAIL_TITLE'),
      close: i18n.t('MESSAGES_CLOSE')
    }
    this.setData({ texts })
    wx.setNavigationBarTitle({ title: texts.title })
  },

  setTabBarBadge(count) {
    const tb = this.getTabBar && this.getTabBar()
    if (tb) tb.setData({ badge: count || 0 })
  },

  async load() {
    this.setData({ loading: true })
    try {
      const dutyStudent = wx.getStorageSync('dutyStudent') || {}
      const studentNo = dutyStudent.studentNo
      if (!studentNo) {
        wx.showToast({ title: i18n.t('MESSAGES_LOGIN_REQUIRED'), icon: 'none' })
        this.setData({ loading: false })
        return
      }
      const res = await wx.cloud.callFunction({ name: 'notify', data: { action: 'listMessages', toRole: studentNo } })
      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg, icon: 'none' })
        return
      }
      const currentLang = i18n.getLang()
      const messages = res.result.data.map(m => ({
        ...m,
        displayTitle: currentLang === 'en' && m.titleEn ? m.titleEn : m.title,
        displayContent: currentLang === 'en' && m.contentEn ? m.contentEn : m.content,
        timeStr: formatTime(m.createdAt)
      }))
      const unreadCount = messages.filter(m => !m.read).length
      this.setData({ messages, loading: false })
      this.setTabBarBadge(unreadCount)
    } catch (err) {
      console.error(err)
      wx.showToast({ title: i18n.t('COMMON_LOAD_FAIL'), icon: 'none' })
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

  async markRead(id) {
    try {
      await wx.cloud.callFunction({ name: 'notify', data: { action: 'markRead', messageId: id } })
      const messages = this.data.messages.map(m => m._id === id ? { ...m, read: true } : m)
      const unreadCount = messages.filter(m => !m.read).length
      this.setData({ messages })
      this.setTabBarBadge(unreadCount)
    } catch (err) {
      console.error(err)
    }
  }
})
