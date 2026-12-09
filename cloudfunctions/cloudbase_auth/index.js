// 环境共享必需的身份鉴权函数（微信官方约定，部署在资源方环境）。
// 呆塔鹅小程序作为共享方调用 cloud.init() 时会先执行此函数。
// 它不改动值日生系统任何数据；若环境中已存在同名函数，请勿覆盖，直接复用即可。
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()

  console.log(event)
  console.log(wxContext)
  // 跨账号调用时，来源方小程序 AppID / 用户 OpenID / UnionID：
  // wxContext.FROM_APPID / wxContext.FROM_OPENID / wxContext.FROM_UNIONID

  return {
    errCode: 0,
    errMsg: '',
    auth: JSON.stringify({})
  }
}
