# THUP.AI MCP — 面向 AI 编程助手的 2K/4K 档案级照片修复服务

**一键把 Antigravity（AGY）、Claude Code、Cursor、Codex、DeepSeek Harness（DSH）或任意 MCP 客户端接入 [THUP.AI](https://thup.ai) 快速修复模式——直连站内 THUP PureFrame（4.2 MP 零缩放蠕虫纹抑制）与 2D FFT 去网点生产管线，附带零服务端大模型费用的客户端多轮弹窗问答与零账号离线检图。**

<p align="left">
  <img src="./docs/media/icons/agy.svg" alt="Antigravity (AGY)" height="30" />
  <img src="./docs/media/icons/claude-code.svg" alt="Claude Code" height="30" />
  <img src="./docs/media/icons/cursor.svg" alt="Cursor" height="30" />
  <img src="./docs/media/icons/codex.svg" alt="Codex" height="30" />
  <img src="./docs/media/icons/dsh.svg" alt="DSH (DeepSeek)" height="30" />
  <img src="./docs/media/icons/mcp.svg" alt="MCP Standard" height="30" />
</p>

[English](./README.md) · [简体中文](./README.zh-CN.md) · [在线工作台](https://thup.ai/zh) · [4K 修复案例馆](https://thup.ai/zh/gallery) · [生成 API 密钥](https://thup.ai/zh/dashboard/settings) · [llms.txt](https://thup.ai/llms.txt)

![THUP.AI MCP 终端交互演示 — 客户端多选弹窗、精准报价与港口合影内嵌对比滑块](./docs/media/demo-mcp-workflow.webp)

### 1:1 原尺寸局部清晰度实拍对照 *（点击可放大查看原像素）*

[![THUP.AI 快速修复 1:1 原尺寸局部细节对照 — 港口边的一家四口](./docs/media/harbor-family-1to1-detail.webp)](https://thup.ai/zh/gallery/harbor-family-portrait)

---

## 客户端原生多轮弹窗问答 + 修复后即刻滑动对比（服务端 LLM 零成本）

`@thup-ai/mcp` 不消耗 THUP.AI 服务端额外的大模型分析费用，直接复用你所在编程助手自带的多模态模型完成 **1–3 轮自适应可点选问答**，并在出图后自动给出**完整比例的交互式前后对比**：

1. **本地零成本检图（`thup_inspect_photo`）**：零依赖离线解析 JPEG/PNG/WebP 分辨率与体积上限，返回与分辨率匹配的 `clientGuidedInterview` 问题蓝图（无需账号、0 积分）。
2. **宿主客户端原生弹窗点选**：你的客户端 Agent 自己看图，调用宿主原生交互组件弹出可点击选项（**Antigravity / AGY** 的 `ask_question`、**Claude Code** 的 `AskUserQuestion`、**Cursor / DSH** 的原生选单，或纯 CLI 编号选择）——明确时 1–2 轮即收敛；若你一句话已说清需求则直接跳过提问进入报价。
3. **先报价后扣费（`thup_quote_restore` -> `thup_start_restore`）**：原图字节从磁盘直传 `https://api.thup.ai`（不把图片转 Base64 塞爆大模型 Token），展示精确积分（1K/2K 为 `2 积分`、4K 为 `4 积分`），仅在你明确确认（`userConfirmedCost: true`）后才会扣费执行。
4. **修复完成即刻滑动对比（`thup_get_restore_result`）**：
   - **纯本地单文件对比页（`*-compare.html`）**：自动生成在修复图同目录，零依赖、不写冗余 Base64，完整保持原图比例，支持拖动滑块、并排对比、按住看原图与 `2x`/`4x` 放大（AGY、Claude Code、Cursor、Codex、DSH 全终端通用）。
   - **对话内嵌 MCP App 滑块（`ui://thup-ai/compare-preview.html`）**：在支持 MCP Apps 的宿主（如 **Antigravity / AGY**、Claude Desktop）中直接于聊天窗口内渲染可拖动滑块，由会话隔离的 `thup_app_load_compare_images` 专供 UI 读取，**不消耗大模型图片 Token**。

---

## 实时效果演示

通过 `@thup-ai/mcp` 发起的每一次快速修复，全部直接运行在 **[THUP.AI](https://thup.ai)** 生产影像管线上：

| THUP PureFrame 4.2 MP — 消除 4K 蠕虫纹（`-56.9%`） | 纯 TS 2D FFT 频域去网点 — 丝绸压纹相纸（耗时 `-28%`） |
| :---: | :---: |
| [![THUP PureFrame 1:1 4K 滑动对比](./docs/media/demo-pureframe-wipe.webp)](https://thup.ai/zh/gallery/newborn-welcome-1950) | [![2D FFT 去网点 4K 滑动对比](./docs/media/demo-fft-descreen.webp)](https://thup.ai/zh/gallery) |
| **单图整场 3D 摄像机环绕** *（网页工作台）* | **客户端多轮弹窗 + 港口合影内嵌对比滑块** |
| [![单图整场 3D 摄像机环绕演示](./docs/media/demo-3d-orbit.webp)](https://thup.ai/zh) | [![MCP 交互式快速修复与滑块对比演示](./docs/media/demo-mcp-workflow.webp)](https://thup.ai/zh/gallery/harbor-family-portrait) |

---

## 开源免费 vs. 云端托管边界

无需自建 Cloudflare Worker，无需跑 Docker，无需配置任何上游模型密钥：

| 能力层 | 账号 / 积分 | 运行位置 | 功能说明 |
| :--- | :--- | :--- | :--- |
| **`thup_inspect_photo` + `clientGuidedInterview`** | **永久免费（零账号、`$0` LLM）** | 100% 本地离线 | 零依赖解析本地 JPEG/PNG/WebP 分辨率与 `<= 10 MB` 限制，输出 2K/4K + PureFrame 建议与 1–3 轮客户端问答蓝图。 |
| **配套 MIT 影像算法库** | **永久免费（MIT）** | 100% 本地 / 浏览器 / 边缘 | [`@thup-ai/spot-heal`](https://github.com/thup-ai/spot-heal)、[`@thup-ai/before-after-align`](https://github.com/thup-ai/before-after-align)、[`@thup-ai/edge-genai-image-io`](https://github.com/thup-ai/edge-genai-image-io)。 |
| **云端快速修复（`thup_quote_restore` -> `thup_start_restore` -> `thup_get_restore_result`）** | **使用已购积分**（`THUP_API_KEY`） | 托管于 `https://api.thup.ai` | 完整走 THUP.AI 站内生产线路：安全审核、2D FFT 去网点、THUP PureFrame 4.2 MP、2K（`2 积分`）或 4K（`4 积分`）高清修复，失败自动全额退积分。 |

> **严格密钥隔离**：个人 API 密钥（`thup_sk_...`）仅限**付费快速修复模式**（不可消耗免费 1K 额度，也无法修改账号设置或访问管理接口）。

---

## 1 分钟快速接入

### 第 1 步：获取个人 API 密钥 *（如仅用离线 `thup_inspect_photo` 可跳过）*
1. 登录 **[thup.ai/zh/dashboard/settings](https://thup.ai/zh/dashboard/settings)** → 展开 **API 密钥（MCP 与 CLI）** → 点击 **生成 API 密钥**；
2. 复制 `thup_sk_...`（完整密钥仅展示一次，随时可重新生成或吊销）；
3. 在 **[thup.ai/zh/pricing](https://thup.ai/zh/pricing)** 按需购买永久有效积分包（一次购买，无需订阅）。

### 第 2 步：接入你的 AI 编程助手

#### Antigravity（`agy`）
仓库根目录原生提供 Antigravity 插件文件（`plugin.json`、`mcp_config.json`、`skills/thup-restore/SKILL.md`）。
写入 `~/.gemini/config/mcp_config.json`（或执行 `npx -y @thup-ai/mcp config agy` 直接打印）：
```json
{
  "mcpServers": {
    "thup-ai": {
      "command": "npx",
      "args": ["-y", "@thup-ai/mcp"],
      "env": {
        "THUP_API_KEY": "thup_sk_YOUR_KEY"
      }
    }
  }
}
```
也可将仓库直接安装到 `.agents/plugins/thup-ai/`（并在环境变量中导出 `THUP_API_KEY`），即可自动联动 `thup-restore` Skill 与原生 `ask_question` 多选弹窗。

#### Claude Code
```text
/plugin marketplace add thup-ai/thup-mcp
/plugin install thup-restore@thup-ai
```
或直接添加 MCP：
```bash
claude mcp add --scope user thup-ai -e THUP_API_KEY=thup_sk_YOUR_KEY -- npx -y @thup-ai/mcp
```

#### Cursor（`.cursor/mcp.json`）
```json
{
  "mcpServers": {
    "thup-ai": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@thup-ai/mcp"],
      "env": {
        "THUP_API_KEY": "thup_sk_YOUR_KEY"
      }
    }
  }
}
```

#### Codex
```bash
codex mcp add thup-ai --env THUP_API_KEY=thup_sk_YOUR_KEY -- npx -y @thup-ai/mcp
```

#### DeepSeek Harness（`dsh`）
将 [`dsh/cordis.patch.yml`](./dsh/cordis.patch.yml) 合并到 `~/.dsh/profiles/<profile>/cordis.patch.yml`（或运行 `npx -y @thup-ai/mcp config dsh` 打印），并在终端导出 `THUP_API_KEY`：
```yaml
- insert:
    - id: mcp-thup-ai
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: thup-ai
        transport: stdio
        command: npx
        args:
          - '-y'
          - '@thup-ai/mcp'
        env:
          THUP_API_KEY: !!js 'process.env.THUP_API_KEY'
```

#### 单独安装 Skill（`skills.sh`）与一键配置打印
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore

npx -y @thup-ai/mcp config agy      # Antigravity JSON
npx -y @thup-ai/mcp config dsh      # DeepSeek Harness Cordis YAML
npx -y @thup-ai/mcp config cursor   # Cursor JSON
npx -y @thup-ai/mcp config claude   # Claude Code 命令
npx -y @thup-ai/mcp config codex    # Codex 命令
```

---

## 创作者与媒体素材授权（CC BY 4.0）

如果你正在制作关于 **THUP.AI**、**THUP PureFrame** 或 AI 影像修复工程的视频、文章、评测或社交媒体内容：

欢迎自由剪辑与引用 [`docs/media/`](./docs/media/) 中的全部演示动图以及 [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering) 中的 1:1 4K 对比图——**允许用于商业变现内容**（CC BY 4.0），只需署名 **THUP.AI** 并附上 `https://thup.ai`，无需单独申请授权。

---

## 开源生态一览

| 仓库 | 简介 | 协议 |
| :--- | :--- | :---: |
| [**`thup-mcp`**](https://github.com/thup-ai/thup-mcp) | 官方快速修复 MCP 服务与 Agent Skill（`@thup-ai/mcp`），支持 AGY、Claude Code、Cursor、Codex、DSH。 | MIT |
| [**`imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 篇带 1:1 4K 实测图的影像工程技术笔记（THUP PureFrame、2D FFT 去网点、3D 环绕等）。*(中/英双语)* | CC BY 4.0 |
| [**`spot-heal`**](https://github.com/thup-ai/spot-heal) | 零依赖纯 TS 4K 污点修复画笔与仿制图章引擎（Telea FMM + Criminisi + 红黑 SOR 泊松融合，4K 下 ~40 ms）。 | MIT |
| [**`before-after-align`**](https://github.com/thup-ai/before-after-align) | 零依赖色彩无关 Sobel 边缘金字塔亚像素对比配准内核。 | MIT |
| [**`edge-genai-image-io`**](https://github.com/thup-ai/edge-genai-image-io) | 128 MB 边缘 Worker 零 OOM 流式拆 Base64 JSON 与 `< 300 KB` 4K PNG 蒙版转码库。 | MIT |
