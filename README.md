# 出版动态智学

面向出版专业学生的行业官方新闻学习伴读器。将国家新闻出版署公开新闻串联为「原文阅读 → 结构化分析 → 课程映射 → 知识小测 → 学习报告」。这是独立课程项目，非官方平台。

## 已实现

- 国家新闻出版署「头条、要闻信息、通知公示、业务动态、地方工作」五个栏目的真实新闻同步，每 30 分钟检查一次，常规同步读取每栏最新一页；点击「补充更多历史新闻」按官网分页分批补充，每次每栏最多 3 页并保存进度，失败页面可重试。不是全站实时搜索，图片与视频栏目暂未接入。
- 新闻关键词检索覆盖本地标题、标签及已读取正文；支持专业分类、官方栏目、已生成材料筛选和分页。点击概念标签会清除其他筛选，避免旧筛选缩小结果。界面展示本地收录数量、最早收录日期和继续补充历史的入口。
- 来源、发布日期、官方原文链接及同步失败状态；失败时保留本地缓存。原文阅读标题栏可直接打开官方页面，正文保留官网 PDF 等附件链接，旧正文缓存自动补齐链接。
- 标题规则分类与阅读导读（明确标注非 AI）；仅在点击生成后调用大模型。
- AI 事件摘要、关键事实、概念拆解、逻辑链、课程知识映射、主体影响、事实/政策表述/教学推导/待验证辨析、课堂讨论题。
- 5 道单选题；答案仅保留服务端，提交后评分、错题解析、薄弱点与复习建议。
- 持久化新闻、正文、学习材料和测验报告；重复学习复用缓存；同条新闻同时生成时复用一个任务。
- 自选新闻支持「来源链接 → 读取标题和正文 → 预览核对 → 进入学习工作台」，保留来源链接；也支持手动粘贴正文及 Markdown 学习笔记下载。
- 链接读取不调用 AI；支持公开静态 HTML 新闻页面，登录、验证码、动态加载或限制抓取的页面需手动粘贴。预览有效期 15 分钟；未标注日期的页面不推测发布日期。服务端限制读取时长、页面大小、跳转次数，校验并固定公共 DNS 地址，拒绝内网链接。
- 自选新闻增加 PDF 文件上传：使用 PDF.js 在后端独立线程提取文字，按页预览后导入学习工作台；限制 10 MB、100 页、30000 字与 25 秒读取时长。支持文字型 PDF；无文字扫描件提示先做 OCR，部分无文字页列出页码提醒。原始文件不落盘，仅保存用户确认导入的正文；读取阶段不调用 AI。
- 移动端和桌面布局；学习记录按当前浏览器会话区分。

## 架构

```text
frontend/  Vue 3 + Vue Router + Vite
backend/   Node.js 24 + Express + Cheerio + SQLite
```

前后端通过 `/api` 通信。SQLite 用于便捷运行课程项目，数据保存在 `backend/data/publishing.sqlite`，无需预装 MySQL。Node.js 要求 24 或更高版本。AI 默认通过 DeepSeek 官方 Chat Completions 接口调用 `deepseek-flash`，也支持配置兼容接口。`AIHUBMIX_` 仅为沿用的环境变量名称。

## 本地启动

安装 Node.js 24+ 和 pnpm 11.25.0（`npm install -g pnpm@11.25.0`）。

首次设置：

```bash
cd backend
pnpm install --frozen-lockfile
cp .env.example .env
# 在 .env 中填写 AIHUBMIX_API_KEY；不填也能浏览新闻和原文
node scripts/set-password.js
# 必须设置访问密码后才能启动网站
cd ../frontend
pnpm install --frozen-lockfile
pnpm build
```

生产构建在本地运行：

```bash
cd backend
pnpm start
```

访问 http://127.0.0.1:8011 。保持该终端运行；停止服务后网址不可用。

前端开发：后端保持运行，在另一个终端执行：

```bash
cd frontend
pnpm dev
```

访问 http://127.0.0.1:5174 ，开发代理连接后端 8011。

Mac 可双击 `启动网站.command` 启动已安装依赖、已构建的网站。脚本读取新项目的 `backend/.env`，不再回退使用原项目或他人的密钥。其他电脑请创建自己的 `.env`。支持用 `AI_ENV_FILE` 显式指定配置文件、`PUBLISHING_PORT` 指定服务端口。

## Docker 部署

先复制 `backend/.env.example` 为 `backend/.env`，填写自己的模型密钥，并在 backend 运行 `node scripts/set-password.js` 设置访问密码，然后运行：

```bash
docker compose up -d --build
```

访问 `http://127.0.0.1:8011`。数据库保存在 `publishing_data` 数据卷。Docker 配置已提供，本次未执行 Docker 构建验证。源码仓库：https://github.com/shuningzhang03-create/publishing-news-study 。网站尚未公开部署。

此项目的 Node/SQLite 后端需在持久服务器或容器中运行，不能直接作为 GitHub Pages 静态站运行，也不是 Sites 的 Worker 部署格式。已加入统一访问密码；如需大规模开放，可另行增加个人账号与调用限额；当前会话 ID 用于本机学习记录区分，不是账号登录体系。

## AI 配置与行为

```dotenv
AIHUBMIX_API_KEY=在此填写自己的密钥
AIHUBMIX_BASE_URL=https://api.deepseek.com
AIHUBMIX_MODEL=deepseek-flash
```

- 密钥只在后端读取，不进入前端、Git 或压缩包。
- `ai_configured` 只代表密钥已填写，不代表有效、可达或有余额。
- 一次完整材料生成调用一次模型；正文最多分析前 18000 字，并在超长时提示截断。
- 网络错误、密钥错误、余额不足、限流及不完整输出会明确反馈；不会生成假 AI 材料。
- 官方同步限定国家新闻出版署栏目；自选链接支持经过公共地址校验的 HTTP/HTTPS 网页。不执行远程页面脚本。
- 课程映射是教学建议，不是教材原始目录；原文证据做精确字符串匹配，未匹配时标注待核验。
- 自选新闻为本地共享课程素材，会显示在新闻库中；不适合录入私人材料。

## 验证

```bash
cd backend
pnpm test
cd ../frontend
pnpm build
```

交付时验证：

- 五个文字新闻栏目同步及历史补充分页通过验证；已验证用户指定的地方工作新闻可被检索。
- 前端生产构建成功；桌面/移动页面、分类筛选、学习工作台通过浏览器检查。
- 15 项测试通过；含未登录接口拦截、正确/错误密码、退出登录、重试限流及隔离的模拟 AI 集成测试：生成、缓存复用、答案隐藏、服务端评分、会话记录隔离、外部 AI 失败反馈。
- 已切换到用户自己的 DeepSeek 官方接口，Key 鉴权成功；使用 `deepseek-flash` 对真实新闻成功生成结构化材料、3 个概念及 5 道测验题，并完成页面展示检查。原 AIHubMix 超时配置不再使用。模拟测试数据不会进入实际新闻库。

## 主要接口

| 接口 | 用途 |
| --- | --- |
| `GET /api/status` | 同步情况、数量、模型是否配置 |
| `GET /api/news` | 新闻检索与分页 |
| `POST /api/sync` | 手动同步（60 秒内复用上次结果） |
| `GET /api/news/:id` | 新闻详情、导读和缓存材料 |
| `POST /api/news/:id/content` | 读取并缓存官方正文 |
| `POST /api/news/:id/learn` | 创建学习材料生成任务或返回缓存 |
| `GET /api/jobs/:id` | 读取异步任务状态 |
| `POST /api/custom` | 自选新闻入库 |
| `POST /api/quiz/:id` | 依据服务端答案评分 |
| `GET /api/reports` | 当前学习会话的历史报告 |

## 上传 GitHub

提交源码、锁文件、`.env.example`、README 和部署配置即可。`.gitignore` 已排除 `.env`、数据库、依赖、构建产物和日志。不要把原项目含密钥的 `.env` 一并上传。


## 统一访问密码与公开部署

网站必须配置 `AUTH_PASSWORD_HASH` 才会启动。访问根页面或深层链接时，未登录用户会被引导到 `/login`；除健康检查与登录/退出接口外，所有 API、前端文件、PDF 上传和 AI 调用都由服务端检查会话。密码以随机盐加 scrypt 哈希存储，仅放在私密环境变量中。会话保存在 SQLite，Cookie 使用 HttpOnly、SameSite=Strict，12 小时过期；退出立即失效；更换密码哈希并重启后，旧会话失效。每 IP 15 分钟最多 5 次失败尝试，进程全局每 15 分钟最多 100 次尝试。当前适合单实例小规模课程展示，统一密码不是个人账号体系。

GitHub 仓库地址和网站访问网址彼此独立。仓库公开也可以保留网站的访问密码，但公开源码不应包含访问密码、密码哈希、API Key、用户数据库或 `.env`。当前 `.gitignore` 和源码包已排除这些数据。GitHub Pages 是静态托管，不能独立运行本项目的 Node.js、SQLite 和后端鉴权。

公开部署可选支持 Docker 的 Web Service，例如 Render：

1. 在自己的 GitHub 账号新建仓库，上传本项目源码；需要向老师提交的就是该仓库地址：https://github.com/shuningzhang03-create/publishing-news-study。
2. 在部署平台新建 Web Service，连接该仓库，选择 Docker，使用根目录 Dockerfile。平台应提供 HTTPS。不要选择 Static Site。
3. 在平台的私密环境变量界面设置 `AIHUBMIX_API_KEY`、`AIHUBMIX_BASE_URL=https://api.deepseek.com`、`AIHUBMIX_MODEL=deepseek-flash` 和本地 `.env` 中的 `AUTH_PASSWORD_HASH` 值。不要把 `.env` 上传到仓库。
4. 设置 `NODE_ENV=production`、`COOKIE_SECURE=true`、`HOST=0.0.0.0`、`DATA_DIR=/app/backend/data`。平台的 `PORT` 优先于 `PUBLISHING_PORT`。如果平台明确使用一个受信反向代理，配置 `TRUST_PROXY=1`；不要让不受信客户端直连该代理后的应用端口。
5. 添加持久化磁盘，挂载 `/app/backend/data`，以保存 SQLite 新闻、学习报告和登录会话。挂载目录需允许容器 node 用户写入。Render 的持久化磁盘需要付费服务；费用和套餐以平台为准，确认后再创建。
6. 健康检查路径为 `/api/health`，只返回服务是否在线。部署完成后先在未登录浏览器验证登录页、API 的 401 响应，再使用访问密码进入网站验证 AI 调用与 PDF。

当前 `compose.yaml` 是本机 HTTP 验证配置，仅绑定 127.0.0.1；不应原样当作公网配置。公开环境必须经 HTTPS 访问，并开启 Secure Cookie。已知统一密码的人仍可调用 AI 消耗站主额度；访问密码不是消费预算或独立用户配额。

官方参考：
- https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
- https://render.com/docs/web-services
- https://render.com/docs/disks
- https://render.com/docs/configure-environment-variables
