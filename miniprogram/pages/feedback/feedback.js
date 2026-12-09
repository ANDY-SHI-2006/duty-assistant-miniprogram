// pages/feedback/feedback.js 意见反馈
const i18n = require('../../utils/i18n.js')
const subscribe = require('../../utils/subscribe.js')

const CAT_KEYS = ['miniprogram', 'arrangement', 'checkpoint', 'other']

Page({
  data: {
    texts: {},
    categoryRange: [],
    categoryIndex: 0,
    content: '',
    photos: [],
    list: [],
    submitting: false
  },

  onLoad() {
    this.setTexts()
    this.loadList()
  },

  onShow() {
    this.setTexts()
  },

  setTexts() {
    wx.setNavigationBarTitle({ title: i18n.t('FB_PAGE_TITLE') })
    this.setData({
      texts: {
        pageTitle: i18n.t('FB_PAGE_TITLE'),
        category: i18n.t('FB_CATEGORY'),
        content: i18n.t('FB_CONTENT'),
        contentPlaceholder: i18n.t('FB_CONTENT_PLACEHOLDER'),
        photos: i18n.t('FB_PHOTOS'),
        submit: i18n.t('FB_SUBMIT'),
        myList: i18n.t('FB_MY_LIST'),
        empty: i18n.t('FB_EMPTY'),
        adminReply: i18n.t('FB_ADMIN_REPLY')
      },
      categoryRange: CAT_KEYS.map(k => i18n.t('FB_CAT_' + k.toUpperCase()))
    })
  },

  onCategoryChange(e) {
    this.setData({ categoryIndex: parseInt(e.detail.value) })
  },

  onContentInput(e) {
    this.setData({ content: e.detail.value })
  },

  async choosePhotos() {
    const remain = 3 - this.data.photos.length
    if (remain <= 0) return
    let res
    try {
      res = await wx.chooseMedia({ count: remain, mediaType: ['image'], sourceType: ['album', 'camera'] })
    } catch (err) {
      if (err && err.errMsg && err.errMsg.includes('cancel')) return
      throw err
    }
    if (!res.tempFiles.length) return
    wx.showLoading({ title: i18n.t('COMMON_UPLOADING') })
    const newIds = []
    for (const f of res.tempFiles) {
      const ext = (f.tempFilePath.match(/\.(\w+)$/) || [, 'jpg'])[1]
      const cloudPath = `feedback/${Date.now()}_${Math.random().toString(36).slice(-6)}.${ext}`
      const up = await wx.cloud.uploadFile({ cloudPath, filePath: f.tempFilePath })
      newIds.push(up.fileID)
    }
    wx.hideLoading()
    this.setData({ photos: [...this.data.photos, ...newIds] })
  },

  removePhoto(e) {
    const photos = [...this.data.photos]
    photos.splice(e.currentTarget.dataset.index, 1)
    this.setData({ photos })
  },

  previewPhoto(e) {
    wx.previewImage({ current: e.currentTarget.dataset.url, urls: e.currentTarget.dataset.urls })
  },

  async submit() {
    subscribe.askSilent()
    if (this.data.submitting) return
    const content = this.data.content.trim()
    if (!content) {
      wx.showToast({ title: i18n.t('FB_CONTENT_PLACEHOLDER'), icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'submit',
        data: {
          action: 'submitFeedback',
          category: CAT_KEYS[this.data.categoryIndex],
          content,
          photos: this.data.photos
        }
      })
      wx.showToast({ title: res.result.msg, icon: res.result.code === 0 ? 'success' : 'none' })
      if (res.result.code === 0) {
        this.setData({ content: '', photos: [], categoryIndex: 0 })
        this.loadList()
      }
    } finally {
      this.setData({ submitting: false })
    }
  },

  async loadList() {
    const res = await wx.cloud.callFunction({ name: 'submit', data: { action: 'listMyFeedback' } })
    if (res.result.code !== 0) return
    const statusKey = { pending: 'FB_STATUS_PENDING', replied: 'FB_STATUS_REPLIED', resolved: 'FB_STATUS_RESOLVED' }
    const list = res.result.data.map(f => ({
      ...f,
      photos: f.photos || [],
      categoryText: i18n.t('FB_CAT_' + String(f.category || 'other').toUpperCase()),
      statusText: i18n.t(statusKey[f.status] || 'FB_STATUS_PENDING'),
      timeStr: this.formatTime(f.createdAt)
    }))
    this.setData({ list })
  },

  formatTime(date) {
    if (!date) return ''
    const d = new Date(date)
    const pad = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
})
