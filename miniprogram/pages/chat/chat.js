const subscribe = require('../../utils/subscribe.js')
const i18n = require('../../utils/i18n.js')
const { formatTime } = require('../../utils/util.js')

Page({
  data: {
    loading: true,
    noPermission: false,
    noPermissionText: '',
    messages: [],
    myNo: '',
    inputText: '',
    sending: false,
    hasMore: false,
    scrollToId: '',
    inputBarStyle: '',
    listPadStyle: '',
    texts: {}
  },

  onLoad() {
    this.setTexts()
    this.computeLayout()
  },

  // JS 精确计算固定输入栏位置与列表底部留白：
  // 输入栏 bottom = 自定义 tabBar(100rpx=50px) + 底部安全区；
  // 列表 padding-bottom = 输入栏高(~48px) + tabBar(50px) + 安全区 + 余量
  // 不用 flex/vh/env/calc（WeChatLib 部分版本会丢规则或 flex:1 计算错误）
  computeLayout() {
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const safeBottom = win.safeArea ? Math.max(0, win.screenHeight - win.safeArea.bottom) : 0
      this.setData({
        inputBarStyle: `bottom:${50 + safeBottom}px;`,
        listPadStyle: `padding-bottom:${115 + safeBottom}px;`
      })
    } catch (e) {}
  },

  onShow() {
    this.setTexts()
    const tb = this.getTabBar && this.getTabBar()
    if (tb) {
      tb.setData({ selected: 4, chatBadge: 0 })
      if (tb.refresh) tb.refresh()
    }
    this.init()
  },

  onHide() {
    this.stopPoll()
  },

  onUnload() {
    this.stopPoll()
  },

  setTexts() {
    const texts = {
      title: i18n.t('CHAT_TITLE'),
      placeholder: i18n.t('CHAT_INPUT_PLACEHOLDER'),
      send: i18n.t('CHAT_SEND'),
      empty: i18n.t('CHAT_EMPTY'),
      loadMore: i18n.t('CHAT_LOAD_MORE'),
      adminLabel: i18n.t('CHAT_ADMIN_LABEL'),
      me: i18n.t('CHAT_ME'),
      sendFail: i18n.t('CHAT_SEND_FAIL'),
      uploading: i18n.t('COMMON_UPLOADING')
    }
    this.setData({ texts })
    wx.setNavigationBarTitle({ title: texts.title })
  },

  async init() {
    this.stopPoll()
    await this.loadMessages(true)
    this.markRead()
    this.pollTimer = setInterval(() => this.loadMessages(false), 4000)
  },

  stopPoll() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  },

  async loadMessages(isInitial) {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) {
      wx.redirectTo({ url: '/pages/entry/entry' })
      return
    }
    try {
      const res = await wx.cloud.callFunction({ name: 'chat', data: { action: 'list', weekStart, asRole: 'student' } })
      if (res.result.code !== 0) {
        if (isInitial) this.setData({ loading: false, noPermission: true, noPermissionText: res.result.msg || this.data.texts.empty })
        return
      }
      const { messages, myNo } = res.result.data
      const formatted = messages.map(m => ({ ...m, timeStr: formatTime(m.createdAt) }))
      const lastOld = this.data.messages.length ? this.data.messages[this.data.messages.length - 1]._id : ''
      const lastNew = formatted.length ? formatted[formatted.length - 1]._id : ''
      this.setData({
        loading: false,
        noPermission: false,
        messages: formatted,
        myNo,
        hasMore: formatted.length >= 50
      })
      if (isInitial || lastNew !== lastOld) {
        this.scrollToBottom()
        if (!isInitial) this.markRead()
      }
    } catch (err) {
      console.error(err)
      if (isInitial) this.setData({ loading: false })
    }
  },

  scrollToBottom() {
    setTimeout(() => {
      this.setData({ scrollToId: 'chat-bottom' })
    }, 100)
  },

  async markRead() {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) return
    try {
      await wx.cloud.callFunction({ name: 'chat', data: { action: 'markRead', weekStart } })
      const tb = this.getTabBar && this.getTabBar()
      if (tb) tb.setData({ chatBadge: 0 })
    } catch (e) {}
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value })
  },

  async send() {
    subscribe.askSilent()
    const content = this.data.inputText.trim()
    if (!content || this.data.sending) return
    this.setData({ sending: true })
    const weekStart = wx.getStorageSync('dutyWeekStart')
    try {
      const res = await wx.cloud.callFunction({
        name: 'chat',
        data: { action: 'send', weekStart, type: 'text', content, asRole: 'student' }
      })
      if (res.result.code === 0) {
        this.setData({ inputText: '' })
        await this.loadMessages(false)
      } else {
        wx.showToast({ title: res.result.msg, icon: 'none' })
      }
    } catch (err) {
      wx.showToast({ title: this.data.texts.sendFail, icon: 'none' })
    }
    this.setData({ sending: false })
  },

  async sendImage() {
    let res
    try {
      res = await wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'] })
    } catch (err) {
      return
    }
    if (!res.tempFiles.length) return
    wx.showLoading({ title: this.data.texts.uploading })
    try {
      const f = res.tempFiles[0]
      const ext = (f.tempFilePath.match(/\.(\w+)$/) || [, 'jpg'])[1]
      const cloudPath = `chat/${Date.now()}_${Math.random().toString(36).slice(-6)}.${ext}`
      const up = await wx.cloud.uploadFile({ cloudPath, filePath: f.tempFilePath })
      const weekStart = wx.getStorageSync('dutyWeekStart')
      const sendRes = await wx.cloud.callFunction({
        name: 'chat',
        data: { action: 'send', weekStart, type: 'image', fileIDs: [up.fileID], asRole: 'student' }
      })
      wx.hideLoading()
      if (sendRes.result.code === 0) {
        await this.loadMessages(false)
      } else {
        wx.showToast({ title: sendRes.result.msg, icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: this.data.texts.sendFail, icon: 'none' })
    }
  },

  async preview(e) {
    let url = e.currentTarget.dataset.url
    if (url.indexOf('cloud://') === 0) {
      const res = await wx.cloud.getTempFileURL({ fileList: [url] })
      url = res.fileList[0].tempFileURL
    }
    wx.previewImage({ urls: [url], current: url })
  }
})
