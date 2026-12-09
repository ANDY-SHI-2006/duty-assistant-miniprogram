const i18n = require('../utils/i18n.js')
const subscribe = require('../utils/subscribe.js')

function buildList() {
  return [
    { pagePath: '/pages/status/status', text: i18n.t('TAB_STATUS'), icon: '📊' },
    { pagePath: '/pages/grab/grab', text: i18n.t('TAB_GRAB'), icon: '🙋' },
    { pagePath: '/pages/duty/duty', text: i18n.t('TAB_DUTY'), icon: '📷' },
    { pagePath: '/pages/messages/messages', text: i18n.t('TAB_MESSAGES'), icon: '🔔' }
    // 聊天 tab 已于 1.0.4 移除（微信平台个人主体类目限制）；pages/chat 源码保留，恢复时把下行加回：
    // { pagePath: '/pages/chat/chat', text: i18n.t('TAB_CHAT'), icon: '💬' }
  ]
}

Component({
  data: {
    selected: 0,
    badge: 0,
    chatBadge: 0,
    list: buildList()
  },

  lifetimes: {
    attached() {
      this.setData({ list: buildList() })
    }
  },

  pageLifetimes: {
    show() {
      this.refresh()
    }
  },

  methods: {
    refresh() {
      this.setData({ list: buildList() })
    },

    switchTab(e) {
      const url = e.currentTarget.dataset.path
      const index = e.currentTarget.dataset.index
      // 每次切换 tab 静默补一次订阅推送额度（节流：每人每天最多弹 1 次）
      subscribe.askSilent()
      wx.switchTab({ url })
      this.setData({ selected: index })
    }
  }
})
