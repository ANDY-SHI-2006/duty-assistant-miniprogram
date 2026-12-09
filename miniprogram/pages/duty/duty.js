const i18n = require('../../utils/i18n.js')
const modal = require('../../utils/modal.js')
const subscribe = require('../../utils/subscribe.js')
const { formatTime } = require('../../utils/util.js')

Page({
  data: {
    loading: true,
    hasJob: false,
    hasCheckpoints: false,
    hasSubmission: false,
    loadError: false,
    notMyWeek: false,
    notMyWeekDate: '',
    notMyWeekText: '',
    checkpoints: [],
    notes: {},
    expandedHistory: {},
    texts: {}
  },

  onLoad() {
    this.setTexts()
  },

  onShow() {
    this.setTexts()
    const tb = this.getTabBar && this.getTabBar()
    if (tb) {
      tb.setData({ selected: 2 })
      if (tb.refresh) tb.refresh()
    }
    this.load()
  },

  setTexts() {
    const texts = {
      title: i18n.t('DUTY_TITLE'),
      status: i18n.t('COMMON_STATUS'),
      modelPhoto: i18n.t('DUTY_MODEL_PHOTO'),
      pending: i18n.t('DUTY_STATUS_PENDING'),
      approved: i18n.t('DUTY_STATUS_APPROVED'),
      rejected: i18n.t('DUTY_STATUS_REJECTED'),
      withdrawn: i18n.t('DUTY_STATUS_WITHDRAWN'),
      rejectReason: i18n.t('DUTY_REJECT_REASON'),
      upload: i18n.t('DUTY_UPLOAD'),
      reupload: i18n.t('DUTY_REUPLOAD'),
      uploading: i18n.t('DUTY_UPLOADING'),
      submitFail: i18n.t('DUTY_SUBMIT_FAIL'),
      noJob: i18n.t('DUTY_NO_JOB'),
      noJobTip: i18n.t('DUTY_NO_JOB_TIP'),
      noCheckpoint: i18n.t('DUTY_NO_CHECKPOINT'),
      firstSubmitTitle: i18n.t('DUTY_FIRST_SUBMIT_TITLE'),
      firstSubmitContent: i18n.t('DUTY_FIRST_SUBMIT_CONTENT'),
      note: i18n.t('DUTY_NOTE'),
      notePlaceholder: i18n.t('DUTY_NOTE_PLACEHOLDER'),
      withdraw: i18n.t('DUTY_WITHDRAW'),
      withdrawConfirmTitle: i18n.t('DUTY_WITHDRAW_CONFIRM_TITLE'),
      withdrawConfirmContent: i18n.t('DUTY_WITHDRAW_CONFIRM_CONTENT'),
      history: i18n.t('DUTY_HISTORY'),
      historyVersionPrefix: i18n.t('DUTY_HISTORY_VERSION_PREFIX'),
      historyVersionSuffix: i18n.t('DUTY_HISTORY_VERSION_SUFFIX'),
      confirm: i18n.t('COMMON_CONFIRM'),
      cancel: i18n.t('COMMON_CANCEL'),
      empty: i18n.t('COMMON_EMPTY')
    }
    this.setData({ texts })
    if (this.data.notMyWeek) {
      this.setData({ notMyWeekText: i18n.t('STATUS_NOT_MY_WEEK', { week: this.data.notMyWeekDate || '--' }) })
    }
    wx.setNavigationBarTitle({ title: texts.title })
  },

  async load() {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) {
      wx.redirectTo({ url: '/pages/entry/entry' })
      return
    }
    this.setData({ loading: true, loadError: false })
    try {
      const res = await wx.cloud.callFunction({ name: 'submit', data: { action: 'listCheckpoints', weekStart } })
      if (res.result.code === 2) {
        const week = (res.result.data && res.result.data.dutyWeekStart) || '--'
        this.setData({
          loading: false,
          loadError: false,
          notMyWeek: true,
          notMyWeekDate: week,
          notMyWeekText: i18n.t('STATUS_NOT_MY_WEEK', { week }),
          checkpoints: []
        })
        return
      }
      if (res.result.code !== 0) {
        this.setData({ loading: false, loadError: true })
        wx.showToast({ title: res.result.msg, icon: 'none' })
        return
      }
      this.setData({ notMyWeek: false })
      const { assignment, checkpoints, hasSubmission } = res.result.data
      const isEn = i18n.getLang() === 'en'
      const formattedCheckpoints = checkpoints.map(cp => ({
        ...cp,
        name: (isEn && cp.nameEn) ? cp.nameEn : cp.name,
        description: (isEn && cp.descriptionEn) ? cp.descriptionEn : cp.description,
        modelPhotos: (Array.isArray(cp.modelPhotoFileIDs) && cp.modelPhotoFileIDs.length) ? cp.modelPhotoFileIDs : (cp.modelPhotoFileID ? [cp.modelPhotoFileID] : []),
        history: (cp.history || []).map(h => ({
          ...h,
          timeStr: formatTime(h.submittedAt)
        }))
      }))
      this.setData({
        hasJob: !!assignment,
        hasCheckpoints: checkpoints.length > 0,
        hasSubmission: !!hasSubmission,
        checkpoints: formattedCheckpoints,
        expandedHistory: {},
        loading: false,
        loadError: false
      })
    } catch (err) {
      console.error(err)
      this.setData({ loading: false, loadError: true })
      wx.showToast({ title: i18n.t('COMMON_LOAD_FAIL'), icon: 'none' })
    }
  },

  async preview(e) {
    let url = e.currentTarget.dataset.url
    if (!url) return
    let urls = e.currentTarget.dataset.urls || [url]
    const cloudUrls = [url, ...urls].filter(u => u && u.indexOf('cloud://') === 0)
    if (cloudUrls.length) {
      const res = await wx.cloud.getTempFileURL({ fileList: cloudUrls })
      const map = {}
      for (const f of res.fileList) map[f.fileID] = f.tempFileURL
      if (map[url]) url = map[url]
      urls = urls.map(u => map[u] || u)
    }
    wx.previewImage({ urls, current: url })
  },

  upload(e) {
    const checkpointId = e.currentTarget.dataset.id
    const cp = this.data.checkpoints.find(c => c._id === checkpointId)
    if (cp && cp.latestSubmission && cp.latestSubmission.status === 'pending') {
      this.withdraw(cp.latestSubmission._id)
      return
    }
    if (this.data.hasSubmission) {
      this.doUpload(checkpointId)
      return
    }
    modal.confirm({
      title: this.data.texts.firstSubmitTitle,
      content: this.data.texts.firstSubmitContent,
      success: (r) => {
        if (r.confirm) this.doUpload(checkpointId)
      }
    })
  },

  onNoteInput(e) {
    const checkpointId = e.currentTarget.dataset.id
    this.setData({ [`notes.${checkpointId}`]: e.detail.value })
  },

  toggleHistory(e) {
    const checkpointId = e.currentTarget.dataset.id
    const key = `expandedHistory.${checkpointId}`
    this.setData({ [key]: !this.data.expandedHistory[checkpointId] })
  },

  withdraw(submissionId) {
    modal.confirm({
      title: this.data.texts.withdrawConfirmTitle,
      content: this.data.texts.withdrawConfirmContent,
      success: async (r) => {
        if (!r.confirm) return
        try {
          const res = await wx.cloud.callFunction({ name: 'submit', data: { action: 'withdraw', submissionId } })
          wx.showToast({ title: res.result.msg, icon: res.result.code === 0 ? 'success' : 'none' })
          if (res.result.code === 0) this.load()
        } catch (err) {
          console.error(err)
          wx.showToast({ title: this.data.texts.submitFail, icon: 'none' })
        }
      }
    })
  },

  async doUpload(checkpointId) {
    subscribe.askSilent() // 打卡提交时静默补推送额度（节流）
    try {
      const res = await wx.chooseMedia({ count: 9, mediaType: ['image'], sourceType: ['album', 'camera'] })
      if (!res.tempFiles.length) return
      const fileIDs = []
      wx.showLoading({ title: this.data.texts.uploading })
      for (const f of res.tempFiles) {
        const ext = (f.tempFilePath.match(/\.(\w+)$/) || [, 'jpg'])[1]
        const cloudPath = `submissions/${Date.now()}_${Math.random().toString(36).slice(-6)}.${ext}`
        const up = await wx.cloud.uploadFile({ cloudPath, filePath: f.tempFilePath })
        fileIDs.push(up.fileID)
      }
      wx.hideLoading()
      const weekStart = wx.getStorageSync('dutyWeekStart')
      const note = this.data.notes[checkpointId] || ''
      const subRes = await wx.cloud.callFunction({
        name: 'submit',
        data: { action: 'submitCheckpoint', weekStart, checkpointId, photoFileIDs: fileIDs, note }
      })
      wx.showToast({ title: subRes.result.msg, icon: subRes.result.code === 0 ? 'success' : 'none' })
      if (subRes.result.code === 0) this.load()
    } catch (err) {
      wx.hideLoading()
      if (err && err.errMsg && err.errMsg.includes('cancel')) return
      console.error(err)
      wx.showToast({ title: this.data.texts.submitFail, icon: 'none' })
    }
  }
})
