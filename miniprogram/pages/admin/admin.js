const i18n = require('../../utils/i18n.js')
const modal = require('../../utils/modal.js')
const subscribe = require('../../utils/subscribe.js')
const config = require('../../utils/config.js')
const { formatTime } = require('../../utils/util.js')

function pad(n) {
  return n < 10 ? '0' + n : String(n)
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function getMonday(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  const day = d.getDay()
  const diff = d.getDate() - (day === 0 ? 6 : day - 1)
  d.setDate(diff)
  return d
}

function getMondaysOfMonth(year, month) {
  const days = []
  const d = new Date(year, month - 1, 1)
  while (d.getMonth() === month - 1) {
    if (d.getDay() === 1) {
      days.push(`${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)
    }
    d.setDate(d.getDate() + 1)
  }
  return days
}

Page({
  data: {
    isAdmin: false,
    loading: true,
    currentTab: 0,
    tabs: [],
    unreadCount: 0,
    weekStart: '',
    weekStartStr: '',
    code: '',
    dashboard: {},
    students: [],
    jobs: [],
    checkpoints: [],
    checkpointsRaw: [],
    cpGroups: [],
    cpExpanded: {},
    submissions: [],
    swapLog: [],
    admins: [],
    studentGroups: [],
    visitorRecords: [],
    newStudentName: '',
    batchStudentText: '',
    batchResults: [],
    batchSummary: '',
    batchLoading: false,
    newJobTitle: '',
    newJobTitleEn: '',
    newJobContent: '',
    newJobContentEn: '',
    newJobOrder: '',
    newCpName: '',
    newCpNameEn: '',
    newCpDesc: '',
    newCpDescEn: '',
    newCpOrder: '',
    newCpJobId: '',
    newCpPhotos: [],
    editingJobId: '',
    editingCpId: '',
    cpJobPickerIndex: -1,
    translatingJob: false,
    translatingCheckpoint: false,
    newAdminOpenid: '',
    newAdminName: '',
    visitors: [],
    visitorPickerIndex: -1,
    selectedVisitorOpenid: '',
    manualInputVisible: false,
    visitorsLoaded: false,
    tabScrollLeft: 0,
    tabScrollWidth: 0,
    tabClientWidth: 0,
    showLeftArrow: false,
    showRightArrow: true,
    weekStartMultiRange: [[], [], []],
    weekStartMultiValue: [0, 0, 0],
    summaryWeek: '',
    summaryWeekMultiRange: [[], [], []],
    summaryWeekMultiValue: [0, 0, 0],
    chatWeek: '',
    chatWeekMultiRange: [[], [], []],
    chatWeekMultiValue: [0, 0, 0],
    summaryList: [],
    summarySubs: {},
    summaryText: '',
    expandedSummary: {},
    logs: [],
    displayLogs: [],
    logFilter: 0,
    logFilterOptions: [],
    chatMessages: [],
    chatInput: '',
    chatSending: false,
    chatScrollToId: '',
    msgScene: 0,
    msgLang: 'zh',
    msgStudentIndex: -1,
    msgText: '',
    msgSceneRange: [],
    msgStudentRange: [],
    msgDmRange: [],
    signName: '',
    feedbacks: [],
    fbReplyTexts: {},
    texts: {}
  },

  onLoad() {
    this.setTexts()
    this.setData({ signName: wx.getStorageSync('adminSignName') || '' })
    this.init()
  },

  onReady() {
    this.measureTabBar()
  },

  onShow() {
    this.setTexts()
    if (this.data.isAdmin) {
      this.loadUnreadCount()
    }
  },

  setTexts() {
    const tabs = [
      i18n.t('ADMIN_TAB_DASHBOARD'),
      i18n.t('ADMIN_TAB_STUDENTS'),
      i18n.t('ADMIN_TAB_JOBS'),
      i18n.t('ADMIN_TAB_CHECKPOINTS'),
      i18n.t('ADMIN_TAB_REVIEW'),
      i18n.t('ADMIN_TAB_ADMINS'),
      i18n.t('ADMIN_TAB_SUMMARY'),
      i18n.t('ADMIN_TAB_LOGS'),
      i18n.t('ADMIN_TAB_CHAT'),
      i18n.t('ADMIN_TAB_FEEDBACK')
    ]
    const texts = {
      title: i18n.t('ADMIN_TITLE'),
      noPermission: i18n.t('ADMIN_NO_PERMISSION'),
      messagesTitle: i18n.t('ADMIN_MESSAGES'),
      unreadMessages: i18n.t('ADMIN_UNREAD_MESSAGES'),
      weekCode: i18n.t('ADMIN_WEEK_CODE'),
      weekStart: i18n.t('ADMIN_WEEK_START'),
      generateCode: i18n.t('ADMIN_GENERATE_CODE'),
      resetCodeConfirm: i18n.t('ADMIN_RESET_CODE_CONFIRM'),
      resetCodeDone: i18n.t('ADMIN_RESET_CODE_DONE'),
      copyCode: i18n.t('ADMIN_COPY_CODE'),
      copyCodeDone: i18n.t('ADMIN_COPY_CODE_DONE'),
      copyStudentNo: i18n.t('ADMIN_COPY_STUDENT_NO'),
      copyStudentNoDone: i18n.t('ADMIN_COPY_STUDENT_NO_DONE'),
      studentWeekGroupSuffix: i18n.t('ADMIN_STUDENT_WEEK_GROUP_SUFFIX'),
      studentViewWeek: i18n.t('ADMIN_STUDENT_VIEW_WEEK'),
      progressNotGrabbed: i18n.t('ADMIN_PROGRESS_NOT_GRABBED'),
      progressNotStarted: i18n.t('ADMIN_PROGRESS_NOT_STARTED'),
      progressInProgress: i18n.t('ADMIN_PROGRESS_IN_PROGRESS'),
      progressCompleted: i18n.t('ADMIN_PROGRESS_COMPLETED'),
      progressNoCheckpoints: i18n.t('ADMIN_PROGRESS_NO_CHECKPOINTS'),
      visitorRecords: i18n.t('ADMIN_VISITOR_RECORDS'),
      empty: i18n.t('COMMON_EMPTY'),
      note: i18n.t('COMMON_REMARK'),
      init: i18n.t('ADMIN_INIT'),
      initTip: i18n.t('ADMIN_INIT_TIP'),
      initNeeded: i18n.t('ADMIN_INIT_NEEDED'),
      studentName: i18n.t('ADMIN_STUDENT_NAME'),
      studentWeek: i18n.t('ADMIN_STUDENT_WEEK'),
      addStudent: i18n.t('ADMIN_ADD_STUDENT'),
      batchTitle: i18n.t('ADMIN_BATCH_TITLE'),
      batchTip: i18n.t('ADMIN_BATCH_TIP'),
      batchPlaceholder: i18n.t('ADMIN_BATCH_PLACEHOLDER'),
      batchImport: i18n.t('ADMIN_BATCH_IMPORT'),
      batchResult: i18n.t('ADMIN_BATCH_RESULT'),
      batchSummaryTpl: i18n.t('ADMIN_BATCH_SUMMARY'),
      batchResultCol: i18n.t('ADMIN_BATCH_RESULT_COL'),
      batchOriginal: i18n.t('ADMIN_BATCH_ORIGINAL'),
      batchCopy: i18n.t('ADMIN_BATCH_COPY'),
      batchCopied: i18n.t('ADMIN_BATCH_COPIED'),
      msgTitle: i18n.t('ADMIN_MSG_TITLE'),
      msgSceneLabel: i18n.t('ADMIN_MSG_SCENE'),
      msgStudent: i18n.t('ADMIN_MSG_STUDENT'),
      msgPick: i18n.t('ADMIN_MSG_PICK'),
      msgLangLabel: i18n.t('ADMIN_MSG_LANG'),
      msgSign: i18n.t('ADMIN_MSG_SIGN'),
      msgCopy: i18n.t('ADMIN_MSG_COPY'),
      msgCopied: i18n.t('ADMIN_MSG_COPIED'),
      msgAllGrabbed: i18n.t('ADMIN_MSG_ALL_GRABBED'),
      msgAllDone: i18n.t('ADMIN_MSG_ALL_DONE'),
      msgNoInvite: i18n.t('ADMIN_MSG_NO_INVITE'),
      msgNoStudents: i18n.t('ADMIN_MSG_NO_STUDENTS'),
      msgLangZh: i18n.t('ADMIN_MSG_LANG_ZH'),
      msgLangBoth: i18n.t('ADMIN_MSG_LANG_BOTH'),
      fbEmpty: i18n.t('FB_EMPTY'),
      fbReplyPlaceholder: i18n.t('ADMIN_FB_REPLY_PLACEHOLDER'),
      fbReply: i18n.t('ADMIN_FB_REPLY'),
      fbResolve: i18n.t('ADMIN_FB_RESOLVE'),
      fbAdminReply: i18n.t('FB_ADMIN_REPLY'),
      pushQuotaLabel: i18n.t('ADMIN_PUSH_QUOTA'),
      pushQuotaTopup: i18n.t('ADMIN_PUSH_QUOTA_TOPUP'),
      pushQuotaTip: i18n.t('ADMIN_PUSH_QUOTA_TIP'),
      cleanupPolicy: i18n.t('ADMIN_CLEANUP_POLICY'),
      batchNoSuccess: i18n.t('ADMIN_BATCH_NO_SUCCESS'),
      batchAllSuccess: i18n.t('ADMIN_BATCH_ALL_SUCCESS'),
      batchPartialFail: i18n.t('ADMIN_BATCH_PARTIAL_FAIL'),
      batchInputRequired: i18n.t('ADMIN_BATCH_INPUT_REQUIRED'),
      batchFail: i18n.t('ADMIN_BATCH_FAIL'),
      generatedNo: i18n.t('ADMIN_GENERATED_NO'),
      bound: i18n.t('ADMIN_BOUND'),
      unbound: i18n.t('ADMIN_UNBOUND'),
      unbind: i18n.t('ADMIN_UNBIND'),
      unbindTip: i18n.t('ADMIN_UNBIND_TIP'),
      delete: i18n.t('ADMIN_DELETE'),
      jobTitle: i18n.t('ADMIN_JOB_TITLE'),
      jobTitleEn: i18n.t('ADMIN_JOB_TITLE_EN'),
      jobContent: i18n.t('ADMIN_JOB_CONTENT'),
      jobContentEn: i18n.t('ADMIN_JOB_CONTENT_EN'),
      jobOrder: i18n.t('ADMIN_JOB_ORDER'),
      addJob: i18n.t('ADMIN_ADD_JOB'),
      editJob: i18n.t('ADMIN_EDIT_JOB'),
      cancelEditJob: i18n.t('ADMIN_CANCEL_EDIT_JOB'),
      enabled: i18n.t('ADMIN_ENABLED'),
      disabled: i18n.t('ADMIN_DISABLED'),
      toggle: i18n.t('ADMIN_TOGGLE'),
      cpName: i18n.t('ADMIN_CP_NAME'),
      cpNameEn: i18n.t('ADMIN_CP_NAME_EN'),
      cpDesc: i18n.t('ADMIN_CP_DESC'),
      cpDescEn: i18n.t('ADMIN_CP_DESC_EN'),
      cpOrder: i18n.t('ADMIN_CP_ORDER'),
      cpJob: i18n.t('ADMIN_CP_JOB'),
      cpModel: i18n.t('ADMIN_CP_MODEL'),
      uploadModel: i18n.t('ADMIN_UPLOAD_MODEL'),
      cpModelRequired: i18n.t('ADMIN_CP_MODEL_REQUIRED'),
      rejectReasonTitle: i18n.t('ADMIN_REJECT_REASON_TITLE'),
      rejectReasonRequired: i18n.t('ADMIN_REJECT_REASON_REQUIRED'),
      clearMessages: i18n.t('ADMIN_CLEAR_MESSAGES'),
      clearMessagesConfirm: i18n.t('ADMIN_CLEAR_MESSAGES_CONFIRM'),
      clearScopeStudent: i18n.t('ADMIN_CLEAR_SCOPE_STUDENT'),
      clearScopeAdmin: i18n.t('ADMIN_CLEAR_SCOPE_ADMIN'),
      clearScopeAll: i18n.t('ADMIN_CLEAR_SCOPE_ALL'),
      clearConfirmStudent: i18n.t('ADMIN_CLEAR_CONFIRM_STUDENT'),
      clearConfirmAdmin: i18n.t('ADMIN_CLEAR_CONFIRM_ADMIN'),
      addCp: i18n.t('ADMIN_ADD_CP'),
      editCp: i18n.t('ADMIN_EDIT_CP'),
      cancelEditCp: i18n.t('ADMIN_CANCEL_EDIT_CP'),
      cpJobRequired: i18n.t('ADMIN_CP_JOB_REQUIRED'),
      cpUnassigned: i18n.t('ADMIN_CP_UNASSIGNED'),
      aiTranslate: i18n.t('ADMIN_AI_TRANSLATE'),
      translating: i18n.t('ADMIN_TRANSLATING'),
      edit: i18n.t('ADMIN_EDIT'),
      submissionsEmpty: i18n.t('ADMIN_SUBMISSIONS_EMPTY'),
      approve: i18n.t('ADMIN_APPROVE'),
      reject: i18n.t('ADMIN_REJECT'),
      submittedPhotos: i18n.t('ADMIN_SUBMITTED_PHOTOS'),
      swapLog: i18n.t('ADMIN_SWAP_LOG'),
      adminOpenid: i18n.t('ADMIN_ADMIN_OPENID'),
      adminName: i18n.t('ADMIN_ADMIN_NAME'),
      addAdmin: i18n.t('ADMIN_ADD_ADMIN'),
      inviteCardTitle: i18n.t('ADMIN_INVITE_CARD'),
      inviteCreate: i18n.t('ADMIN_INVITE_CREATE'),
      inviteRefresh: i18n.t('ADMIN_INVITE_REFRESH'),
      inviteRuleTip: i18n.t('ADMIN_INVITE_RULE_TIP'),
      inviteExpired: i18n.t('ADMIN_INVITE_EXPIRED'),
      invitePending: i18n.t('ADMIN_INVITE_PENDING'),
      inviteCopy: i18n.t('ADMIN_INVITE_COPY'),
      inviteCopied: i18n.t('ADMIN_INVITE_COPIED'),
      rename: i18n.t('ADMIN_RENAME'),
      renameTitle: i18n.t('ADMIN_RENAME_TITLE'),
      renameStudentTitle: i18n.t('ADMIN_RENAME_STUDENT_TITLE'),
      visitorSelect: i18n.t('ADMIN_VISITOR_SELECT'),
      visitorPickerPlaceholder: i18n.t('ADMIN_VISITOR_PICKER_PLACEHOLDER'),
      visitorEmpty: i18n.t('ADMIN_VISITOR_EMPTY'),
      visitorEmptyTip: i18n.t('ADMIN_VISITOR_EMPTY_TIP'),
      visitorLoadFail: i18n.t('ADMIN_VISITOR_LOAD_FAIL'),
      manualInput: i18n.t('ADMIN_MANUAL_INPUT'),
      manualInputOpenid: i18n.t('ADMIN_MANUAL_INPUT_OPENID'),
      confirm: i18n.t('COMMON_CONFIRM'),
      cancel: i18n.t('COMMON_CANCEL'),
      reason: i18n.t('GRAB_REASON'),
      rejectReason: i18n.t('DUTY_REJECT_REASON'),
      totalStudents: i18n.t('ADMIN_DASHBOARD_TOTAL_STUDENTS'),
      assigned: i18n.t('ADMIN_DASHBOARD_ASSIGNED'),
      unassignedStudents: i18n.t('ADMIN_DASHBOARD_UNASSIGNED_STUDENTS'),
      unclaimedJobs: i18n.t('ADMIN_DASHBOARD_UNCLAIMED_JOBS'),
      pendingSubmissions: i18n.t('ADMIN_DASHBOARD_PENDING_SUBMISSIONS'),
      approvedSubmissions: i18n.t('ADMIN_DASHBOARD_APPROVED_SUBMISSIONS'),
      pendingSwaps: i18n.t('ADMIN_DASHBOARD_PENDING_SWAPS'),
      summaryWeek: i18n.t('ADMIN_SUMMARY_WEEK'),
      summaryTitleCard: i18n.t('ADMIN_SUMMARY_TITLE_CARD'),
      summaryEmpty: i18n.t('ADMIN_SUMMARY_EMPTY'),
      summaryNoSubmissions: i18n.t('ADMIN_SUMMARY_NO_SUBMISSIONS'),
      summaryCopy: i18n.t('ADMIN_SUMMARY_COPY'),
      logsEmpty: i18n.t('ADMIN_LOGS_EMPTY'),
      chatEmpty: i18n.t('CHAT_EMPTY'),
      chatPlaceholder: i18n.t('CHAT_INPUT_PLACEHOLDER'),
      chatSend: i18n.t('CHAT_SEND'),
      chatAdminLabel: i18n.t('CHAT_ADMIN_LABEL'),
      chatMeLabel: i18n.t('CHAT_ME')
    }
    this.setData({ tabs, texts })
    this.setData({
      // 场景顺序按 SOP 流程排列：加好友 → 私发双码 → 群公告 → 催抢选 → 催打卡 → 催补做 → 周总结附言 → 邀请码（随时）
      msgSceneRange: [
        i18n.t('ADMIN_MSG_SCENE_7'),
        i18n.t('ADMIN_MSG_SCENE_0'),
        i18n.t('ADMIN_MSG_SCENE_1'),
        i18n.t('ADMIN_MSG_SCENE_2'),
        i18n.t('ADMIN_MSG_SCENE_3'),
        i18n.t('ADMIN_MSG_SCENE_4'),
        i18n.t('ADMIN_MSG_SCENE_6'),
        i18n.t('ADMIN_MSG_SCENE_5')
      ]
    })
    this.setData({
      logFilterOptions: [
        i18n.t('ADMIN_LOGS_FILTER_ALL'),
        i18n.t('ADMIN_LOGS_CAT_AUTH'),
        i18n.t('ADMIN_LOGS_CAT_GRAB'),
        i18n.t('ADMIN_LOGS_CAT_SWAP'),
        i18n.t('ADMIN_LOGS_CAT_SUBMIT'),
        i18n.t('ADMIN_LOGS_CAT_REVIEW'),
        i18n.t('ADMIN_LOGS_CAT_ADMIN')
      ]
    })
    if (this.data.logs && this.data.logs.length) this.remapLogs()
    wx.setNavigationBarTitle({ title: texts.title })
  },

  async init() {
    let isAdmin = false
    try {
      const res = await wx.cloud.callFunction({ name: 'admin', data: { action: 'checkAdminStatus' } })
      isAdmin = !!res.result.data.isAdmin
    } catch (err) {
      console.error(err)
      isAdmin = false
    }
    if (!isAdmin) {
      this.setData({ isAdmin: false, loading: false })
      return
    }

    let ws = null
    let code = ''
    try {
      const codeRes = await wx.cloud.callFunction({ name: 'admin', data: { action: 'generateWeekCode' } })
      if (codeRes.result.code === 0 && codeRes.result.data) {
        ws = codeRes.result.data.weekStart
        code = codeRes.result.data.code
      }
    } catch (err) {
      console.error(err)
    }

    const years = [2026, 2027]
    const monthLabels = Array.from({ length: 12 }, (_, i) => i18n.t(`MONTH_${i + 1}`))
    const defaultDate = ws ? formatTime(ws).split(' ')[0] : formatDate(getMonday(new Date()))
    const [defaultYear, defaultMonthStr] = defaultDate.split('-').map(Number)
    const yearIndex = Math.max(0, years.indexOf(defaultYear))
    const monthIndex = defaultMonthStr - 1
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const dayIndex = Math.max(0, mondays.indexOf(defaultDate))
    const weekStartMultiRange = [years.map(String), monthLabels, mondays]
    const weekStartMultiValue = [yearIndex, monthIndex, dayIndex]
    this.setData({
      isAdmin: true,
      loading: false,
      weekStart: ws || '',
      weekStartStr: ws ? formatTime(ws) : '',
      code,
      studentViewWeek: defaultDate,
      studentViewWeekMultiRange: weekStartMultiRange,
      studentViewWeekMultiValue: weekStartMultiValue,
      summaryWeek: defaultDate,
      summaryWeekMultiRange: weekStartMultiRange,
      summaryWeekMultiValue: weekStartMultiValue,
      chatWeek: defaultDate,
      chatWeekMultiRange: weekStartMultiRange,
      chatWeekMultiValue: weekStartMultiValue
    }, () => {
      this.measureTabBar()
    })
    this.loadAll()
  },

  loadAll() {
    this.safeLoad(() => this.loadDashboard())
    this.safeLoad(() => this.loadDutyStudents())
    this.safeLoad(() => this.loadJobs())
    this.safeLoad(() => this.loadCheckpoints())
    this.safeLoad(() => this.loadSubmissions())
    this.safeLoad(() => this.loadSwapLog())
    this.safeLoad(() => this.loadAdmins())
    this.safeLoad(() => this.loadVisitors())
    this.safeLoad(() => this.loadVisitorRecords())
    this.safeLoad(() => this.loadUnreadCount())
  },

  async safeLoad(fn) {
    try { await fn() } catch (err) { console.error(err) }
  },

  async loadDashboard() {
    const res = await this.callAdmin('dashboard')
    if (res.code === 0 && res.data) {
      let cleanupText = ''
      const lc = res.data.lastCleanup
      if (lc && lc.createdAt) {
        const d = new Date(lc.createdAt)
        const pad = n => String(n).padStart(2, '0')
        const time = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        const p = lc.params || {}
        cleanupText = i18n.t('ADMIN_CLEANUP_LAST', { time, subs: p.submissions || 0, subFiles: p.submissionFiles || 0, chat: p.chatImages || 0 })
      } else {
        cleanupText = i18n.t('ADMIN_CLEANUP_NEVER')
      }
      this.setData({ dashboard: res.data, cleanupText })
    }
  },

  switchTab(e) {
    const index = parseInt(e.currentTarget.dataset.index)
    this.setData({ currentTab: index })
    subscribe.askSilent() // 切任意 tab 静默补一次推送额度（节流：每人每天最多弹 1 次）
    if (index === 6) this.loadSummary()
    if (index === 7) this.loadOpLogs()
    if (index === 9) this.loadFeedbacks()
    if (index === 8) {
      this.loadAdminChat()
      this.startChatPoll()
    } else {
      this.stopChatPoll()
    }
  },

  // 请求订阅消息授权（需在点击手势内同步调用；勾过“总是保持”后静默 +1 额度）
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

  async topupQuota() {
    await this.askSubscribe()
    const res = await this.callAdmin('recordSubscribe')
    if (res.code === 0) {
      this.setData({ 'dashboard.pushQuota': res.data.pushQuota })
      wx.showToast({ title: `+1`, icon: 'none' })
    }
  },

  goMessages() {
    wx.navigateTo({ url: '/pages/admin-messages/admin-messages' })
  },

  async loadFeedbacks() {
    const res = await this.callAdmin('listFeedbacks')
    if (res.code !== 0) return
    const catKey = { miniprogram: 'FB_CAT_MINIPROGRAM', arrangement: 'FB_CAT_ARRANGEMENT', checkpoint: 'FB_CAT_CHECKPOINT', other: 'FB_CAT_OTHER' }
    const statusKey = { pending: 'FB_STATUS_PENDING', replied: 'FB_STATUS_REPLIED', resolved: 'FB_STATUS_RESOLVED' }
    const feedbacks = (res.data || []).map(f => ({
      ...f,
      photos: f.photos || [],
      categoryText: i18n.t(catKey[f.category] || 'FB_CAT_OTHER'),
      statusText: i18n.t(statusKey[f.status] || 'FB_STATUS_PENDING'),
      timeStr: formatTime(f.createdAt)
    }))
    feedbacks.sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1))
    this.setData({ feedbacks })
  },

  onFbReplyInput(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ fbReplyTexts: { ...this.data.fbReplyTexts, [id]: e.detail.value } })
  },

  async replyFeedback(e) {
    const id = e.currentTarget.dataset.id
    const reply = (this.data.fbReplyTexts[id] || '').trim()
    if (!reply) {
      wx.showToast({ title: this.data.texts.fbReplyPlaceholder, icon: 'none' })
      return
    }
    const res = await this.callAdmin('replyFeedback', { feedbackId: id, reply })
    wx.showToast({ title: res.msg, icon: 'none' })
    if (res.code === 0) {
      this.setData({ fbReplyTexts: { ...this.data.fbReplyTexts, [id]: '' } })
      this.loadFeedbacks()
    }
  },

  async resolveFeedback(e) {
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('resolveFeedback', { feedbackId: id })
    wx.showToast({ title: res.msg, icon: 'none' })
    if (res.code === 0) this.loadFeedbacks()
  },

  async loadUnreadCount() {
    try {
      const res = await wx.cloud.callFunction({ name: 'notify', data: { action: 'listMessages', toRole: 'admin' } })
      const messages = (res.result && res.result.data) || []
      const unreadCount = messages.filter(m => !m.read).length
      this.setData({ unreadCount })
    } catch (err) {
      console.error(err)
    }
  },

  async callAdmin(action, data = {}) {
    const payload = { action, weekStart: this.data.weekStart }
    if (data) {
      for (const k in data) {
        if (k !== 'action') payload[k] = data[k]
      }
    }
    const res = await wx.cloud.callFunction({ name: 'admin', data: payload })
    return res.result
  },

  resetCode() {
    modal.confirm({
      title: this.data.texts.generateCode,
      content: this.data.texts.resetCodeConfirm,
      confirmColor: '#d32f2f',
      success: async (r) => {
        if (!r.confirm) return
        const res = await this.callAdmin('resetWeekCode')
        if (res.code === 0) {
          this.setData({ code: res.data.code })
          this.loadUnreadCount()
          wx.showToast({ title: this.data.texts.resetCodeDone, icon: 'success' })
        } else {
          wx.showToast({ title: res.msg, icon: 'none' })
        }
      }
    })
  },

  copyCode() {
    subscribe.askSilent()
    if (!this.data.code) {
      wx.showToast({ title: this.data.texts.empty, icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: this.data.code,
      success: () => {
        wx.showToast({ title: this.data.texts.copyCodeDone, icon: 'success' })
      }
    })
  },

  async initSystem() {
    const res = await this.callAdmin('init')
    wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) {
      await this.init()
    }
  },

  onStudentInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onStudentViewWeekColumnChange(e) {
    const { column, value } = e.detail
    const years = [2026, 2027]
    const monthLabels = Array.from({ length: 12 }, (_, i) => i18n.t(`MONTH_${i + 1}`))
    const val = [...this.data.studentViewWeekMultiValue]
    val[column] = value
    const [yearIndex, monthIndex] = val
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const oldDate = this.data.studentViewWeekMultiRange[2][val[2]]
    let dayIndex = mondays.indexOf(oldDate)
    if (dayIndex < 0) dayIndex = Math.min(val[2], mondays.length - 1)
    if (dayIndex < 0) dayIndex = 0
    val[2] = dayIndex
    this.setData({
      studentViewWeekMultiRange: [years.map(String), monthLabels, mondays],
      studentViewWeekMultiValue: val
    })
  },

  onStudentViewWeekChange(e) {
    const [yearIndex, monthIndex, dayIndex] = e.detail.value
    const years = [2026, 2027]
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const studentViewWeek = mondays[dayIndex] || ''
    this.setData({
      studentViewWeekMultiValue: [yearIndex, monthIndex, dayIndex],
      studentViewWeek
    }, () => {
      this.loadDutyStudents()
    })
  },

  onSummaryWeekColumnChange(e) {
    const column = e.detail.column
    const value = e.detail.value
    const years = [2026, 2027]
    const monthLabels = Array.from({ length: 12 }, (_, i) => i18n.t(`MONTH_${i + 1}`))
    const val = [...this.data.summaryWeekMultiValue]
    val[column] = value
    const [yearIndex, monthIndex] = val
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const oldDate = this.data.summaryWeekMultiRange[2][val[2]]
    let dayIndex = mondays.indexOf(oldDate)
    if (dayIndex < 0) dayIndex = Math.min(val[2], mondays.length - 1)
    if (dayIndex < 0) dayIndex = 0
    val[2] = dayIndex
    this.setData({
      summaryWeekMultiRange: [years.map(String), monthLabels, mondays],
      summaryWeekMultiValue: val
    })
  },

  onSummaryWeekChange(e) {
    const [yearIndex, monthIndex, dayIndex] = e.detail.value
    const years = [2026, 2027]
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const summaryWeek = mondays[dayIndex] || ''
    this.setData({
      summaryWeekMultiValue: [yearIndex, monthIndex, dayIndex],
      summaryWeek
    }, () => {
      this.loadSummary()
    })
  },

  onChatWeekColumnChange(e) {
    const column = e.detail.column
    const value = e.detail.value
    const years = [2026, 2027]
    const monthLabels = Array.from({ length: 12 }, (_, i) => i18n.t(`MONTH_${i + 1}`))
    const val = [...this.data.chatWeekMultiValue]
    val[column] = value
    const [yearIndex, monthIndex] = val
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const oldDate = this.data.chatWeekMultiRange[2][val[2]]
    let dayIndex = mondays.indexOf(oldDate)
    if (dayIndex < 0) dayIndex = Math.min(val[2], mondays.length - 1)
    if (dayIndex < 0) dayIndex = 0
    val[2] = dayIndex
    this.setData({
      chatWeekMultiRange: [years.map(String), monthLabels, mondays],
      chatWeekMultiValue: val
    })
  },

  onChatWeekChange(e) {
    const [yearIndex, monthIndex, dayIndex] = e.detail.value
    const years = [2026, 2027]
    const mondays = getMondaysOfMonth(years[yearIndex], monthIndex + 1)
    const chatWeek = mondays[dayIndex] || ''
    this.setData({
      chatWeekMultiValue: [yearIndex, monthIndex, dayIndex],
      chatWeek
    }, () => {
      this.loadAdminChat()
    })
  },

  async loadSummary() {
    const week = this.data.summaryWeek
    if (!week) return
    const [progRes, subsRes] = await Promise.all([
      this.callAdmin('studentProgress', { dutyWeekStart: week }),
      this.callAdmin('listSubmissions', { weekStart: week })
    ])
    const isEn = i18n.getLang() === 'en'
    const statusKey = {
      notGrabbed: 'ADMIN_PROGRESS_NOT_GRABBED',
      notStarted: 'ADMIN_PROGRESS_NOT_STARTED',
      inProgress: 'ADMIN_PROGRESS_IN_PROGRESS',
      completed: 'ADMIN_PROGRESS_COMPLETED',
      noCheckpoints: 'ADMIN_PROGRESS_NO_CHECKPOINTS'
    }
    const list = (progRes.code === 0 ? progRes.data : []).map(p => {
      const statusText = i18n.t(statusKey[p.status] || 'ADMIN_PROGRESS_NOT_STARTED')
      return {
        ...p,
        jobDisplay: p.jobTitle ? ((isEn && p.jobTitleEn) ? p.jobTitleEn : p.jobTitle) : '',
        statusText,
        statusDetail: p.total ? `${statusText}（${p.approved || 0}/${p.total}）` : statusText
      }
    })
    const subs = {}
    if (subsRes.code === 0) {
      const subStatusKey = { pending: 'DUTY_STATUS_PENDING', approved: 'DUTY_STATUS_APPROVED', rejected: 'DUTY_STATUS_REJECTED', withdrawn: 'DUTY_STATUS_WITHDRAWN' }
      for (const s of subsRes.data) {
        if (!subs[s.studentNo]) subs[s.studentNo] = []
        subs[s.studentNo].push({ ...s, statusText: i18n.t(subStatusKey[s.status] || s.status) })
      }
    }
    const lines = [i18n.t('ADMIN_SUMMARY_TITLE', { week })]
    const incomplete = []
    list.forEach((p, i) => {
      const jobPart = p.jobDisplay ? `${p.jobDisplay}：` : ''
      const progPart = p.total ? `（${p.approved || 0}/${p.total}）` : ''
      lines.push(`${i + 1}. ${p.name} — ${jobPart}${p.statusText}${progPart}`)
      if (p.status !== 'completed') incomplete.push(p.name)
    })
    lines.push(incomplete.length ? i18n.t('ADMIN_SUMMARY_INCOMPLETE', { names: incomplete.join('、') }) : i18n.t('ADMIN_SUMMARY_ALL_DONE'))
    this.setData({ summaryList: list, summarySubs: subs, summaryText: lines.join('\n') })
  },

  toggleSummary(e) {
    const no = e.currentTarget.dataset.no
    this.setData({ [`expandedSummary.${no}`]: !this.data.expandedSummary[no] })
  },

  copySummary() {
    subscribe.askSilent()
    if (!this.data.summaryText) return
    wx.setClipboardData({
      data: this.data.summaryText,
      success: () => wx.showToast({ title: i18n.t('ADMIN_SUMMARY_COPIED'), icon: 'success' })
    })
  },

  logCategory(action) {
    const a = String(action || '')
    if (a.startsWith('auth.')) return 'auth'
    if (a.startsWith('grab.')) return 'grab'
    if (a.startsWith('swap.')) return 'swap'
    if (a.startsWith('submit.')) return 'submit'
    if (a.startsWith('admin.review')) return 'review'
    return 'admin'
  },

  renderOpLog(log) {
    const key = 'LOG_' + String(log.action || '').toUpperCase().replace(/\./g, '_')
    const text = i18n.t(key, { actor: log.actorName || log.actorNo || '-', ...(log.params || {}) })
    return text === key ? `${log.action}` : text
  },

  async loadOpLogs() {
    const res = await this.callAdmin('opLogs')
    if (res.code === 0) {
      const logs = res.data.map(l => ({
        ...l,
        category: this.logCategory(l.action),
        timeStr: formatTime(l.createdAt)
      }))
      this.setData({ logs }, () => this.remapLogs())
    }
  },

  remapLogs() {
    const cats = ['all', 'auth', 'grab', 'swap', 'submit', 'review', 'admin']
    const cat = cats[this.data.logFilter] || 'all'
    const displayLogs = this.data.logs
      .filter(l => cat === 'all' || l.category === cat)
      .map(l => ({ ...l, text: this.renderOpLog(l) }))
    this.setData({ displayLogs })
  },

  onLogFilterChange(e) {
    this.setData({ logFilter: parseInt(e.detail.value) }, () => this.remapLogs())
  },

  startChatPoll() {
    this.stopChatPoll()
    this.chatPollTimer = setInterval(() => this.loadAdminChat(false), 4000)
  },

  stopChatPoll() {
    if (this.chatPollTimer) {
      clearInterval(this.chatPollTimer)
      this.chatPollTimer = null
    }
  },

  async loadAdminChat(scroll) {
    const weekStart = this.data.chatWeek
    if (!weekStart) return
    try {
      const res = await wx.cloud.callFunction({ name: 'chat', data: { action: 'list', weekStart, asRole: 'admin' } })
      if (res.result.code !== 0) return
      const messages = res.result.data.messages.map(m => ({ ...m, timeStr: formatTime(m.createdAt) }))
      const lastOld = this.data.chatMessages.length ? this.data.chatMessages[this.data.chatMessages.length - 1]._id : ''
      const lastNew = messages.length ? messages[messages.length - 1]._id : ''
      this.setData({ chatMessages: messages, chatMyOpenid: res.result.data.myOpenid || '' })
      if (scroll !== false && lastNew !== lastOld) {
        setTimeout(() => this.setData({ chatScrollToId: 'admin-chat-bottom' }), 100)
      }
    } catch (e) {}
  },

  onAdminChatInput(e) {
    this.setData({ chatInput: e.detail.value })
  },

  async sendAdminChat() {
    subscribe.askSilent()
    const content = this.data.chatInput.trim()
    if (!content || this.data.chatSending) return
    this.setData({ chatSending: true })
    try {
      const res = await wx.cloud.callFunction({ name: 'chat', data: { action: 'send', weekStart: this.data.chatWeek, type: 'text', content, asRole: 'admin' } })
      if (res.result.code === 0) {
        this.setData({ chatInput: '' })
        await this.loadAdminChat()
      } else {
        wx.showToast({ title: res.result.msg, icon: 'none' })
      }
    } catch (e) {
      wx.showToast({ title: i18n.t('CHAT_SEND_FAIL'), icon: 'none' })
    }
    this.setData({ chatSending: false })
  },

  async sendAdminChatImage() {
    let res
    try {
      res = await wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'] })
    } catch (e) {
      return
    }
    if (!res.tempFiles.length) return
    wx.showLoading({ title: i18n.t('COMMON_UPLOADING') })
    try {
      const f = res.tempFiles[0]
      const ext = (f.tempFilePath.match(/\.(\w+)$/) || [, 'jpg'])[1]
      const cloudPath = `chat/${Date.now()}_${Math.random().toString(36).slice(-6)}.${ext}`
      const up = await wx.cloud.uploadFile({ cloudPath, filePath: f.tempFilePath })
      const sendRes = await wx.cloud.callFunction({ name: 'chat', data: { action: 'send', weekStart: this.data.chatWeek, type: 'image', fileIDs: [up.fileID], asRole: 'admin' } })
      wx.hideLoading()
      if (sendRes.result.code === 0) await this.loadAdminChat()
    } catch (e) {
      wx.hideLoading()
    }
  },

  async addStudent() {
    const { newStudentName, studentViewWeek } = this.data
    if (!newStudentName.trim() || !studentViewWeek.trim()) {
      wx.showToast({ title: i18n.t('COMMON_FILL_REQUIRED'), icon: 'none' })
      return
    }
    const res = await this.callAdmin('addDutyStudent', { name: newStudentName.trim(), dutyWeekStart: studentViewWeek.trim() })
    wx.showToast({ title: res.msg || i18n.t('ADMIN_ADDED'), icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) {
      this.setData({ newStudentName: '' })
      this.loadDutyStudents()
    }
  },

  onBatchInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  async batchAddStudents() {
    const text = this.data.batchStudentText.trim()
    if (!text) {
      wx.showToast({ title: this.data.texts.batchInputRequired, icon: 'none' })
      return
    }
    this.setData({ batchLoading: true })
    try {
      const res = await this.callAdmin('batchAddStudents', { text })
      const results = (res.data && res.data.results) || []
      const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
      const dateRegex = /\d{4}-\d{2}-\d{2}/
      const duplicateReasons = ['同名同周已存在', 'Already exists for this week.']
      const enriched = results.map(r => {
        const original = lines[r.line - 1] || ''
        const m = original.match(dateRegex)
        return { ...r, original, date: m ? m[0] : '' }
      })
      const total = enriched.length
      const success = enriched.filter(r => r.ok).length
      const duplicate = enriched.filter(r => !r.ok && duplicateReasons.includes(r.reason)).length
      const fail = enriched.filter(r => !r.ok && !duplicateReasons.includes(r.reason)).length
      const batchSummary = i18n.t('ADMIN_BATCH_SUMMARY', { total, success, fail, duplicate })
      this.setData({ batchResults: enriched, batchSummary, batchLoading: false })
      if (res.code === 0 && success > 0) {
        this.loadDutyStudents()
        if (results.every(r => r.ok)) {
          wx.showToast({ title: this.data.texts.batchAllSuccess, icon: 'success' })
          this.setData({ batchStudentText: '' })
        } else {
          wx.showToast({ title: this.data.texts.batchPartialFail, icon: 'none' })
        }
      } else {
        wx.showToast({ title: this.data.texts.batchPartialFail, icon: 'none' })
      }
    } catch (err) {
      this.setData({ batchLoading: false })
      console.error(err)
      wx.showToast({ title: this.data.texts.batchFail, icon: 'none' })
    }
  },

  copyBatchResults() {
    const lines = this.data.batchResults
      .filter(r => r.ok)
      .map(r => `${r.name} ${r.studentNo}`)
      .join('\n')
    if (!lines) {
      wx.showToast({ title: this.data.texts.batchNoSuccess, icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: lines,
      success: () => {
        wx.showToast({ title: this.data.texts.batchCopied, icon: 'success' })
      }
    })
  },

  async loadDutyStudents() {
    const [listRes, progressRes] = await Promise.all([
      this.callAdmin('listDutyStudents', { dutyWeekStart: this.data.studentViewWeek }),
      this.callAdmin('studentProgress', { dutyWeekStart: this.data.studentViewWeek })
    ])
    if (listRes.code === 0) {
      const progressMap = {}
      if (progressRes.code === 0) {
        for (const p of progressRes.data) progressMap[p.studentNo] = p
      }
      const isEn = i18n.getLang() === 'en'
      const students = listRes.data.map(s => {
        const p = progressMap[s.studentNo] || { status: 'notStarted', approved: 0, total: 0 }
        return {
          ...s,
          weekStr: s.dutyWeekStart ? formatTime(s.dutyWeekStart) : '--',
          progress: { ...p, jobTitle: (isEn && p.jobTitleEn) ? p.jobTitleEn : p.jobTitle }
        }
      })
      this.setData({
        students,
        msgStudentRange: students.length ? [i18n.t('ADMIN_MSG_ALL_STUDENTS'), ...students.map(s => s.name)] : [],
        msgDmRange: students.length ? [i18n.t('ADMIN_MSG_GROUP_POST'), i18n.t('ADMIN_MSG_DM_BATCH'), ...students.map(s => s.name)] : []
      })
      this.buildMsg()
    }
  },

  onMsgSceneChange(e) {
    const scene = parseInt(e.detail.value)
    // 涉及学生的场景（1 私发双码、3-5 催促）默认选中第一个选项（批量/群发）
    const patch = { msgScene: scene }
    if ((scene === 1 || (scene >= 3 && scene <= 5)) && this.data.msgStudentIndex < 0) patch.msgStudentIndex = 0
    this.setData(patch, () => this.buildMsg())
  },

  onMsgStudentChange(e) {
    this.setData({ msgStudentIndex: parseInt(e.detail.value) }, () => this.buildMsg())
  },

  onMsgLangChange(e) {
    this.setData({ msgLang: e.currentTarget.dataset.lang }, () => this.buildMsg())
  },

  onSignInput(e) {
    const signName = e.detail.value
    this.setData({ signName })
    wx.setStorageSync('adminSignName', signName)
    this.buildMsg()
  },

  onMsgInput(e) {
    this.setData({ msgText: e.detail.value })
  },

  copyMsg() {
    subscribe.askSilent()
    if (!this.data.msgText) return
    wx.setClipboardData({
      data: this.data.msgText,
      success: () => {
        wx.showToast({ title: this.data.texts.msgCopied, icon: 'success' })
      }
    })
  },

  buildMsg() {
    const { msgLang, msgScene, msgStudentIndex, students } = this.data
    // 场景 0「好友申请语」中英各自独立成文，双语模式下直接上下排列（不加分隔标题）
    const pick = (fn) => msgLang === 'en' ? fn('en') : msgLang === 'both' ? (msgScene === 0 ? fn('zh') + '\n\n' + fn('en') : fn('zh') + '\n\n——————— English ———————\n\n' + fn('en')) : fn('zh')
    if (msgScene === 1) {
      if (!students.length) { this.setData({ msgText: this.data.texts.msgNoStudents }); return }
      if (msgStudentIndex < 0) { this.setData({ msgText: '' }); return }
      let text
      if (msgStudentIndex === 0) {
        // 批量模式：为全部学生各生成一段，用姓名分隔线连接
        text = students.map(s => `——— ${s.name} ———\n\n${pick(lang => this.renderScene0(lang, s))}`).join('\n\n')
      } else {
        text = pick(lang => this.renderScene0(lang, students[msgStudentIndex - 1]))
      }
      this.setData({ msgText: text })
      return
    }
    if (msgScene >= 3 && msgScene <= 5) {
      // 催促场景（3 催抢选 / 4 催打卡 / 5 催补做）：选择器 0=群发（自动列名单），1=逐个私发（批量），≥2=单人
      if (msgStudentIndex < 0) { this.setData({ msgText: '' }); return }
      if (msgStudentIndex === 0) { this.setData({ msgText: pick(lang => this.renderMsg(lang)) }); return }
      // 私发对象：催抢选→未抢选者；催打卡/催补做→未完成者
      const targets = students.filter(s => msgScene === 3 ? s.progress.status === 'notGrabbed' : s.progress.status !== 'completed')
      if (msgStudentIndex === 1) {
        if (!targets.length) { this.setData({ msgText: msgScene === 3 ? this.data.texts.msgAllGrabbed : this.data.texts.msgAllDone }); return }
        const text = targets.map(s => `——— ${s.name} ———\n\n${pick(lang => this.renderDm(msgScene, lang, s))}`).join('\n\n')
        this.setData({ msgText: text })
        return
      }
      const stu = students[msgStudentIndex - 2]
      if (!stu) { this.setData({ msgText: '' }); return }
      this.setData({ msgText: pick(lang => this.renderDm(msgScene, lang, stu)) })
      return
    }
    this.setData({ msgText: pick(lang => this.renderMsg(lang)) })
  },

  // 催促场景（3/4/5）的指名私发模板：一对一口吻，内容复用群发版指引
  renderDm(scene, lang, stu) {
    const en = lang === 'en'
    const sign = this.data.signName || '综合治理部'
    if (scene === 3) {
      return en
        ? `Hi ${stu.name}, a quick reminder: this week's job grabbing closes at 24:00 tonight and you haven't picked yet. One minute: open WeChat → mini program "H4值日助手 Duty Assistant" → [Grab] at the bottom → pick a job and tap the green button → check [Status] for "My Job". Past the deadline the system assigns one for you—no more choosing. — ${sign}`
        : `${stu.name}同学，提醒你一下：本周值日抢选今晚 24:00 截止，你还没选。1 分钟搞定：打开微信→小程序「H4值日助手」→底部【抢选】→挑一项点绿色按钮→回【状态】页看到“我的工作”即成功。超时系统会自动分配，就没得挑了。——${sign}`
    }
    if (scene === 4) {
      return en
        ? `Hi ${stu.name}, today is duty day and your check-in isn't in yet. How to: (1) finish each checkpoint under your job (requirements and model photos are in the [Duty] tab); (2) submit 1-9 photos per checkpoint; (3) "Pending review" means done. Deadline: 24:00 tonight—don't leave it late. — ${sign}`
        : `${stu.name}同学，今天是值日日，你的打卡还没提交。怎么做：① 完成你工作下的每个检查点（要求和模范照片在小程序“值日”页）② 逐项拍照上传（1-9 张）③ 显示“待审批”即完成。今晚 24:00 截止，别拖。——${sign}`
    }
    return en
      ? `Hi ${stu.name}, this week's duty is still incomplete on your side. The makeup channel is still open: finish your checkpoints as soon as possible and submit photos the usual way ([Duty] tab → submit photos); admins review as usual. Please finish within this week—otherwise it will be reported to the counselor per the rules. — ${sign}`
      : `${stu.name}同学，本周值日你还没有完成。补做通道还开着：尽快做完你工作下的检查点，逐项拍照提交（值日页→拍照提交），管理员照常审批。请务必在本周内完成，逾期将按值日规定上报辅导员。——${sign}`
  },

  // 场景 0「私发双码」单人模板（批量模式逐人复用）
  renderScene0(lang, stu) {
    const en = lang === 'en'
    const { code, signName } = this.data
    const sign = signName || '综合治理部'
    const mon = new Date((this.data.studentViewWeek || '').replace(/-/g, '/') + ' 00:00:00')
    if (isNaN(mon.getTime())) return ''
    const day = 86400000
    const tue = new Date(mon.getTime() + day)
    const wed = new Date(mon.getTime() + 2 * day)
    const md = d => `${d.getMonth() + 1}/${d.getDate()}`
    return en
      ? `Hi ${stu.name}! You're on duty this week (Wed ${md(wed)}). Just follow these steps:\n\n1. Log in (today)\nOpen WeChat and search the mini program "H4值日助手 Duty Assistant" (or scan the QR code below in WeChat), then enter:\n- Week code: ${code}\n- Your duty ID: ${stu.studentNo}\nTap "Allow" when asked about notifications, so review results reach you on WeChat.\n\n2. Grab a job (opens 12:00 Mon ${md(mon)}, closes 24:00 Tue ${md(tue)})\nButtons stay grey until noon—that's normal; they turn green at 12:00. Tap [Grab] at the bottom and pick a job with the green button—first come, first served. If you don't pick, the system assigns one automatically early Wednesday.\n\n3. Work & check in (Wednesday)\nComplete each checkpoint under your job, take 1-9 photos following the model photos, and submit. "Pending review" means you're done.\n\n4. Review (Wed evening)\nApproved = done. If rejected, you'll get a reason (e.g. "oil stain on the stove")—fix it and resubmit.\n\nCheck-in: aim to finish by 24:00 Wednesday. No worries if you're busy—you can make it up anytime this week and admins review as usual; just don't let it slip past this week, or it will be reported per the rules. This week's duty group is on iWestlake: "H4 Duty Team (${md(wed)})"—watch for the group invite and check it regularly. Attached: the QR code and the Duty Student Guide (step-by-step with pictures). Any questions, message me anytime.\n\n— ${sign}`
      : `${stu.name}同学你好，本周（${md(wed)} 周三）轮到我们组值日，流程很简单，跟着做就行：\n\n一、登录（今天完成）\n打开微信，搜索小程序「H4值日助手」（或保存下方小程序码，在微信里扫一扫），输入：\n· 周序号：${code}\n· 值日生号：${stu.studentNo}\n弹窗问“是否允许通知”请点允许（审批结果会微信提醒你）。\n\n二、抢工作（${md(mon)} 周一 12:00 开放，${md(tue)} 周二 24:00 截止）\n中午 12:00 前按钮是灰的，属正常；12:00 一到变绿。小程序底部点【抢选】，选一项点绿色按钮，先到先得；超时没选，系统周三凌晨自动分配。\n\n三、干活+打卡（周三）\n按你工作下的检查点逐项做，每项对照“模范照片”拍 1-9 张照片提交，显示“待审批”就完成了。\n\n四、等审批（周三晚）\n通过即完成；被打回会附理由（如“灶台还有油渍”），返工后重新提交即可。\n\n打卡建议周三 24:00 前完成；实在没时间也没关系——本周内随时可补交，管理员照常审批，但别拖过本周，逾期将按值日规定上报。\n\n本周的值日群在 i西湖，群名「H4值日组 Duty Team (${md(wed)})」，拉你进群后请留意群消息。\n\n附件是小程序码和《值日生使用指南》（图文详解），有任何问题随时问我。\n\n——${sign}`
  },

  renderMsg(lang) {
    const { msgScene, msgStudentIndex, students, code, invites, signName } = this.data
    const en = lang === 'en'
    const sign = signName || '综合治理部'
    const mon = new Date((this.data.studentViewWeek || '').replace(/-/g, '/') + ' 00:00:00')
    if (isNaN(mon.getTime())) return
    const day = 86400000
    const tue = new Date(mon.getTime() + day)
    const wed = new Date(mon.getTime() + 2 * day)
    const md = d => `${d.getMonth() + 1}/${d.getDate()}`
    const notGrabbed = students.filter(s => s.progress.status === 'notGrabbed').map(s => s.name).join('、')
    const notDone = students.filter(s => s.progress.status !== 'completed').map(s => s.name).join('、')
    // 只取未过期的码写进文案；附上有效期截止时间（3 小时时效）
    const validInvite = (invites || []).find(i => !i.expired)
    const invite = validInvite ? validInvite.inviteCode : this.data.texts.msgNoInvite
    let expireNote = ''
    if (validInvite && validInvite.expireAt) {
      const d = new Date(validInvite.expireAt)
      const pad2 = n => String(n).padStart(2, '0')
      const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
      expireNote = en ? ` (valid until ${hm})` : `（${hm} 前有效）`
    }
    let text = ''
    if (msgScene === 2) {
      text = en
        ? `[H4 Duty Notice]\n\nHi all, we're on duty this week (Wed ${md(wed)}). Four steps:\n\n1. Log in: open WeChat and search the mini program "H4值日助手 Duty Assistant", enter week code ${code} (same for everyone) + your personal duty ID (I'll DM it to you on iWestlake soon—don't share it). Tap "Allow" for notifications.\n\n2. Grab a job: opens 12:00 Mon ${md(mon)}, closes 24:00 Tue ${md(tue)} (buttons are grey before that—normal). First come, first served in [Grab]. If you don't pick, the system assigns one at 00:05 Wed.\n\n3. Work & check in: on Wednesday, complete each checkpoint under your job and submit photos following the model photos.\n\n4. Review: admins review on Wednesday evening. Approved = done; if rejected, fix per the reason and resubmit.\n\nCheck-in deadline: 24:00 Wed—finish on the day if you can. No worries if you're busy: you can make it up anytime this week and admins review as usual. Just don't let it slip past this week, or it will be reported per the rules.\n\nAny questions, just ask here. — ${sign}`
        : `【H4 值日通知 Duty Notice】\n\n各位好，本周（${md(wed)} 周三）由我们组值日。全流程四步：\n\n一、登录：打开微信，搜索小程序「H4值日助手」，输入周序号 ${code}（全组通用）+ 各自值日生号（稍后逐个在 i西湖 私发给你，请勿外传）。弹窗问通知权限请点允许。\n\n二、抢工作：${md(mon)} 周一 12:00 开放、${md(tue)} 周二 24:00 截止（开放前按钮灰色属正常），小程序底部【抢选】先到先得；超时未选周三 00:05 系统自动分配。\n\n三、干活+打卡：周三按各自工作下的检查点逐项做，对照模范照片逐项拍照提交。\n\n四、审批：管理员周三晚逐个审，通过即完成；被打回按理由返工重交。\n\n打卡截止：周三 24:00。建议当天完成；实在没时间也没关系，本周内仍可补交，管理员照常审批——但请勿拖过本周，逾期将按值日规定上报。\n\n有问题在 i西湖 群里随时问。——${sign}`
    } else if (msgScene === 3) {
      const names = notGrabbed || this.data.texts.msgAllGrabbed
      text = en
        ? `[Grab reminder] These students haven't grabbed a job yet: ${names}\n\nHow to grab (1 minute):\n1. Open WeChat → mini program "H4值日助手 Duty Assistant"\n2. Tap [Grab] at the bottom\n3. Pick a job and tap the green [Grab] button\n4. Check the [Status] page—"My Job" means success\n\nCloses at 24:00 tonight; afterwards the system assigns for you. — ${sign}`
        : `【抢选提醒】还没抢选工作的同学：${names}\n\n怎么抢（1 分钟搞定）：\n① 打开微信，进入小程序「H4值日助手」\n② 底部点【抢选】\n③ 挑一项工作，点绿色【抢选】按钮\n④ 回【状态】页看到“我的工作”即成功\n\n今晚 24:00 截止；超时系统将自动分配，就没得挑了。——${sign}`
    } else if (msgScene === 4) {
      const names = notDone || this.data.texts.msgAllDone
      text = en
        ? `[Check-in reminder] Today is duty day. Still pending: ${names}\n\nHow to check in:\n1. Finish each checkpoint under your job (requirements and model photos are in the [Duty] tab)\n2. Tap [Submit photos] on each checkpoint—1-9 photos each (max 9 at a time)\n3. "Pending review" means submitted; wait for admin review\n4. If rejected, you'll get a reason—fix and resubmit\n\nDeadline: 24:00 tonight. Don't leave it late. — ${sign}`
        : `【打卡提醒】今天是值日日，目前还未完成提交的同学：${names}\n\n怎么打卡：\n① 干完你工作下的每个检查点（要求见小程序“值日”页，模范照片就是标准）\n② 每个检查点点【拍照提交】，传 1-9 张照片（一次最多 9 张）\n③ 显示“待审批”即完成提交，等管理员审批\n④ 被打回会附理由，返工后重新提交即可\n\n今晚 24:00 打卡截止，别拖。——${sign}`
    } else if (msgScene === 5) {
      const names = notDone || this.data.texts.msgAllDone
      text = en
        ? `[Makeup reminder] These students haven't completed this week's duty: ${names}\n\nThe makeup phase is still open:\n1. Finish your checkpoints as soon as possible\n2. Submit photos the same way as normal check-in ([Duty] tab → submit photos)\n3. Admins review as usual\n\nPlease finish within this week—incomplete duties will be reported to the counselor per the rules. — ${sign}`
        : `【补做提醒】本周值日还未完成的同学：${names}\n\n现在仍处于补做阶段，打卡通道还开着：\n① 尽快补做你工作下的各检查点\n② 逐项拍照提交（方法同正常打卡：值日页→拍照提交）\n③ 管理员照常审批\n\n请务必在本周内完成并提交，逾期将按值日规定上报辅导员。——${sign}`
    } else if (msgScene === 7) {
      text = en
        ? `Hi! You're invited to be an admin of "H4值日助手 Duty Assistant":\n\nInvite code: ${invite}${expireNote}\n\nHow to activate:\n1. Open WeChat → the mini program "H4值日助手 Duty Assistant"\n2. Tap "Have an admin invite code? Redeem it here" at the bottom of the login page\n3. Enter the code and your name, then tap Redeem\n4. Re-open the mini program—the admin entrance appears on the status page\n(Tap "Allow" for notifications—review reminders are pushed through it)\n\n— ${sign}`
        : `你好，邀请你成为「H4值日助手」管理员：\n\n邀请码：${invite}${expireNote}\n\n激活步骤：\n① 打开微信，进入小程序「H4值日助手」\n② 登录页底部点“有管理员邀请码？点这里兑换”\n③ 输入邀请码和你的名字，点兑换\n④ 重新进入小程序，状态页出现【管理员入口】即激活成功\n（弹窗问通知权限请点允许，审批提醒靠它推送）\n\n——${sign}`
    } else if (msgScene === 0) {
      // 微信好友申请语：约 50 字上限，超长会被微信截断，务必保持简短
      text = en
        ? `H4 Duty Assistant admin—accept for this week's duty info`
        : `你好，我是H4值日助手管理员，通过一下，发你本周值日信息`
    } else if (msgScene === 6) {
      text = en
        ? `Here's this week's duty summary—thanks everyone! If your submission was rejected, please follow the model photos next time. If you haven't finished, check my DM.\n(Copy this week's data from the Summary tab and paste it below.)\n\n— ${sign}`
        : `本周值日总结如下，辛苦大家！被打回过的同学记得以后按模范照片标准来，未完成的同学请留意私聊。\n（去“总结”标签页一键复制本周数据，粘贴在这条后面一起发）\n\n——${sign}`
    }
    return text
  },

  copyStudentNo(e) {
    const no = e.currentTarget.dataset.no
    if (!no) return
    wx.setClipboardData({
      data: no,
      success: () => {
        wx.showToast({ title: this.data.texts.copyStudentNoDone, icon: 'success' })
      }
    })
  },

  async deleteStudent(e) {
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('deleteDutyStudent', { studentId: id })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadDutyStudents()
  },

  unbindStudent(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    modal.confirm({
      title: i18n.t('ADMIN_UNBIND_CONFIRM'),
      content: i18n.t('ADMIN_UNBIND_CONTENT', { name }),
      success: async (r) => {
        if (!r.confirm) return
        const res = await this.callAdmin('unbindStudent', { studentId: id })
        wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
        this.loadDutyStudents()
      }
    })
  },

  onJobInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  async addOrUpdateJob() {
    const { newJobTitle, newJobTitleEn, newJobContent, newJobContentEn, newJobOrder, editingJobId } = this.data
    if (!newJobTitle.trim() || !newJobContent.trim()) {
      wx.showToast({ title: i18n.t('COMMON_FILL_REQUIRED'), icon: 'none' })
      return
    }
    const payload = {
      title: newJobTitle.trim(),
      titleEn: newJobTitleEn.trim(),
      content: newJobContent.trim(),
      contentEn: newJobContentEn.trim(),
      order: parseInt(newJobOrder) || 0
    }
    const res = editingJobId
      ? await this.callAdmin('updateJob', { jobId: editingJobId, ...payload })
      : await this.callAdmin('addJob', payload)
    wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) {
      this.setData({ newJobTitle: '', newJobTitleEn: '', newJobContent: '', newJobContentEn: '', newJobOrder: '', editingJobId: '' })
      this.loadJobs()
    }
  },

  editJob(e) {
    const index = e.currentTarget.dataset.index
    const job = this.data.jobs[index]
    if (!job) return
    this.setData({
      newJobTitle: job.title,
      newJobTitleEn: job.titleEn || '',
      newJobContent: job.content,
      newJobContentEn: job.contentEn || '',
      newJobOrder: String(job.order || 0),
      editingJobId: job._id
    })
  },

  cancelEditJob() {
    this.setData({ newJobTitle: '', newJobTitleEn: '', newJobContent: '', newJobContentEn: '', newJobOrder: '', editingJobId: '' })
  },

  async loadJobs() {
    const res = await this.callAdmin('listJobs')
    if (res.code === 0) {
      const isEn = i18n.getLang() === 'en'
      const loc = j => ({
        ...j,
        displayTitle: (isEn && j.titleEn) ? j.titleEn : j.title,
        displayContent: (isEn && j.contentEn) ? j.contentEn : j.content
      })
      const jobs = (res.data || []).map(loc)
      const enabledJobs = jobs.filter(j => j.enabled)
      this.setData({
        jobs,
        jobPickerRange: enabledJobs.map(j => j.displayTitle),
        jobPickerIds: enabledJobs.map(j => j._id)
      }, () => this.remapCheckpoints())
    }
  },

  async toggleJob(e) {
    const { id, enabled } = e.currentTarget.dataset
    const res = await this.callAdmin('updateJob', { jobId: id, enabled: !enabled })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadJobs()
  },

  async deleteJob(e) {
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('deleteJob', { jobId: id })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadJobs()
  },

  onCpInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  async translateJob() {
    const { newJobTitle, newJobContent } = this.data
    if (!newJobTitle.trim()) {
      wx.showToast({ title: i18n.t('ADMIN_NEED_ZH_TITLE'), icon: 'none' })
      return
    }
    this.setData({ translatingJob: true })
    try {
      const res = await this.callAdmin('translate', { title: newJobTitle.trim(), content: newJobContent.trim() })
      if (res.code === 0 && res.data) {
        this.setData({
          newJobTitleEn: res.data.titleEn || '',
          newJobContentEn: res.data.contentEn || ''
        })
      } else {
        wx.showToast({ title: res.msg || i18n.t('ADMIN_TRANSLATE_FAIL'), icon: 'none' })
      }
    } catch (err) {
      console.error(err)
      wx.showToast({ title: i18n.t('ADMIN_TRANSLATE_FAIL'), icon: 'none' })
    }
    this.setData({ translatingJob: false })
  },

  async translateCheckpoint() {
    const { newCpName, newCpDesc } = this.data
    if (!newCpName.trim()) {
      wx.showToast({ title: i18n.t('ADMIN_NEED_ZH_NAME'), icon: 'none' })
      return
    }
    this.setData({ translatingCheckpoint: true })
    try {
      const res = await this.callAdmin('translate', { title: newCpName.trim(), content: newCpDesc.trim() })
      if (res.code === 0 && res.data) {
        this.setData({
          newCpNameEn: res.data.titleEn || '',
          newCpDescEn: res.data.contentEn || ''
        })
      } else {
        wx.showToast({ title: res.msg || i18n.t('ADMIN_TRANSLATE_FAIL'), icon: 'none' })
      }
    } catch (err) {
      console.error(err)
      wx.showToast({ title: i18n.t('ADMIN_TRANSLATE_FAIL'), icon: 'none' })
    }
    this.setData({ translatingCheckpoint: false })
  },

  async chooseModelPhoto() {
    let res
    try {
      res = await wx.chooseMedia({ count: 9, mediaType: ['image'], sourceType: ['album', 'camera'] })
    } catch (err) {
      if (err && err.errMsg && err.errMsg.includes('cancel')) return
      throw err
    }
    if (!res.tempFiles.length) return
    wx.showLoading({ title: i18n.t('COMMON_UPLOADING') })
    const newIds = []
    for (const f of res.tempFiles) {
      const ext = (f.tempFilePath.match(/\.(\w+)$/) || [, 'jpg'])[1]
      const cloudPath = `checkpoints/${Date.now()}_${Math.random().toString(36).slice(-6)}.${ext}`
      const up = await wx.cloud.uploadFile({ cloudPath, filePath: f.tempFilePath })
      newIds.push(up.fileID)
    }
    wx.hideLoading()
    this.setData({ newCpPhotos: [...this.data.newCpPhotos, ...newIds] })
  },

  removeCpPhoto(e) {
    const index = e.currentTarget.dataset.index
    const newCpPhotos = [...this.data.newCpPhotos]
    newCpPhotos.splice(index, 1)
    this.setData({ newCpPhotos })
  },

  onCpJobChange(e) {
    const index = parseInt(e.detail.value)
    this.setData({
      cpJobPickerIndex: index,
      newCpJobId: this.data.jobPickerIds[index] || ''
    })
  },

  async addOrUpdateCheckpoint() {
    const { newCpName, newCpNameEn, newCpDesc, newCpDescEn, newCpOrder, newCpJobId, newCpPhotos, editingCpId } = this.data
    if (!newCpName.trim() || !newCpDesc.trim()) {
      wx.showToast({ title: i18n.t('COMMON_FILL_REQUIRED'), icon: 'none' })
      return
    }
    if (!newCpJobId) {
      wx.showToast({ title: this.data.texts.cpJobRequired, icon: 'none' })
      return
    }
    if (!newCpPhotos.length) {
      wx.showToast({ title: this.data.texts.cpModelRequired, icon: 'none' })
      return
    }
    const payload = {
      name: newCpName.trim(),
      nameEn: newCpNameEn.trim(),
      description: newCpDesc.trim(),
      descriptionEn: newCpDescEn.trim(),
      order: parseInt(newCpOrder) || 0,
      jobId: newCpJobId,
      modelPhotoFileIDs: newCpPhotos
    }
    let res
    if (editingCpId) {
      res = await this.callAdmin('updateCheckpoint', { checkpointId: editingCpId, ...payload })
    } else {
      res = await this.callAdmin('addCheckpoint', payload)
    }
    wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) {
      this.setData({
        newCpName: '',
        newCpNameEn: '',
        newCpDesc: '',
        newCpDescEn: '',
        newCpOrder: '',
        newCpJobId: '',
        newCpPhotos: [],
        editingCpId: '',
        cpJobPickerIndex: -1
      })
      this.loadCheckpoints()
    }
  },

  editCheckpoint(e) {
    const index = e.currentTarget.dataset.index
    const cp = this.data.checkpoints[index]
    if (!cp) return
    const jobIndex = this.data.jobPickerIds.findIndex(id => id === cp.jobId)
    this.setData({
      newCpName: cp.name,
      newCpNameEn: cp.nameEn || '',
      newCpDesc: cp.description,
      newCpDescEn: cp.descriptionEn || '',
      newCpOrder: String(cp.order || 0),
      newCpJobId: cp.jobId || '',
      newCpPhotos: (Array.isArray(cp.modelPhotoFileIDs) && cp.modelPhotoFileIDs.length) ? cp.modelPhotoFileIDs : (cp.modelPhotoFileID ? [cp.modelPhotoFileID] : []),
      editingCpId: cp._id,
      cpJobPickerIndex: jobIndex >= 0 ? jobIndex : -1
    })
  },

  cancelEditCheckpoint() {
    this.setData({
      newCpName: '',
      newCpNameEn: '',
      newCpDesc: '',
      newCpDescEn: '',
      newCpOrder: '',
      newCpJobId: '',
      newCpPhoto: '',
      editingCpId: '',
      cpJobPickerIndex: -1
    })
  },

  async loadCheckpoints() {
    const res = await this.callAdmin('listCheckpoints')
    if (res.code === 0) {
      this.setData({ checkpointsRaw: res.data || [] }, () => this.remapCheckpoints())
    }
  },

  remapCheckpoints() {
    const raw = this.data.checkpointsRaw
    if (!raw) return
    const isEn = i18n.getLang() === 'en'
    const jobMap = {}
    for (const j of this.data.jobs || []) jobMap[j._id] = j.displayTitle || j.title
    const unassigned = this.data.texts.cpUnassigned || i18n.t('ADMIN_CP_UNASSIGNED')
    const mapped = raw.map((cp, idx) => ({
      ...cp,
      _flatIndex: idx,
      jobTitle: cp.jobId ? (jobMap[cp.jobId] || unassigned) : unassigned,
      nameDisplay: (isEn && cp.nameEn) ? cp.nameEn : cp.name,
      descDisplay: (isEn && cp.descriptionEn) ? cp.descriptionEn : cp.description,
      displayPhotos: (Array.isArray(cp.modelPhotoFileIDs) && cp.modelPhotoFileIDs.length) ? cp.modelPhotoFileIDs : (cp.modelPhotoFileID ? [cp.modelPhotoFileID] : [])
    }))
    const groupMap = {}
    const cpGroups = []
    for (const cp of mapped) {
      const key = cp.jobId || '_unassigned'
      if (!groupMap[key]) {
        groupMap[key] = { jobId: key, jobTitle: cp.jobTitle, expanded: !!this.data.cpExpanded[key], items: [] }
        cpGroups.push(groupMap[key])
      }
      groupMap[key].items.push(cp)
    }
    this.setData({ checkpoints: mapped, cpGroups })
  },

  toggleCpGroup(e) {
    const jobId = e.currentTarget.dataset.jobid
    const cpExpanded = { ...this.data.cpExpanded, [jobId]: !this.data.cpExpanded[jobId] }
    const cpGroups = this.data.cpGroups.map(g => g.jobId === jobId ? { ...g, expanded: !!cpExpanded[jobId] } : g)
    this.setData({ cpExpanded, cpGroups })
  },

  async deleteCheckpoint(e) {
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('deleteCheckpoint', { checkpointId: id })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadCheckpoints()
  },

  async loadSubmissions() {
    const res = await this.callAdmin('listSubmissions', { status: 'pending' })
    if (res.code === 0) {
      const submissions = res.data.map(s => ({
        ...s,
        modelPhotos: (Array.isArray(s.checkpointModelPhotoFileIDs) && s.checkpointModelPhotoFileIDs.length) ? s.checkpointModelPhotoFileIDs : (s.checkpointModelPhotoFileID ? [s.checkpointModelPhotoFileID] : [])
      }))
      this.setData({ submissions })
    }
  },

  async previewPhoto(e) {
    let url = e.currentTarget.dataset.url
    let urls = e.currentTarget.dataset.urls || [url]
    const needConvert = [url, ...urls].some(u => u && u.indexOf('cloud://') === 0)
    if (needConvert) {
      const res = await wx.cloud.getTempFileURL({ fileList: [url, ...urls].filter(u => u && u.indexOf('cloud://') === 0) })
      const map = {}
      for (const f of res.fileList) map[f.fileID] = f.tempFileURL
      if (map[url]) url = map[url]
      urls = urls.map(u => map[u] || u)
    }
    wx.previewImage({ urls, current: url })
  },

  async approveSub(e) {
    subscribe.askSilent()
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('reviewSubmission', { submissionId: id, reviewAction: 'approve' })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadSubmissions()
  },

  rejectSub(e) {
    const id = e.currentTarget.dataset.id
    modal.confirm({
      title: this.data.texts.rejectReasonTitle,
      editable: true,
      success: async (r) => {
        if (!r.confirm) return
        if (!r.content.trim()) {
          wx.showToast({ title: this.data.texts.rejectReasonRequired, icon: 'none' })
          return
        }
        const res = await this.callAdmin('reviewSubmission', { submissionId: id, reviewAction: 'reject', reason: r.content.trim() })
        wx.showToast({ title: res.msg, icon: 'none' })
        this.loadSubmissions()
      }
    })
  },

  async loadSwapLog() {
    const res = await this.callAdmin('swapLog')
    if (res.code === 0) {
      const statusKey = {
        pending: 'ADMIN_SWAP_STATUS_PENDING',
        accepted: 'ADMIN_SWAP_STATUS_ACCEPTED',
        rejected: 'ADMIN_SWAP_STATUS_REJECTED',
        cancelled: 'ADMIN_SWAP_STATUS_CANCELLED'
      }
      const swapLog = res.data.map(r => ({
        ...r,
        fromDisplay: r.fromName || r.fromStudent,
        toDisplay: r.toName || r.toStudent,
        statusText: statusKey[r.status] ? i18n.t(statusKey[r.status]) : r.status
      }))
      this.setData({ swapLog })
    }
  },

  onAdminInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  async addAdmin() {
    const { selectedVisitorOpenid, newAdminOpenid, newAdminName } = this.data
    const openid = selectedVisitorOpenid || newAdminOpenid
    if (!openid.trim() || !newAdminName.trim()) {
      wx.showToast({ title: i18n.t('COMMON_FILL_REQUIRED'), icon: 'none' })
      return
    }
    const res = await this.callAdmin('addAdmin', { openid: openid.trim(), name: newAdminName.trim() })
    wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) {
      this.setData({ newAdminOpenid: '', newAdminName: '', selectedVisitorOpenid: '', visitorPickerIndex: -1 })
      this.loadAdmins()
      this.loadVisitors()
    }
  },

  async loadAdmins() {
    const res = await this.callAdmin('listAdmins')
    if (res.code === 0) {
      const all = res.data || []
      const now = Date.now()
      this.setData({
        admins: all.filter(a => a.openid),
        invites: all.filter(a => !a.openid).map(a => {
          // 3 小时时效：计算剩余时间/过期态，供邀请码卡片展示
          const left = a.expireAt ? new Date(a.expireAt).getTime() - now : 0
          const expired = left <= 0
          let leftText = ''
          if (!expired) {
            const h = Math.floor(left / 3600000)
            const m = Math.ceil((left % 3600000) / 60000)
            leftText = i18n.t('ADMIN_INVITE_LEFT', { h, m })
          }
          return { ...a, expired, leftText }
        })
      })
      this.buildMsg()
    }
  },

  async createAdminInvite() {
    const res = await this.callAdmin('createAdminInvite')
    wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
    if (res.code === 0) this.loadAdmins()
  },

  copyInviteCode(e) {
    const code = e.currentTarget.dataset.code
    wx.setClipboardData({
      data: code,
      success: () => wx.showToast({ title: this.data.texts.inviteCopied, icon: 'none' })
    })
  },

  renameDutyStudent(e) {
    const id = e.currentTarget.dataset.id
    const oldName = e.currentTarget.dataset.name
    modal.confirm({
      title: this.data.texts.renameStudentTitle,
      editable: true,
      content: oldName,
      success: async (r) => {
        if (!r.confirm || !String(r.content || '').trim()) return
        const res = await this.callAdmin('renameDutyStudent', { studentId: id, name: String(r.content).trim() })
        wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
        if (res.code === 0) this.loadDutyStudents()
      }
    })
  },

  renameAdmin(e) {
    const id = e.currentTarget.dataset.id
    const oldName = e.currentTarget.dataset.name
    modal.confirm({
      title: this.data.texts.renameTitle,
      editable: true,
      content: oldName,
      success: async (r) => {
        if (!r.confirm || !String(r.content || '').trim()) return
        const res = await this.callAdmin('renameAdmin', { adminId: id, name: String(r.content).trim() })
        wx.showToast({ title: res.msg, icon: res.code === 0 ? 'success' : 'none' })
        if (res.code === 0) this.loadAdmins()
      }
    })
  },

  async deleteAdmin(e) {
    const id = e.currentTarget.dataset.id
    const res = await this.callAdmin('deleteAdmin', { adminId: id })
    wx.showToast({ title: res.msg, icon: 'none' })
    this.loadAdmins()
    this.loadVisitors()
  },

  clearMessages() {
    const texts = this.data.texts
    wx.showActionSheet({
      itemList: [texts.clearScopeStudent, texts.clearScopeAdmin, texts.clearScopeAll],
      success: (r) => {
        const scope = ['student', 'admin', 'all'][r.tapIndex]
        const content = scope === 'student' ? texts.clearConfirmStudent : scope === 'admin' ? texts.clearConfirmAdmin : texts.clearMessagesConfirm
        modal.confirm({
          title: texts.clearMessages,
          content,
          success: async (m) => {
            if (!m.confirm) return
            const res = await this.callAdmin('clearMessages', { scope })
            wx.showToast({ title: res.msg, icon: 'none' })
          }
        })
      }
    })
  },

  async loadVisitors() {
    const res = await this.callAdmin('listVisitors')
    if (res.code === 0) {
      this.setData({ visitors: res.data || [], visitorsLoaded: true })
    } else {
      this.setData({ visitors: [], visitorsLoaded: true })
      wx.showToast({ title: this.data.texts.visitorLoadFail, icon: 'none' })
    }
  },

  async loadVisitorRecords() {
    const res = await this.callAdmin('listAllVisitors')
    if (res.code === 0) {
      this.setData({ visitorRecords: res.data || [] })
    } else {
      this.setData({ visitorRecords: [] })
    }
  },

  onVisitorChange(e) {
    const index = parseInt(e.detail.value)
    const visitor = this.data.visitors[index]
    this.setData({
      visitorPickerIndex: index,
      selectedVisitorOpenid: visitor ? visitor.openid : ''
    })
  },

  toggleManualInput() {
    this.setData({ manualInputVisible: !this.data.manualInputVisible })
  },

  measureTabBar() {
    const query = wx.createSelectorQuery()
    query.select('#tabBarAdmin').boundingClientRect()
    query.select('#tabBarAdmin').scrollOffset()
    query.exec((res) => {
      const rect = res[0]
      const scroll = res[1]
      if (!rect || !scroll) return
      this.setData({
        tabClientWidth: rect.width,
        tabScrollWidth: scroll.scrollWidth,
        tabScrollLeft: scroll.scrollLeft
      })
      this.updateArrowVisibility(scroll.scrollLeft, rect.width, scroll.scrollWidth)
    })
  },

  onTabScroll(e) {
    const left = e.detail.scrollLeft
    this.setData({ tabScrollLeft: left })
    this.updateArrowVisibility(left, this.data.tabClientWidth, this.data.tabScrollWidth)
  },

  updateArrowVisibility(scrollLeft, clientWidth, scrollWidth) {
    const threshold = 10
    const maxScroll = Math.max(0, scrollWidth - clientWidth)
    const showLeftArrow = scrollLeft > threshold
    const showRightArrow = maxScroll > threshold && scrollLeft < maxScroll - threshold
    this.setData({ showLeftArrow, showRightArrow })
  },

  scrollTabLeft() {
    const delta = this.data.tabClientWidth * 0.8
    const next = Math.max(0, this.data.tabScrollLeft - delta)
    this.setData({ tabScrollLeft: next })
  },

  scrollTabRight() {
    const delta = this.data.tabClientWidth * 0.8
    const maxScroll = Math.max(0, this.data.tabScrollWidth - this.data.tabClientWidth)
    const next = Math.min(maxScroll, this.data.tabScrollLeft + delta)
    this.setData({ tabScrollLeft: next })
  }
})
