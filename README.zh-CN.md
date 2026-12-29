# Photo Restore MCP（`@thup-ai/mcp`）— 给 AI 编程助手用的交互式老照片修复助手

**让 Antigravity（AGY）、Claude Code、Cursor、Codex、DeepSeek Harness（DSH）或任意 MCP 客户端直接拥有老照片诊断、1–3 轮可点选方案问答与前后滑动对比能力，开箱即用。**

- **完全免费 · 宿主内置模式（\$0，无需注册、无需 API 密钥）**：本地检图 + 原生弹窗选好修复需求后，直接调用你自己的宿主内置生图额度（如 **Antigravity 内置 Nano Banana** 或 **GPT 内置图像编辑**）免费完成修复，并照样自动生成本地/内嵌滑动对比预览。
- **可选 2K/4K 云端管线**：宿主自带生图通常限制在 ~1K–2K 且容易强制套用固定比例（如 `3:2` / `1:1`）导致画面轻微偏移。遇到重颗粒老胶片、压纹网点相纸，或需要真 4K 装裱打印与零偏移字迹还原时，再按需配置 [THUP.AI](https://thup.ai) 个人 API 密钥调用站内 2K/4K 线路（先报价确认再扣费）。

<p align="left">
  <img src="./docs/media/icons/agy.svg" alt="Antigravity (AGY)" height="30" />
  <img src="./docs/media/icons/claude-code.svg" alt="Claude Code" height="30" />
  <img src="./docs/media/icons/cursor.svg" alt="Cursor" height="30" />
  <img src="./docs/media/icons/codex.svg" alt="Codex" height="30" />
  <img src="./docs/media/icons/dsh.svg" alt="DSH (DeepSeek)" height="30" />
  <img src="./docs/media/icons/mcp.svg" alt="MCP Standard" height="30" />
</p>

[English](./README.md) · [简体中文](./README.zh-CN.md) · [在线工作台](https://thup.ai/zh) · [4K 修复案例馆](https://thup.ai/zh/gallery) · [可选 API 密钥](https://thup.ai/zh/dashboard/settings) · [llms.txt](https://thup.ai/llms.txt)

![MCP 终端交互演示 — 客户端多选弹窗、精准报价与港口合影内嵌对比滑块](./docs/media/demo-mcp-workflow.webp)

---

## 免费宿主内置模式 vs. 直连 GPT Image 2 vs. THUP.AI 4K 实测对照

同一张 1950 年重银盐粗颗粒母婴原片（`2048×1959`，CC0）与**同一份提示词**，分别对比 **直出 Nano Banana（无 PureFrame）**、**直连 GPT Image 2** 与 **THUP.AI 4K（PureFrame 4.2 MP）**（点击放大看 1:1 原像素）：

![4 路同图 1:1 实测对照 — 原图 vs 直出 Nano Banana vs 直连 GPT Image 2 vs THUP.AI 4K PureFrame](./docs/media/model-comparison-4way.webp)

| 模式 | 账号与费用 | 分辨率与对齐精度 | 1:1 同图同词实测结果 |
| :--- | :--- | :--- | :--- |
| **完全免费 · 宿主内置模式** *（AGY Nano Banana / GPT 内置额度）* | **完全免费（\$0）**，用你自己的宿主额度，免注册 | 宿主端通常限 ~`1K–2K`；干净日常照表现不错 | 完整支持弹窗问答与滑块对比（`thup_create_compare_preview`）。但遇到粗颗粒老胶片且无预滤波时，直出 Nano Banana 会放大**满屏粗砂纸/蠕虫纹（`L20 = 34.6`）**。 |
| **直连 GPT Image 2** *（通用生图模型）* | 使用你自己的 GPT 额度 | `2944×2816`（约 `8.3 MP`）· **明显画面缩放与位移偏移** | 噪点清干净了，但出现**大幅位置偏移**（见 Crop A / B），且**婴儿五官神态明显变脸**。 |
| **可选 THUP.AI 4K 管线** | 可选 `THUP_API_KEY`（2K `2 积分` / 4K `4 积分`，失败自动全额退） | **真 4K（`4148×3968`，`16.5 MP`）** · **`0%` 画面偏移** | **THUP PureFrame 4.2 MP** 将平坦区蠕虫纹能量降低 **`-56.9%`（`L20 = 14.9`）**，肤质细腻、蕾丝锐利、人物相貌与像素位置逐帧锁定。 |

### 1:1 原尺寸局部清晰度对照 *（港口边的一家四口，点击查看原像素）*

![1:1 原尺寸局部细节对照 — 港口边的一家四口](./docs/media/harbor-family-1to1-detail.webp)

---

## 交互流程（零服务端 LLM 成本）

1. **离线检图（`thup_inspect_photo`）**：零依赖读取本地 JPEG/PNG/WebP 分辨率与大小，输出 1–3 轮 `clientGuidedInterview` 问题蓝图（无需账号、0 费用）。
2. **宿主客户端原生弹窗点选**：直接由你所在编程助手自带的多模态模型看图并发起 1–3 轮可点选弹窗（**AGY** `ask_question`、**Claude Code** `AskUserQuestion`、**Cursor / DSH** 原生选单），支持自由选择「**完全免费宿主内置生图**」或「**THUP.AI 2K/4K**」。
3. **出图即刻滑动对比（免费模式与 4K 模式通用）**：
   - **纯本地单文件滑块页（`*-compare.html`）**：自动生成在结果图同目录，零依赖、无 Base64 膨胀，完整原比例，支持拖动滑块、并排对比、按住看原图与 `2x`/`4x` 放大。
   - **对话内嵌 MCP App 滑块（`ui://thup-ai/compare-preview.html`）**：在 **Antigravity（AGY）**、Claude Desktop 等支持 MCP Apps 的宿主中直接在对话里拖动滑块对比，零大模型图片 Token 开销。

---

## 30 秒快速接入（免 API 密钥即可体验免费模式）

不填 `THUP_API_KEY` 也能立刻使用全部免费能力（`thup_inspect_photo` + 多轮弹窗问答 + 宿主自带生图 + `thup_create_compare_preview` 滑块预览）；仅在需要可选 2K/4K 云端管线时，再去 [thup.ai/zh/dashboard/settings](https://thup.ai/zh/dashboard/settings) 生成一把个人密钥填入 `env.THUP_API_KEY`。

### Antigravity（`agy`）— 原生插件 + 内置免费生图开箱即用
仓库根目录原生提供 `plugin.json`、`mcp_config.json` 与 `skills/thup-restore/SKILL.md`。写入 `~/.gemini/config/mcp_config.json`（免费模式无需填 `env`）：
```json
{
  "mcpServers": {
    "thup-ai": {
      "command": "npx",
      "args": ["-y", "@thup-ai/mcp"]
    }
  }
}
```
或直接安装到 `.agents/plugins/thup-ai/`，即可自动联动 `ask_question` 弹窗、AGY 内置免费生图与对话内嵌对比滑块。

### Claude Code
```text
/plugin marketplace add thup-ai/thup-mcp
/plugin install thup-restore@thup-ai
```
或直接添加 MCP（启用可选 2K/4K 云端线路时追加 `-e THUP_API_KEY=thup_sk_...`）：
```bash
claude mcp add --scope user thup-ai -- npx -y @thup-ai/mcp
```

### Cursor（`.cursor/mcp.json`）
```json
{
  "mcpServers": {
    "thup-ai": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@thup-ai/mcp"]
    }
  }
}
```

### Codex
```bash
codex mcp add thup-ai -- npx -y @thup-ai/mcp
```

### DeepSeek Harness（`dsh`）
将 [`dsh/cordis.patch.yml`](./dsh/cordis.patch.yml) 合并到 `~/.dsh/profiles/<profile>/cordis.patch.yml`（或运行 `npx -y @thup-ai/mcp config dsh` 打印）：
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

### 单独安装 Skill（`skills.sh`）与一键配置打印
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore

npx -y @thup-ai/mcp config agy      # Antigravity JSON
npx -y @thup-ai/mcp config dsh      # DeepSeek Harness Cordis YAML
npx -y @thup-ai/mcp config cursor   # Cursor JSON
npx -y @thup-ai/mcp config claude   # Claude Code 命令
npx -y @thup-ai/mcp config codex    # Codex 命令
```

---

## 内置 3 大零依赖纯 TS 图像处理引擎（MIT 开源，子路径直接导入）

除 MCP 助手与 Agent Skill 外，`@thup-ai/mcp` 直接内置了 **3 套生产验证、零第三方依赖的纯 TypeScript 影像处理引擎**，支持浏览器、Web Worker、Node、Bun 与 Cloudflare Workers 按子路径按需导入：

| 子路径导出 | 解决的核心工程问题 | 关键指标 |
| :--- | :--- | :--- |
| **`@thup-ai/mcp/spot-heal`** | 4K 污点修复画笔与仿制图章（`src/engines/spot-heal`） | Telea FMM + Criminisi 纹理补全 + 红黑 SOR 泊松融合（4K 下 `r=180` 约 `~40 ms`） |
| **`@thup-ai/mcp/align`** | AI 前后对比滑块色彩无关亚像素配准（`src/engines/align`） | Sobel 边缘金字塔 + 各向异性缩放 + NCC（`~150 ms`、`~1 px` 精度，跨黑白上色与比例跳变） |
| **`@thup-ai/mcp/edge-io`** | 128 MB 边缘 Worker 零 OOM 图片流式 I/O（`src/engines/edge-io`） | 流式拆解 64 MB Base64 JSON（自动丢弃 Gemini `"thought": true` 草稿图）+ `< 300 KB` 内存 4K PNG 蒙版转码 |

| `@thup-ai/mcp/spot-heal` — 4K 污点修复与仿制图章实测 | `@thup-ai/mcp/align` — 亚像素前后对比配准实测 |
| :---: | :---: |
| ![4K 污点修复画笔与仿制图章实测对比](./docs/media/spot-heal-demo.jpg) | ![Sobel 边缘金字塔亚像素配准实测验证](./docs/media/alignment-verification.jpg) |

```ts
// 1. 4K 污点修复画笔与仿制图章（浏览器 / Web Worker / Node）
import { applySpotHealRoi, rasterizeStrokeMask } from "@thup-ai/mcp/spot-heal";

// 2. 色彩无关的前后对比亚像素配准内核
import { alignResultToOriginal, grayFromRgba } from "@thup-ai/mcp/align";

// 3. 128 MB 边缘 Worker 流式 Base64 JSON 拆解与 4K PNG 蒙版转码
import { extractBase64Image, convertAlphaMaskToBinaryRgbPng } from "@thup-ai/mcp/edge-io";
```

---

## 更多影像工程实测演示（可选 2K/4K 云端管线）

| THUP PureFrame 4.2 MP — 消除 4K 蠕虫纹（`-56.9%`） | 纯 TS 2D FFT 频域去网点 — 丝绸压纹相纸（耗时 `-28%`） |
| :---: | :---: |
| ![THUP PureFrame 1:1 4K 滑动对比](./docs/media/demo-pureframe-wipe.webp) | ![2D FFT 去网点 4K 滑动对比](./docs/media/demo-fft-descreen.webp) |
| **单图整场 3D 摄像机环绕** *（网页工作台）* | **客户端多轮弹窗 + 港口合影内嵌对比滑块** |
| ![单图整场 3D 摄像机环绕演示](./docs/media/demo-3d-orbit.webp) | ![MCP 交互式快速修复与滑块对比演示](./docs/media/demo-mcp-workflow.webp) |

---

## 创作者与媒体素材授权（CC BY 4.0）

[`docs/media/`](./docs/media/) 中的全部演示动画与 1:1 对比图，以及 [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering) 中的技术对比图，均按 **CC BY 4.0** 开放引用与剪辑（允许用于商业变现视频与文章），只需署名 **THUP.AI** 并附上 `https://thup.ai`。

## 配套技术研究仓库

| 仓库 | 简介 | 协议 |
| :--- | :--- | :---: |
| [**`thup-ai/thup-mcp`**](https://github.com/thup-ai/thup-mcp) *（本主力仓库）* | 交互式老照片修复 MCP 助手、Agent Skill 与 3 大内置零依赖 TS 图像处理引擎（`spot-heal`、`align`、`edge-io`）。 | MIT |
| [**`thup-ai/imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 篇带 1:1 4K 实测图的影像工程技术笔记（THUP PureFrame、2D FFT 去网点、3D 环绕、像素锁定等）。*(中/英双语)* | CC BY 4.0 |
