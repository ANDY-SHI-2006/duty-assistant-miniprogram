const i18n = require('../../utils/i18n.js')
const modal = require('../../utils/modal.js')
const subscribe = require('../../utils/subscribe.js')

Page({
  data: {
    loading: true,
    student: null,
    jobs: [],
    myAssignment: null,
    swapRequests: [],
    myRequests: [],
    toMeRequests: [],
    swapModal: false,
    targetStudentNo: '',
    swapTargetName: '',
    swapTipPendingOther: '',
    swapReason: '',
    swapRemaining: 0,
    swapRemainingText: '',
    swapTipLimitReached: '',
    flowModal: false,
    flowLoading: false,
    flowError: false,
    flowData: null,
    notMyWeek: false,
    notMyWeekDate: '',
    notMyWeekText: '',
    texts: {}
  },

  onLoad() {
    this.setTexts()
  },

  onShow() {
    this.setTexts()
    const tb = this.getTabBar && this.getTabBar()
    if (tb) {
      tb.setData({ selected: 1 })
      if (tb.refresh) tb.refresh()
    }
    this.load()
  },

  setTexts() {
    const texts = {
      title: i18n.t('GRAB_TITLE'),
      myJob: i18n.t('GRAB_MY_JOB'),
      myTask: i18n.t('GRAB_MY_TASK'),
      noJob: i18n.t('GRAB_NO_JOB'),
      jobList: i18n.t('GRAB_JOB_LIST'),
      available: i18n.t('GRAB_AVAILABLE'),
      grab: i18n.t('GRAB_GRAB_BTN'),
      switchJob: i18n.t('GRAB_SWITCH_JOB'),
      grabTipNotWindow: i18n.t('GRAB_TIP_NOT_WINDOW'),
      switchTipSubmitted: i18n.t('GRAB_SWITCH_TIP_SUBMITTED'),
      swap: i18n.t('GRAB_SWAP_BTN'),
      myRequests: i18n.t('GRAB_MY_REQUESTS'),
      toMeRequests: i18n.t('GRAB_TO_ME_REQUESTS'),
      reason: i18n.t('GRAB_REASON'),
      source: i18n.t('STATUS_JOB_SOURCE'),
      cancel: i18n.t('GRAB_CANCEL'),
      accept: i18n.t('GRAB_ACCEPT'),
      reject: i18n.t('GRAB_REJECT'),
      applySwap: i18n.t('GRAB_APPLY_SWAP'),
      targetNo: i18n.t('GRAB_TARGET_NO'),
      applyReason: i18n.t('GRAB_APPLY_REASON'),
      submit: i18n.t('GRAB_SUBMIT'),
      loading: i18n.t('COMMON_LOADING'),
      empty: i18n.t('GRAB_EMPTY'),
      swapDisabledSelfSubmitted: i18n.t('GRAB_SWAP_DISABLED_SELF_SUBMITTED'),
      swapDisabledPeerSubmitted: i18n.t('GRAB_SWAP_DISABLED_PEER_SUBMITTED'),
      swapDisabledWindowClosed: i18n.t('GRAB_SWAP_DISABLED_WINDOW_CLOSED'),
      swapTipSelfSubmitted: i18n.t('GRAB_SWAP_TIP_SELF_SUBMITTED'),
      swapTipPeerSubmitted: i18n.t('GRAB_SWAP_TIP_PEER_SUBMITTED'),
      swapTipWindowClosed: i18n.t('GRAB_SWAP_TIP_WINDOW_CLOSED'),
      swapRemaining: i18n.t('GRAB_SWAP_REMAINING', { remaining: this.data.swapRemaining || 0 }),
      swapDisabledLimitReached: i18n.t('GRAB_SWAP_DISABLED_LIMIT_REACHED'),
      swapTipLimitReached: i18n.t('GRAB_SWAP_TIP_LIMIT_REACHED'),
      swapPending: i18n.t('GRAB_SWAP_PENDING'),
      swapTipPendingTarget: i18n.t('GRAB_SWAP_TIP_PENDING_TARGET'),
      swapTipPendingBlock: i18n.t('GRAB_SWAP_TIP_PENDING_BLOCK'),
      requesterJob: i18n.t('GRAB_REQUESTER_JOB'),
      rejectReasonTitle: i18n.t('GRAB_REJECT_REASON_TITLE'),
      rejectReasonRequired: i18n.t('GRAB_REJECT_REASON_REQUIRED'),
      myTaskDetail: i18n.t('GRAB_MY_TASK_DETAIL'),
      jobFlowTitle: i18n.t('GRAB_JOB_FLOW_TITLE'),
      jobFlowCurrentHolder: i18n.t('GRAB_JOB_FLOW_CURRENT_HOLDER'),
      jobFlowLoadFail: i18n.t('GRAB_JOB_FLOW_LOAD_FAIL'),
      confirmAccept: i18n.t('COMMON_CONFIRM'),
      confirmClose: i18n.t('COMMON_CANCEL')
    }
    this.setData({ texts })
    this.setData({ swapTipPendingOther: this.pendingTipText() })
    if (this.data.notMyWeek) {
      this.setData({ notMyWeekText: i18n.t('STATUS_NOT_MY_WEEK', { week: this.data.notMyWeekDate || '--' }) })
    }
    wx.setNavigationBarTitle({ title: texts.title })
  },

  pendingTipText() {
    const pending = (this.data.myRequests || []).find(r => r.status === 'pending')
    return i18n.t('GRAB_SWAP_TIP_PENDING_OTHER', { name: pending ? (pending.toName || '') : '' })
  },

  async load() {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    if (!weekStart) {
      wx.redirectTo({ url: '/pages/entry/entry' })
      return
    }
    this.setData({ loading: true })
    try {
      const res = await wx.cloud.callFunction({ name: 'grab', data: { action: 'listJobs', weekStart } })
      if (res.result.code === 2) {
        const week = (res.result.data && res.result.data.dutyWeekStart) || '--'
        this.setData({
          loading: false,
          notMyWeek: true,
          notMyWeekDate: week,
          notMyWeekText: i18n.t('STATUS_NOT_MY_WEEK', { week }),
          jobs: [],
          myAssignment: null,
          myRequests: [],
          toMeRequests: []
        })
        return
      }
      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg, icon: 'none' })
        return
      }
      this.setData({ notMyWeek: false })
      const d = res.result.data
      const student = d.student
      const isEn = i18n.getLang() === 'en'
      const statusKey = {
        pending: 'ADMIN_SWAP_STATUS_PENDING',
        accepted: 'ADMIN_SWAP_STATUS_ACCEPTED',
        rejected: 'ADMIN_SWAP_STATUS_REJECTED',
        cancelled: 'ADMIN_SWAP_STATUS_CANCELLED'
      }
      const swapRequests = d.swapRequests.map(r => ({
        ...r,
        fromCurrentJobText: r.fromCurrentJob ? ((isEn && r.fromCurrentJob.titleEn) ? r.fromCurrentJob.titleEn : r.fromCurrentJob.title) : '',
        statusText: statusKey[r.status] ? i18n.t(statusKey[r.status]) : r.status
      }))
      const myRequests = swapRequests.filter(r => r.fromStudent === student.studentNo)
      const toMeRequests = swapRequests.filter(r => r.toStudent === student.studentNo)
      const myStudentNo = student && student.studentNo
      const localizeJob = j => (isEn && j.titleEn) ? j.titleEn : j.title
      const localizeContent = j => (isEn && j.contentEn) ? j.contentEn : j.content
      const jobs = d.jobs.map(j => {
        const isMyJob = j.assignment && j.assignment.studentNo && myStudentNo && j.assignment.studentNo === myStudentNo
        const cps = (j.checkpoints || []).map(c => (isEn && c.nameEn) ? c.nameEn : c.name)
        const cpText = cps.length
          ? i18n.t('GRAB_CP_LINE', { names: cps.join(isEn ? ', ' : '、'), count: cps.length })
          : i18n.t('GRAB_CP_NONE')
        return {
          ...j,
          title: localizeJob(j),
          content: localizeContent(j),
          cpText,
          isMyJob,
          pairRejectCount: j.assignment ? (j.assignment.pairRejectCount || 0) : 0,
          statusText: isMyJob
            ? i18n.t('GRAB_MY_TASK')
            : j.assignment
              ? i18n.t('GRAB_OCCUPIED_BY', { name: j.assignment.occupantName || i18n.t('GRAB_OCCUPIED_FALLBACK') })
              : i18n.t('GRAB_AVAILABLE')
        }
      }).sort((a, b) => {
        if (a.isMyJob && !b.isMyJob) return -1
        if (!a.isMyJob && b.isMyJob) return 1
        return (a.order || 0) - (b.order || 0)
      })
      let myAssignment = d.myAssignment
      if (myAssignment) {
        myAssignment = {
          ...myAssignment,
          jobTitle: (isEn && myAssignment.jobTitleEn) ? myAssignment.jobTitleEn : myAssignment.jobTitle,
          sourceText: i18n.sourceText(myAssignment.source)
        }
      }
      const pendingReq = myRequests.find(r => r.status === 'pending')
      this.setData({
        student,
        jobs,
        myAssignment,
        swapRequests,
        myRequests,
        toMeRequests,
        selfSubmitted: d.selfSubmitted,
        canApplyWindow: d.canApplyWindow,
        canGrabWindow: !!d.canGrabWindow,
        hasPendingSwap: !!d.hasPendingSwap,
        myPendingTarget: (pendingReq || {}).toStudent || '',
        swapTipPendingOther: i18n.t('GRAB_SWAP_TIP_PENDING_OTHER', { name: pendingReq ? (pendingReq.toName || '') : '' }),
        loading: false
      })
    } catch (err) {
      console.error(err)
      wx.showToast({ title: i18n.t('COMMON_LOAD_FAIL'), icon: 'none' })
    }
  },

  formatOccupied(no) {
    return i18n.t('GRAB_OCCUPIED_BY', { no })
  },

  async grab(e) {
    const weekStart = wx.getStorageSync('dutyWeekStart')
    const jobId = e.currentTarget.dataset.id
    try {
      const res = await wx.cloud.callFunction({ name: 'grab', data: { action: 'grabJob', weekStart, jobId } })
      wx.showToast({ title: res.result.msg, icon: res.result.code === 0 ? 'success' : 'none' })
      if (res.result.code === 0) this.load()
    } catch (err) {
      wx.showToast({ title: i18n.t('GRAB_GRAB_FAIL'), icon: 'none' })
    }
  },

  switchJob(e) {
    const jobId = e.currentTarget.dataset.id
    const newTitle = e.currentTarget.dataset.title
    const oldTitle = (this.data.myAssignment && this.data.myAssignment.jobTitle) || ''
    modal.confirm({
      title: this.data.texts.switchJob,
      content: i18n.t('GRAB_SWITCH_CONFIRM', { old: oldTitle, new: newTitle }),
      success: (r) => {
        if (r.confirm) this.grab(e)
      }
    })
  },

  onGrabDisabled(e) {
    const reason = e.currentTarget.dataset.reason
    if (reason) wx.showToast({ title: reason, icon: 'none' })
  },

  openSwap(target, name, pairRejectCount) {
    if (!this.data.myAssignment) {
      wx.showToast({ title: i18n.t('GRAB_NEED_JOB_FIRST'), icon: 'none' })
      return
    }
    const remaining = Math.max(0, 3 - (pairRejectCount || 0))
    this.setData({
      swapModal: true,
      targetStudentNo: target || '',
      swapTargetName: name || '',
      swapReason: '',
      swapRemaining: remaining,
      swapRemainingText: i18n.t('GRAB_SWAP_REMAINING', { remaining })
    })
  },

  onSwapClick(e) {
    const { reason, target, name, pairRejectCount } = e.currentTarget.dataset
    if (reason) {
      modal.alert({ title: '', content: reason })
      return
    }
    this.openSwap(target, name, pairRejectCount)
  },

  closeSwap() {
    this.setData({ swapModal: false })
  },

  async openJobFlow(e) {
    const jobId = e.currentTarget.dataset.id
    const weekStart = wx.getStorageSync('dutyWeekStart')
    this.setData({ flowModal: true, flowLoading: true, flowError: false, flowData: null })
    try {
      const res = await wx.cloud.callFunction({ name: 'grab', data: { action: 'jobFlow', weekStart, jobId } })
      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg, icon: 'none' })
        this.setData({ flowLoading: false, flowError: true })
        return
      }
      const flowData = res.result.data
      flowData.currentHolderText = i18n.t('GRAB_JOB_FLOW_CURRENT_HOLDER', { holder: flowData.currentHolder })
      this.setData({ flowData, flowLoading: false })
    } catch (err) {
      console.error(err)
      wx.showToast({ title: this.data.texts.jobFlowLoadFail, icon: 'none' })
      this.setData({ flowLoading: false, flowError: true })
    }
  },

  closeFlowModal() {
    this.setData({ flowModal: false, flowData: null })
  },

  onFlowContentTap() {
    // 阻止冒泡
  },

  onSwapInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  async submitSwap() {
    subscribe.askSilent()
    const { targetStudentNo, swapReason } = this.data
    if (!targetStudentNo.trim() || !swapReason.trim()) {
      wx.showToast({ title: i18n.t('COMMON_FILL_REQUIRED'), icon: 'none' })
      return
    }
    const weekStart = wx.getStorageSync('dutyWeekStart')
    try {
      const res = await wx.cloud.callFunction({
        name: 'swap',
        data: { action: 'apply', weekStart, toStudentNo: targetStudentNo.trim(), reason: swapReason.trim() }
      })
      wx.showToast({ title: res.result.msg, icon: res.result.code === 0 ? 'success' : 'none' })
      this.closeSwap()
      if (res.result.code === 0) this.load()
    } catch (err) {
      wx.showToast({ title: i18n.t('GRAB_APPLY_FAIL'), icon: 'none' })
    }
  },

  async cancelSwap(e) {
    const id = e.currentTarget.dataset.id
    try {
      const res = await wx.cloud.callFunction({ name: 'swap', data: { action: 'cancel', requestId: id } })
      wx.showToast({ title: res.result.msg, icon: 'none' })
      this.load()
    } catch (err) {
      wx.showToast({ title: i18n.t('GRAB_CANCEL_FAIL'), icon: 'none' })
    }
  },

  respondSwap(e) {
    const id = e.currentTarget.dataset.id
    const action = e.currentTarget.dataset.action
    if (action === 'reject') {
      modal.confirm({
        title: this.data.texts.rejectReasonTitle,
        editable: true,
        success: async (r) => {
          if (!r.confirm) return
          if (!r.content || !r.content.trim()) {
            wx.showToast({ title: this.data.texts.rejectReasonRequired, icon: 'none' })
            return
          }
          const res = await wx.cloud.callFunction({
            name: 'swap',
            data: { action: 'respond', requestId: id, decision: 'reject', replyReason: r.content.trim() }
          })
          wx.showToast({ title: res.result.msg, icon: 'none' })
          this.load()
        }
      })
    } else {
      modal.confirm({
        title: i18n.t('GRAB_ACCEPT_CONFIRM_TITLE'),
        content: i18n.t('GRAB_ACCEPT_CONFIRM_CONTENT'),
        success: async (r) => {
          if (!r.confirm) return
          const res = await wx.cloud.callFunction({
            name: 'swap',
            data: { action: 'respond', requestId: id, decision: 'accept' }
          })
          wx.showToast({ title: res.result.msg, icon: 'none' })
          this.load()
        }
      })
    }
  }
})
