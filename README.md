# Duty Assistant Mini Program · H4值日助手

面向书院公共厨房值日管理的微信小程序。通过周序号、值日生号和管理员邀请码组织每周值日流程，覆盖抢选、互换、自动分配、拍照打卡、审批、消息通知与数据清理。

A WeChat Mini Program for managing weekly kitchen-duty work: student identity binding, job grabbing and swapping, automatic assignment, photo check-ins, admin review, notifications, and scheduled data cleanup.

## 核心功能

- **身份与权限**：周序号 + 值日生号登录，首次登录绑定微信；管理员邀请码限时兑换。
- **抢选与互换**：按周时间窗口开放抢选；互换需对方同意，并处理进行中申请与拒绝次数限制。
- **自动分配**：周三 00:05 定时分配未抢选学生，补做阶段提供兜底分配。
- **打卡与审批**：按检查点上传照片，支持撤回、打回理由和版本历史。
- **消息通知**：应用内消息中心，支持按接收人语言生成内容；可配置微信订阅消息。
- **管理后台**：名单、工作、检查点、审批、管理员、周总结、日志、反馈与推送额度管理。
- **中英双语**：前端界面、云函数提示与通知内容支持中文和英文。
- **自动清理**：每周清理超过 12 周的打卡记录、照片与聊天图片，保留文字消息。

## 项目结构

```text
.
├── miniprogram/              # 小程序前端
│   ├── pages/               # 登录、状态、抢选、值日、消息、后台等页面
│   ├── custom-tab-bar/      # 自定义底部导航
│   └── utils/               # 国际化、弹窗、订阅消息等工具
├── cloudfunctions/          # 云开发云函数
│   ├── login/               # 获取用户身份
│   ├── auth/                # 登录验证与管理员邀请码
│   ├── grab/                # 抢选与自动分配
│   ├── swap/                # 工作互换
│   ├── submit/              # 打卡提交与撤回
│   ├── admin/               # 管理后台与 AI 翻译
│   ├── notify/              # 消息、订阅推送与定时任务
│   └── goose_*/             # 同一云环境中的活动管理模块
└── project.config.json
```

## 部署准备

1. 注册微信小程序并开通云开发。
2. 将 `project.config.json` 中的 `appid` 替换为你的小程序 AppID。
3. 将 `miniprogram/app.js` 中的 `CLOUD_ENV` 替换为你的云开发环境 ID。
4. 在微信开发者工具中导入本目录，并部署所需云函数。
5. 按实际业务初始化数据库集合、工作、检查点和管理员数据。

## 可选配置

### 微信订阅消息

申请订阅消息模板后，分别配置：

- `miniprogram/utils/config.js` 中的 `SUBSCRIBE_TMPL_ID`
- `cloudfunctions/notify/index.js` 中的 `SUBSCRIPTION_TMPL_ID`

默认留空，不影响应用内消息中心。`cloudfunctions/notify/config.json` 包含周序号生成、自动分配和用量日报的定时触发器；部署后请在云开发控制台确认触发器已启用。

### DeepSeek AI 翻译

管理后台的工作/检查点翻译使用 DeepSeek API。请在 `admin` 云函数的环境变量中配置：

```text
DEEPSEEK_API_KEY=你的密钥
```

不要把真实密钥写入源码或提交到仓库。

## 安全说明

本仓库是脱敏发布副本：

- 不包含真实环境 ID、AppID、API 密钥、订阅模板 ID。
- 不包含学生名单、openid、手机号、邀请码、发票或生产数据库内容。
- 不包含带个人信息的测试截图和内部历史材料。
- 部署前请按实际安全需求检查数据库权限与云函数校验。

## English Summary

This repository contains a sanitized source release of a WeChat Mini Program used for weekly duty management. It provides student and admin workflows, job grabbing/swapping, automatic assignment, photo submissions with versioned reviews, bilingual UI and notifications, feedback management, push-quota tracking, and scheduled retention cleanup.

To deploy, replace the AppID and cloud environment placeholders, deploy the cloud functions, initialize your own data, and optionally configure WeChat subscription messages and the DeepSeek API key through environment variables. No production data or personal information is included.
