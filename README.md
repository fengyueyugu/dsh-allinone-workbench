# All-in-One Workbench for DeepSeek Harness (`dsh-allinone-workbench`)

> **树外解耦、零 Fork、抗上游升级**的 DeepSeek Harness 多模型统一工作台插件 + 本地控制面。  
> 将 **9 大可执行模型引擎**（DeepSeek API Key / 账号 · Apple Silicon oMLX · OpenAI Codex · AWS Kiro · Claude Code · Tencent WorkBuddy / CodeBuddy · OpenCode · Cognition Devin）的**实时配额监测、全平台 Token 大屏、模型白名单与鉴权管理、全模态在线测速实验室、跨 CLI 工作目录自动对齐、模块化全局 Harness 规则**融为一体；对 **Antigravity** 严格采取**纯本地只读统计**策略（仅读取本地 transcript 日志与手工配额台账，**零 `agy` 子进程调用、零 `~/.gemini/projects.json` 写入**，杜绝第三方宿主触发 ToS 风控风险）。

---

## 核心特性

### 1. 浅色毛玻璃一体化工作台（5 大核心视图）
- **配额总览**：实时探测各订阅平台与本机 oMLX 状态，内置「反浪费紧迫度评分」与多窗口环形进度条，自动推荐最应优先消耗的平台；在 DSH 对话框模型菜单中内置 `View Usage` 快捷悬浮卡。
- **Token 大屏**：自动聚合本机 DeepSeek Harness、Antigravity（纯本地 transcript 只读解析）、Codex、Kiro 与 oMLX 的真实 Token 消耗、每日堆叠趋势、平台占比环形图、缓存命中率与模型消耗排行榜。
- **模型管理（平台开关 · 账号鉴权 · 白名单 · 全模态在线测试 · 扩展镜像）**：
  - **总开关级联控制**：单个平台关闭后，自动从配额卡片、Token 统计、目录映射及 DSH 模型下拉列表中联动隐藏；随时重新开启即刻恢复。
  - **全 9 引擎登录状态与 API Key 热配置**：切换引擎自动检测本机登录状态，支持一键拉起官方浏览器 OAuth 登录（返回窗口自动刷新状态），以及对支持 API Key 的引擎直接热更新本机官方配置文件（`0600` 权限，界面与日志永不明文回显）。
  - **平台扩展只读镜像**：实时读取对应平台本机已安装的 `Plugins`、`Skills` 与 `MCP Servers`。
- **项目目录配置**：自动扫描 DSH Workspaces 与 Codex / Kiro 本地项目，精确同目录自动绑定，支持手动覆盖与一键重新对齐。
- **Harness 规则**：遵循 `agentsmd/agents.md` 渐进式披露规范的模块化 `AGENTS.md` 编辑器（5 个可独立启停常驻模块 + 2 份按需加载规范模板），一键编译并同步至多端 AI CLI。

### 2. 全模态模型测试侧滑实验室（固定面板 · Markdown 富文本渲染 · 动态 `tok/s`）
点击「模型管理」中任意已启用模型的测试按钮，即可打开**固定侧滑测试页**（不会因划词选字、拖动滚动条或中文输入法按 `Esc` 而误关闭），按模型能力自动匹配专属测试体验：

| 模型能力类型 | 自动识别示例 | 专属测试体验 |
| :--- | :--- | :--- |
| **OCR 识图** | `GLM-OCR`、`PaddleOCR-VL` | 支持拖拽 / 点击上传 / **`Cmd + V` 粘贴截图** / **一键生成内置中文+表格 OCR 样图**，流式 Markdown 输出 + `tok/s` |
| **多模态问答 · 识图** | `Qwen3.8`、`DeepSeek-V4.1-Flash`、`Gemini`、`GPT`、`Claude` | 支持 **「💬 文本问答 / 环境自检」↔「🖼️ 上传图片识图」** 双模式一键切换 |
| **文本问答 · 推理** | 各类纯文本 / 推理模型 | 工作目录 (`cwd`) 与思考强度 (`effort`) 选择、内置版本/目录自检话术模板、可折叠思考过程、实时 `tok/s` 折线图 |
| **生图模型** | `gpt-image`、`Flux`、`SDXL`、`Qwen-Image` | 分辨率与画质选择、画面提示词模板、成图预览与原图下载 |
| **语音合成 TTS** | `Kokoro`、`CosyVoice`、`Fish-Speech` 等 | 自动读取可用音色、语速滑块、播报文本模板、内嵌 `<audio>` 播放器与音频下载 |
| **语音识别 ASR** | `Whisper`、`SenseVoice`、`Paraformer` 等 | 音频文件上传（MP3/WAV/M4A/FLAC/OGG/WebM）+ 语种选择 + 转写文本与字/秒统计 |
| **向量 Embedding** | `Qwen3-Embedding`、`BGE`、`Nomic-Embed` | 双文本实时计算余弦相似度进度条、向量维度（如 `4096-D`）、L2 范数与前 8 维预览 |

> 所有文本/识图/转写回答均内置零依赖、防 XSS 的 **Markdown 富文本渲染器**（支持标题、表格、代码块、列表、引用与安全链接），并提供「查看原始文本 / Markdown 渲染」一键切换。

---

## 环境要求

- **DeepSeek Harness (`dsh`)**（已在 `0.2.2-rc.5` 实测验证；支持桌面端与 `dsh web`）
- **Node.js >= 20**（零外部 npm 依赖，纯 Node 原生标准库运行）
- **可选本地模型与官方 CLI**（按需安装，未安装的引擎可在「模型管理」中直接关闭）：
  - `oMLX`（自动读取 `~/.omlx/settings.json` 中的端口与 API Key，或通过 `OMLX_BASE_URL` 覆盖）
  - `codex`（OpenAI Codex CLI）、`kiro-cli`（AWS Kiro CLI）、`claude`（Claude Code CLI）、`codebuddy`（WorkBuddy / CodeBuddy CLI）、`opencode`（OpenCode CLI）、`devin`（Devin CLI）
  - `codexbar`（可选，用于实时读取 Codex / Kiro 订阅余量）
  - **关于 Antigravity**：为严格遵守 Google Antigravity ToS（Clause 6）避免第三方宿主调用风险，本插件**绝不调用 `agy` CLI 或修改 `~/.gemini/projects.json`**，仅在「Token 大屏」与「配额总览」提供纯本地只读统计；日常使用 Gemini / Antigravity 模型请直接使用官方 Antigravity 客户端。

---

## 一键安装（开箱即用）

```bash
# 1. 克隆仓库
git clone https://github.com/fengyueyugu/dsh-allinone-workbench.git
cd dsh-allinone-workbench

# 2. 执行一键树外安装（自动备份原配置，将插件软链至 ~/.dsh/profiles/{desktop,web} 并执行自检）
./scripts/install.sh

# （可选）若同时希望同步模块化全局 AGENTS.md 与 Skills 至各 AI CLI：
# ./scripts/install.sh --sync-harness
```

安装完成后，**完全退出（`Cmd + Q`）并重新打开 DeepSeek Harness**（或执行 `dsh web`），即可在右上角看到 `Workbench` 悬浮胶囊并进入全功能工作台。

- 嵌入式 Hub 随 DeepSeek Harness 生命周期自动启停（退出 DSH 自动释放 `127.0.0.1:4310`，零僵尸进程）。
- 若需独立浏览器访问，也可直接打开 `http://127.0.0.1:4310` 或使用 `./scripts/workbench-ctl.sh start`。

---

## 目录结构

```text
dsh-allinone-workbench/
├── adapters/
│   ├── allinone-workbench/          # DeepSeek Harness 统一插件（host + client + LlmAdapter）
│   │   ├── index.js                 # DSH 宿主插件入口（动态白名单过滤 + 嵌入式 Hub + CLI LlmAdapter）
│   │   ├── client.js                # 浅色毛玻璃工作台 UI + 全模态测试侧滑 + Markdown 渲染器
│   │   ├── catalog.js               # 全 9 引擎模型目录与模态自动发现
│   │   ├── cli-runners.js           # 官方 CLI 流式调用器与 DSH Token 计量归一化
│   │   ├── context-bridge.js        # 跨模型会话上下文桥接与本地 oMLX 摘要压缩
│   │   ├── cordis.patch.yml         # DSH Cordis 声明式注册补丁
│   │   └── smoke-test.cjs           # 端到端自动化契约与安全回归自检
│   └── aionui-workbench-ext/        # 可选：AionUi 树外扩展桥接
├── server/                          # 零依赖 Node.js 控制面与引擎层
│   ├── web-server.mjs               # 本地 HTTP / SSE 控制面（仅监听 127.0.0.1）
│   ├── ui.html                      # 独立零外链 Web 控制面（与 DSH 插件功能完全对齐）
│   ├── agent-bridge.mjs             # 全引擎直连与多模态（Chat/OCR/Vision/Image/TTS/ASR/Embedding）测试桥
│   ├── project-map-engine.mjs       # 全 9 引擎登录鉴权检测、浏览器登录拉起、API Key 安全写入与目录映射
│   ├── quota-engine.mjs             # 多平台配额探测（oMLX / CodexBar / DSH cost-meter）与紧迫度算法
│   ├── model-whitelist-engine.mjs   # 平台总开关与模型白名单持久化引擎
│   ├── token-analytics-engine.mjs   # 跨平台本地 Token 消耗日志聚合分析
│   ├── platform-extensions-engine.mjs # 只读跨平台 Plugins / Skills / MCP 镜像检查器
│   ├── harness-modules-engine.mjs   # 模块化 AGENTS.md 编译与预算管理引擎
│   └── mcp-server.mjs               # 共享 stdio MCP Server（workbench-hub）
├── harness/                         # 模块化全局规则模板与 Skills（运行时状态/日志已 gitignore）
│   ├── AGENTS.md
│   ├── modules/                     # 5 个跨项目精简规则模块
│   ├── references/                  # 2 份渐进式按需加载文档规范
│   ├── skills/                      # 共享工作流 Skills
│   ├── quota/subscriptions.example.json # 脱敏配额台账模板（首次启动自动生成本地 subscriptions.json）
│   └── sync-harness.mjs             # 全端规则与 Skills 软链同步脚本
└── scripts/
    ├── install.sh                   # 一键跨机安装与自动探测脚本
    ├── uninstall.sh                 # 一键干净卸载脚本
    ├── dsh-safe-upgrade.sh          # DSH 升级前金丝雀配置组合验证 + 冒烟测试
    └── workbench-ctl.sh             # 独立后台服务启停 / 状态 / launchd 管理
```

---

## 安全与隐私承诺

1. **零密钥入库、零明文回显**：所有 API Key 与登录态仅保存在对应官方工具本机配置文件（如 `~/.dsh/.credentials.yaml`、`~/.omlx/settings.json`、`~/.claude/settings.json`，权限 `0600`）；所有后端 API 仅返回脱敏掩码（如 `sk-••••1234`），仓库严格忽略 `harness/state/`、`harness/logs/` 与本地 `subscriptions.json`。
2. **零 OAuth 反代、零账号转售**：全部第三方订阅模型均直接调用本机已登录的官方 CLI / App 通道，严格遵守各厂商合规边界。
3. **纯本机回环通信**：本地控制面严格绑定 `127.0.0.1`，不对外暴露端口，无任何第三方 CDN 或遥测上报。

---

## 常用运维与卸载

```bash
# 升级 DeepSeek Harness 前执行金丝雀冒烟检查（验证零破坏性变更）
./scripts/dsh-safe-upgrade.sh canary

# 独立运行自动化契约自检
node ./adapters/allinone-workbench/smoke-test.cjs

# 卸载插件（不删除任何用户数据或其他 DSH 插件）
./scripts/uninstall.sh
```

## License

[MIT](./LICENSE)
