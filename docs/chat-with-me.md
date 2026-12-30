# Chat with me 上线与使用

访问 [本地预约页](http://localhost/ai) 和 [预约管理](http://localhost/ai/bookings)。沿用原有账号、站主密码和 `blog-data` 卷。访客可查看主题和时段，登录读者账号后提交申请。读者只能查看自己的预约、发起取消、在确认后的预约中私聊。发布内容和审核权限仍只属于 `owner`。

## 先试用免费版

已有 `BLOG_OWNER_PASSWORD` 时无需增加环境变量。默认线上一对一，每次 30 分钟，允许访客提议时间，由站主审核。默认不发邮件、不收费、不调用外部日历、会议或 AI 服务。

在仓库根目录执行以下命令，保留原来的 `.env` 和数据卷。

```sh
git switch feature/travel-map-accounts
git pull --ff-only
docker compose up -d --build --no-deps web
docker compose restart nginx
```

1. 在普通窗口用 `owner` 登录，打开「与我聊天」，可以发布时段。关闭「允许访客提议其他时间」后，只能选择已发布的时段。关闭「接收新申请」不会取消已有预约。
2. 在无痕窗口打开同一地址。选择主题、日期、时间和交流语言，再登录或注册一个读者账号。账号密码至少 10 位。提交申请后，详情页会显示截止时间。
3. 回到普通窗口，点击「管理预约」，选择申请，写回复并确认或拒绝。已有视频会议时可粘贴 HTTPS 加入链接，支持 Zoom、Google Meet、Teams 和 Jitsi。请勿粘贴主持人专用链接。
4. 确认后双方可从账号菜单进入预约、下载私密日历事件、发消息或加入会议。未开通视频服务时直接在页面私聊。站主可在约定结束时间后关闭私聊。尚未开始时，任何一方都可以取消。改期时取消原预约，再提交新的时间。

## 时间与数据

- 时间按用户设备时区显示，设备不在柏林时区时也显示柏林时间。可选择 2 小时后至 90 天内的时间，按 UTC 半小时对齐。每个读者滚动 24 小时内最多申请 3 次，未决申请也计入上限。
- 时段提交后立即保留。24 小时后或距开始 1 小时时，以较早者为准，未审核的申请自动过期。取消、拒绝和过期后，仍在可选范围内的已发布时段重新开放。要下架该时段可在管理页撤下。
- 交流限于倾听、个人经历和一般知识。不要收集病历、证件、账号、资金或其他敏感资料。请在开放服务前确认网站的服务介绍、隐私说明和收费条款适合实际业务。
- 本地 SQLite 保存预约、可选通知邮箱、留言、聊天和任务状态。访问由登录会话控制。数据库与备份内的文字未经端到端加密，请限制宿主机和备份访问。没有录音、转写或自动专业意见功能。
- 预约开始 24 小时后自动结束。结束、取消、拒绝或过期的本地记录通常在预约日期 30 天后连同聊天清除。未处理的退款或外部任务可延迟清理。备份、已下载的文件及第三方记录分别管理。
- 使用长期运行的 Next.js Node 服务和持久化数据卷。后台每 30 秒检查过期和未完成任务。切勿执行会删除数据卷的 `docker compose down -v`。升级前请先备份。

## 选配外部服务

按需在仓库根目录的 `.env` 增加对应变量。已有变量请原地修改，不要重复添加。生产站点使用 HTTPS。密钥只放在服务器，使用单引号包裹，不要提交、截图或写入客户端。每次更改后运行 `docker compose up -d --no-deps --force-recreate web` 并重启 Nginx。在站主的「外部服务配置」核对开关。显示「已配置」只代表必需变量齐全，仍需按下方流程实际验证。

### Google Calendar

在 Google Cloud 启用 Calendar API，创建 OAuth 客户端，使用站主账号走一次离线授权，获取可刷新的令牌。需要查询忙闲和管理事件的权限，例如 `https://www.googleapis.com/auth/calendar.events.freebusy` 和 `https://www.googleapis.com/auth/calendar.events`。使用可写的日历。

- `CHAT_GOOGLE_CLIENT_ID`
- `CHAT_GOOGLE_CLIENT_SECRET`
- `CHAT_GOOGLE_REFRESH_TOKEN`
- `CHAT_GOOGLE_CALENDAR` 可留空，默认 `primary`。使用其他日历时填写日历 ID。

发布时段和批准申请会检查该日历的忙闲。无法核实或已有安排时拒绝操作。确认后创建私密事件，取消后删除系统创建的事件。付费预约在成功收款后才写入，付款等待期间请保留该时段。日历中的手动修改不会同步回网站。事件不包含留言、邮箱或聊天。

参考 [离线授权](https://developers.google.com/identity/protocols/oauth2/web-server)、[忙闲查询](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) 和 [创建事件](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)。

### Zoom

在 Zoom Marketplace 创建并启用 Server-to-Server OAuth 应用，允许创建和删除会议。细粒度权限为 `meeting:write:meeting:admin` 与 `meeting:delete:meeting:admin`。

- `CHAT_ZOOM_ACCOUNT_ID`
- `CHAT_ZOOM_CLIENT_ID`
- `CHAT_ZOOM_CLIENT_SECRET`
- `CHAT_ZOOM_HOST` 填写主持人的 Zoom 用户 ID 或邮箱。

批准时留空会议链接，预约确认后自动建会，启用等候室并关闭自动录制。主持人登录对应 Zoom 账号启动会议。网站只存会议 ID 和参会链接。自动创建的会议在取消时删除，手动粘贴的会议请另行维护。

参考 [Zoom 服务端授权](https://developers.zoom.us/docs/internal-apps/s2s-oauth/) 和 [权限列表](https://developers.zoom.us/docs/integrations/oauth-scopes-granular/)。

### Resend 邮件

- `CHAT_SITE_URL='https://yunlongliu.tech'` 填写实际的公开 HTTPS 站点，仅包含协议和主机。
- `CHAT_RESEND_KEY` 填写发送邮件的 API Key。
- `CHAT_EMAIL_FROM` 使用 Resend 已验证域名的发件地址。
- `CHAT_OWNER_EMAIL` 选填。填写后接收新申请和状态变更通知。

读者仅在提交时自愿留下邮箱后接收审核与后续状态通知。邮件只给出预约时间和需要登录的详情链接。请用自己控制的测试邮箱检查两端收件和登录跳转。

参考 [Resend 发送接口](https://resend.com/docs/api-reference/emails/send-email)。

### Stripe 付款和退款

先在 Stripe 测试环境配置。设置接收完整对象的 Webhook，地址为 `https://yunlongliu.tech/api/conversations/webhook`，主机名替换为实际站点。订阅以下事件。

- `checkout.session.completed`
- `checkout.session.expired`
- `checkout.session.async_payment_succeeded`
- `refund.updated`
- `refund.failed`

在同一环境配置下列变量。

- `CHAT_SITE_URL` 同邮件配置。
- `CHAT_STRIPE_SECRET` 使用服务端密钥。
- `CHAT_STRIPE_WEBHOOK_SECRET` 使用对应端点的签名密钥。
- `CHAT_PRICE_CENTS` 使用欧分整数，留空或 0 表示免费。测试时例如 `2500` 表示 25 欧元。设置正价后，未配置完整或金额超出 100 至 99999999 欧分的范围会停接新单。

价格随申请保存。批准后访客有 60 分钟使用 Stripe Checkout 付款。网站仅在验证支付状态、金额、货币和预约编号后确认。浏览器跳转不能代替付款凭据。若跳转回来仍显示待付款，可点击核对状态。开始前取消已支付的预约会发起全额退款。过期或取消后收到的付款也会发起全额退款。

先用测试付款走通一次确认、取消、退款，核实支付后台和网站状态一致。正式启用时换成正式环境同组密钥与端点。切回免费时保留密钥和 Webhook，直到旧预约及退款处理完毕。

参考 [Checkout 付款确认](https://docs.stripe.com/checkout/fulfillment)、[Webhook 签名](https://docs.stripe.com/webhooks/signature) 和 [退款](https://docs.stripe.com/api/refunds/create)。

### Gemini 会前摘要

配置 `CHAT_GEMINI_KEY` 和 `CHAT_GEMINI_MODEL`，模型名使用支持 generateContent 的模型 ID，不带 `models/` 前缀。此处独立于求职信服务。

仅在访客填写留言并主动勾选许可后，才将这段留言交给 Google Gemini，生成仅站主可见的中文会前摘要和一个澄清问题。用户名、邮箱和私聊记录不作为输入。请核对生成内容。关闭后不会为新申请提供摘要选项。

参考 [Gemini API](https://ai.google.dev/api/generate-content)。

## 排查与回归

站主在管理列表可见需要处理的失败任务。进入详情检查服务凭据及供应商控制台后重试。大部分任务会自动尝试 3 次。Zoom 建会遇到不明确的失败时先人工核实，已有会议就补填加入链接，避免重复建会。退款异常需在 Stripe 核实退款状态，已失败的退款不会自动重复发起。访问日志、数据库和备份均应限制访问，排错时不要分享环境变量。

使用 Node 24 和仓库指定的 pnpm 版本执行以下命令。测试自动启动独立生产服务器，使用临时数据库和离线模拟的外部服务，不会向真实访客发信或扣款。

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm build
pnpm typecheck
pnpm --filter web exec node --test tests/travel.test.mjs tests/conversations.test.mjs
```
