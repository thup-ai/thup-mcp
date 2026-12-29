# THUP.AI MCP — 面向 AI 编程助手的 2K/4K 档案级照片修复服务

**一键把 Claude Code、Cursor、Codex 或任意 MCP 客户端接入 [THUP.AI](https://thup.ai) 快速修复模式——直连站内 THUP PureFrame（4.2 MP 零缩放蠕虫纹抑制）与 2D FFT 去网点生产管线，附带零账号离线本地检图工具。**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [在线工作台](https://thup.ai/zh) · [4K 修复案例馆](https://thup.ai/zh/gallery) · [生成 API 密钥](https://thup.ai/zh/dashboard/settings) · [llms.txt](https://thup.ai/llms.txt)

![THUP.AI MCP 终端演示 — 本地检图、报价、用户确认、4K 出图落盘](./docs/media/demo-mcp-workflow.gif)

---

## 实时效果演示

通过 `@thup-ai/mcp` 发起的每一次快速修复，全部直接运行在 **[THUP.AI](https://thup.ai)** 生产影像管线上——本地原图流式直传不塞爆大模型 Token，4K 成品直接落盘到你的电脑目录：

| THUP PureFrame 4.2 MP — 消除 4K 蠕虫纹（`-56.9%`） | 纯 TS 2D FFT 频域去网点 — 丝绸压纹相纸（耗时 `-28%`） |
| :---: | :---: |
| [![THUP PureFrame 1:1 4K 滑动对比](./docs/media/demo-pureframe-wipe.gif)](https://thup.ai/zh/gallery/newborn-welcome-1950) | [![2D FFT 去网点 4K 滑动对比](./docs/media/demo-fft-descreen.gif)](https://thup.ai/zh/gallery) |
| **单图整场 3D 摄像机环绕** *（网页工作台）* | **本地零依赖 + 云端快速修复闭环** |
| [![单图整场 3D 摄像机环绕演示](./docs/media/demo-3d-orbit.gif)](https://thup.ai/zh) | [![MCP 快速修复终端流程演示](./docs/media/demo-mcp-workflow.gif)](https://thup.ai/zh/dashboard/settings) |

---

## 开源免费 vs. 云端托管边界

无需自建 Cloudflare Worker，无需跑 Docker，无需配置任何上游模型密钥：

| 能力层 | 账号 / 积分 | 运行位置 | 功能说明 |
| :--- | :--- | :--- | :--- |
| **`thup_inspect_photo`** | **永久免费（零账号）** | 100% 本地离线 | 零依赖解析本地 JPEG/PNG/WebP 分辨率、比例与体积上限（`<= 10 MB`），自动给出 2K/4K 与 PureFrame 档位建议。 |
| **配套 MIT 影像算法库** | **永久免费（MIT）** | 100% 本地 / 浏览器 / 边缘 | [`@thup-ai/spot-heal`](https://github.com/thup-ai/spot-heal)、[`@thup-ai/before-after-align`](https://github.com/thup-ai/before-after-align)、[`@thup-ai/edge-genai-image-io`](https://github.com/thup-ai/edge-genai-image-io)。 |
| **云端快速修复（`thup_quote_restore` → `thup_start_restore` → `thup_get_restore_result`）** | **使用已购积分**（`THUP_API_KEY`） | 托管于 `https://api.thup.ai` | 完整走 THUP.AI 站内生产线路：安全审核、2D FFT 去网点、THUP PureFrame 4.2 MP、2K（`2 积分`）或 4K（`4 积分`）高清修复，失败自动全额退积分。 |

> **费用安全护栏**：`thup_start_restore` 强制要求先通过 `thup_quote_restore` 向用户展示精确积分数并获得明确确认（`userConfirmedCost: true`）才会扣费。个人 API 密钥严格限定为**仅付费快速修复模式**（无法消耗免费 1K 额度，也无法修改账号或访问管理接口）。

---

## 1 分钟快速接入

### 第 1 步：获取个人 API 密钥 *（如仅用离线 `thup_inspect_photo` 可跳过）*
1. 登录 **[thup.ai/zh/dashboard/settings](https://thup.ai/zh/dashboard/settings)** → 展开 **API 密钥（MCP 与 CLI）** → 点击 **生成 API 密钥**；
2. 复制 `thup_sk_...`（完整密钥仅展示一次，随时可重新生成或吊销）；
3. 在 **[thup.ai/zh/pricing](https://thup.ai/zh/pricing)** 按需购买永久有效积分包（一次购买，无需订阅）。

### 第 2 步：接入你的 AI 编程助手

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

#### 单独安装 Agent Skill（`skills.sh`）
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore
```

---

## 创作者与媒体素材授权（CC BY 4.0）

如果你正在制作关于 **THUP.AI**、**THUP PureFrame** 或 AI 影像修复工程的视频、文章、评测或社交媒体内容：

欢迎自由剪辑与引用 [`docs/media/`](./docs/media/) 中的全部演示动图以及 [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering) 中的 1:1 4K 对比图——**允许用于商业变现内容**（CC BY 4.0），只需署名 **THUP.AI** 并附上 `https://thup.ai`，无需单独申请授权。

---

## 开源生态一览

| 仓库 | 简介 | 协议 |
| :--- | :--- | :---: |
| [**`thup-mcp`**](https://github.com/thup-ai/thup-mcp) | 官方快速修复 MCP 服务与 Agent Skill（`@thup-ai/mcp`）。 | MIT |
| [**`imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 篇带 1:1 4K 实测图的影像工程技术笔记（THUP PureFrame、2D FFT 去网点、3D 环绕等）。*(中/英双语)* | CC BY 4.0 |
| [**`spot-heal`**](https://github.com/thup-ai/spot-heal) | 零依赖纯 TS 4K 污点修复画笔与仿制图章引擎（Telea FMM + Criminisi + 红黑 SOR 泊松融合，4K 下 ~40 ms）。 | MIT |
| [**`before-after-align`**](https://github.com/thup-ai/before-after-align) | 零依赖色彩无关 Sobel 边缘金字塔亚像素对比配准内核。 | MIT |
| [**`edge-genai-image-io`**](https://github.com/thup-ai/edge-genai-image-io) | 128 MB 边缘 Worker 零 OOM 流式拆 Base64 JSON 与 `< 300 KB` 4K PNG 蒙版转码库。 | MIT |
