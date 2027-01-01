<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/media/thup-hero-banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/media/thup-hero-banner-light.svg" />
    <img alt="THUP.AI — Photo Restore MCP、PureFrame 去蠕虫纹引擎与零依赖纯 TS 图像库" src="./docs/media/thup-hero-banner-light.svg" width="100%" />
  </picture>
</p>

# Photo Restore MCP（`@thup-ai/mcp`）— 交互式老照片修复助手、PureFrame 去蠕虫纹引擎与零依赖纯 TS 图像库

**让 Antigravity（AGY）、Claude Code、Cursor、Codex、DeepSeek Harness（DSH）或任意 MCP 客户端开箱即用地拥有老照片诊断、1–3 轮可点选方案问答与前后滑动对比能力，同时内置 3 套 MIT 开源零依赖 TypeScript 影像引擎。**

- **完全免费 · 宿主内置模式（`$0`，无需注册、无需登录）**：本地检图 + 原生弹窗选好修复需求后，直接调用你自己的宿主内置生图额度（如 **Antigravity 内置 Nano Banana** 或 **GPT 内置图像编辑**）免费完成修复，并照样自动生成本地/内嵌滑动对比预览。
- **可选 2K/4K 云端管线（零密钥 · 一键跳转官网单设备授权）**：宿主自带生图通常限制在 ~1K–2K，遇到重颗粒老胶片极易产生**满屏「蠕虫纹 / 迷宫纹」**或画面位移变脸。需要真 4K 装裱打印、THUP PureFrame 去蠕虫纹或 2D FFT 去网点时，首次调用会自动打开 [THUP.AI](https://thup.ai) 官网完成单设备一键确认授权（全账号仅限 1 台设备，先报价确认再扣费，后台可随时 0 秒断开）。

<p align="left">
  <img src="./docs/media/icons/agy.svg" alt="Antigravity (AGY)" height="30" />
  <img src="./docs/media/icons/claude-code.svg" alt="Claude Code" height="30" />
  <img src="./docs/media/icons/cursor.svg" alt="Cursor" height="30" />
  <img src="./docs/media/icons/codex.svg" alt="Codex" height="30" />
  <img src="./docs/media/icons/dsh.svg" alt="DSH (DeepSeek)" height="30" />
  <img src="./docs/media/icons/mcp.svg" alt="MCP Standard" height="30" />
</p>

[English](./README.md) · [简体中文](./README.zh-CN.md) · [在线工作台](https://thup.ai/zh) · [4K 修复案例馆](https://thup.ai/zh/gallery) · [工程技术笔记](https://github.com/thup-ai/imaging-engineering/blob/main/README.zh-CN.md) · [管理已授权设备](https://thup.ai/zh/dashboard/settings#settings-api-key) · [llms.txt](https://thup.ai/llms.txt)

![MCP 终端交互演示 — 客户端多选弹窗、精准报价与港口合影内嵌对比滑块](./docs/media/demo-mcp-workflow.webp)

---

## 免费宿主内置模式 vs. 直连 GPT Image 2 vs. THUP.AI 4K 实测对照

同一张 1950 年重银盐粗颗粒母婴原片（`2048×1959`，CC0）与**同一份提示词**，分别对比 **直出 Nano Banana（无 PureFrame）**、**直连 GPT Image 2** 与 **THUP.AI 4K（PureFrame 4.2 MP）**（点击任意图片即可查看 1:1 原尺寸像素）：

![4 路同图 1:1 实测对照 — 原图 vs 直出 Nano Banana vs 直连 GPT Image 2 vs THUP.AI 4K PureFrame](./docs/media/model-comparison-4way.webp)

| 模式 | 账号与费用 | 分辨率与对齐精度 | 1:1 同图同词实测结果 |
| :--- | :--- | :--- | :--- |
| **完全免费 · 宿主内置模式** *（AGY Nano Banana / GPT 内置额度）* | **完全免费（`$0`）**，用你自己的宿主额度，免注册 | 宿主端通常限 ~`1K–2K`；干净日常照表现不错 | 完整支持弹窗问答与滑块对比（`thup_create_compare_preview`）。但遇到粗颗粒老胶片且无预滤波时，直出 Nano Banana 会放大**满屏粗砂纸/蠕虫纹（`L20 = 34.6`）**。 |
| **直连 GPT Image 2** *（通用生图模型）* | 使用你自己的 GPT 额度 | `2944×2816`（约 `8.3 MP`）· **明显画面缩放与位移偏移** | 噪点清干净了，但臆造粉红色衣边、**手势与人物位置偏移**，且**婴儿五官神态明显变脸**。 |
| **可选 THUP.AI 4K 管线** | 一键官网单设备授权（2K `2 积分` / 4K `4 积分`，失败自动全额退） | **真 4K（`4148×3968`，`16.5 MP`）** · **`0.0 px` 画面偏移** | **THUP PureFrame 4.2 MP** 将平坦区蠕虫纹能量降低 **`-56.9%`（`L20 = 14.9`）**，肤质细腻、蕾丝锐利、人物相貌与像素位置逐帧锁定。 |

### 1:1 原尺寸局部清晰度对照 *（二十世纪中叶 · 港口合影）*

![1:1 原尺寸局部细节对照 — 港口边的一家四口](./docs/media/harbor-family-1to1-detail.webp)

---

## 核心技术解析：THUP PureFrame — 消除 4K AI 放大「蠕虫纹 / 迷宫纹」

当含银盐粗颗粒或高感噪点的老照片进入 4K/8K 生成式修复管线时，高频随机噪点会被模型误判为真实微结构并沿邻域拉连放大，在光滑脸颊、额头与焦外虚化区蚀刻出刺眼的**「蠕虫纹 / 迷宫纹」**：

![THUP PureFrame — 1970 户外童像 1:1 4K 对比（基准 4K vs 开启 THUP PureFrame）](./docs/media/pureframe-portrait-ab.jpg)

### 为什么常规办法都失效？
1. **VLM 预分析与「先缩后检」会漏检**：VLM 通常只看 `1024–1600 px` 压缩图；即便用确定性算法，如果在 `>4.2 MP` 馆藏扫描件上**先双线性/Triangle 缩图再测噪点**，插值平滑会直接吞掉 `1–2 px` 颗粒导致漏触发。
2. **简单把输入降采样到 `1024 px` 再放大反而毁画质**：见下方四联消融第 2 栏——粗颗粒会团聚成脏污色块、软化眼神光与毛衣针脚，在低对比次要区域甚至会直接丢掉细小五官。
3. **高斯模糊与常规 NLM 的局限**：各向同性高斯模糊会糊掉睫毛、瞳孔与蕾丝；纯 JS 跑 NLM 开销过高，且容易在平滑皮肤上产生「油画色块断层」。

### THUP PureFrame 算法原理（纯 TypeScript · 峰值堆内存 `<= 52 MB` · 分带 `0.0 px` 零接缝）

**THUP PureFrame** 是零原生依赖、零 WASM 膨胀、零额外 AI 调用的确定性纯 TS 预处理引擎，在 Cloudflare Workers 128 MB 隔离环境内实现**最高 4.2 MP 原生零缩放处理**，同时保证**干净照片逐比特无损直出**：

1. **缩放前原生像素三重护栏检测器** *（杜绝干净照片误柔化）*：
   - **护栏 1 — 分辨率下限（`longEdge >= 900 px`）**：避免低像素小图上 `9×9` 空间核跨过完整五官轮廓。
   - **护栏 2 — 中灰平坦块高斯残差（`midStd15`）**：计算 Rec.601 亮度与可分离 `9×9` 高斯模糊（`sigma = 2.2`）的高通残差，筛选中灰 `16×16` 块（均值 `in [35, 220]`，剔除死白与死黑）并取块 RMS 的 **第 15 百分位**——精准锁定皮肤/墙面/焦外底噪，天然免疫毛发、发丝、草木与织物。
   - **护栏 3 — 双尺度 Immerkaer 高频门控**：同时计算原生尺度（`imm1`）与 2× 面积降采样尺度（`imm2`）的 Immerkaer `3×3` 拉普拉斯噪声估计（`hf = max(imm1, 1.35 * imm2) >= 1.6`）。对 `>4.2 MP` 超大馆藏扫描件（如 `8.6 MP`），先在**任何缩图之前**裁取中心原生 `1600×1600` 探针检测。干净照片（`midStd15 < 3.6`）直接短路直出，0 像素修改、0 额外 R2 写入。
2. **4.2 MP 零缩放因果光环分带 $O(N)$ 亮度引导滤波**：
   - 采用多轮**亮度引导滤波（Guided Filter）**，行方向 `Float64` 前缀和 + 列方向仅 `~56 KB` 环形缓冲实现**与滤波半径 `r` 无关的严格 $O(N)$ 复杂度**——仅在局部亮度方差接近底噪的平滑区做线性平滑，遇到眼睑、瞳孔、牙齿、蕾丝刺绣等高方差边缘自动保持 1:1 锐度。
   - 面对 `>2.0 MP` 图像自动按 `<= 2.0 MP` 水平分带并复用一套 TypedArray 临时缓冲，将峰值堆内存压在 **`<= 52 MB`**。因每轮引导滤波包含两次盒滤波（感受野 `2 * r_i`），每个分带上下补齐精确多轮因果光环 **`pad = 2 * sum(r_i) + 2`**，使所有核心输出像素与全图整帧执行**数学等价、边界 `0.0 px` 零接缝**。
   - **自适应分档**：中重度颗粒（`3.6 <= midStd15 < 4.8`）走 2 轮轻度自动档（`r = 5, 4`）；严重银盐颗粒（`midStd15 >= 4.8`）走 3 轮强力自动档（`r = 6, 4, 3`）；也支持手动切轻度/强力或关闭以保留胶片颗粒。

### 四路控制变量 1:1 4K 消融实测 *（同 4K 生成路由、同目标分辨率）*

![PureFrame 四联 1:1 4K 脸颊肤质与睫毛对照 — 基准 4K vs 朴素 1024px 预缩图 vs 仅 PureFrame vs PureFrame + 协同提示](./docs/media/pureframe-skin-4way.jpg)

![PureFrame 四联 1:1 4K 眼神与毛线帽对照 — 基准 4K vs 朴素 1024px 预缩图 vs 仅 PureFrame vs PureFrame + 协同提示](./docs/media/pureframe-eyes-4way.jpg)

| 生产 4K 实测指标 *（49 张 4K 母片 / 116 张展示图普查）* | 基准 4K（无 PureFrame） | 开启 THUP PureFrame 4.2 MP | 实测收益 |
| :--- | :---: | :---: | :---: |
| **1950 母婴室内合影（`2048×1959`）** — 平区 `L20` / 体积 | `34.62` · `10.63 MB` | **`14.93`** · **`7.97 MB`** | **蠕虫纹能量 `-56.9%` · 体积 `-25.0%`** |
| **1880s 馆藏肖像卡（`3650×2359`，`8.6 MP`）** — 平区 `L20` | `27.96` · `10.42 MB` | **`12.24`** · **`8.39 MB`** | **蠕虫纹能量 `-56.2%` · 体积 `-19.5%`** |
| **1970 户外童像（`2048×1355`）** — 脸颊蠕虫频段 FFT | `4170.1` · `11.35 MB` | **`1398.9`** · **`7.71 MB`** | **脸颊 FFT `-66%` · 体积 `-32%`** |
| **干净档案原片（`midStd15 < 3.6`，19/49 张母片）** | 原样直出 | **逐比特零修改** | **0 误柔化 · 0 额外对象存储写入** |

![THUP PureFrame — 1880s–90s 8.6 MP 馆藏肖像卡 1:1 4K 对比（平区能量 -56.2%）](./docs/media/pureframe-cabinet-1880s.jpg)

![THUP PureFrame 1:1 4K 滑动对比动画](./docs/media/demo-pureframe-wipe.webp)

> 完整数学推导与全部 5 组单变量 4K 档案实测案例 -> **[技术笔记 01：THUP PureFrame 完整论文（`thup-ai/imaging-engineering`）](https://github.com/thup-ai/imaging-engineering/blob/main/notes/zh-CN/01-pureframe-guided-grain-suppression.md)**

---

## 交互流程（零服务端 LLM 成本）

1. **离线检图（`thup_inspect_photo`）**：零依赖读取本地 JPEG/PNG/WebP 分辨率与大小，输出 1–3 轮 `clientGuidedInterview` 问题蓝图（无需账号、0 费用）。
2. **宿主客户端原生弹窗点选**：直接由你所在编程助手自带的多模态模型看图并发起 1–3 轮可点选弹窗（**AGY** `ask_question`、**Claude Code** `AskUserQuestion`、**Cursor / DSH** 原生选单），支持自由选择「**完全免费宿主内置生图**」或「**THUP.AI 2K/4K**」。
3. **出图即刻滑动对比（免费模式与 4K 模式通用）**：
   - **纯本地单文件滑块页（`*-compare.html`）**：自动生成在结果图同目录，零依赖、无 Base64 膨胀，完整原比例，支持拖动滑块、并排对比、按住看原图与 `2x`/`4x` 放大。
   - **对话内嵌 MCP App 滑块（`ui://thup-ai/compare-preview.html`）**：在 **Antigravity（AGY）**、Claude Desktop 等支持 MCP Apps 的宿主中直接在对话里拖动滑块对比，零大模型图片 Token 开销。

---

## 30 秒快速接入（零密钥配置）

一次安装、**无需配置任何 API 密钥或环境变量**：
- **免费本机模式**（`thup_inspect_photo` + 多轮弹窗问答 + 宿主自带生图 + `thup_create_compare_preview` 滑块预览）离线即用，完全免登录。
- **可选 2K/4K 云端管线**：首次调用云端修复（或执行 `npx -y @thup-ai/mcp login`）时，插件会自动打开 `thup.ai` 官网完成**单设备一键安全授权**（同一台电脑上的所有 AI 客户端共用，换新电脑自动顶替旧设备，随时可在 [thup.ai/zh/dashboard/settings](https://thup.ai/zh/dashboard/settings#settings-api-key) 一键断开）。

### Antigravity（`agy`）— 原生插件 + 内置免费生图开箱即用
仓库根目录原生提供 `plugin.json`、`mcp_config.json` 与 `skills/thup-restore/SKILL.md`。写入 `~/.gemini/config/mcp_config.json`：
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
或直接添加 MCP：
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
```

### 命令行授权与一键配置打印
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore

npx -y @thup-ai/mcp login           # 可选：立即在浏览器授权当前电脑
npx -y @thup-ai/mcp status          # 查看本机授权状态
npx -y @thup-ai/mcp logout          # 清除本机保存的授权

npx -y @thup-ai/mcp config agy      # Antigravity JSON
npx -y @thup-ai/mcp config dsh      # DeepSeek Harness Cordis YAML
npx -y @thup-ai/mcp config cursor   # Cursor JSON
npx -y @thup-ai/mcp config claude   # Claude Code 命令
npx -y @thup-ai/mcp config codex    # Codex 命令
```

---

## 内置 3 大零依赖纯 TS 图像处理引擎（MIT 开源，子路径直接导入）

除 MCP 助手与 Agent Skill 外，`@thup-ai/mcp` 直接内置了 **3 套生产验证、零第三方依赖的纯 TypeScript 影像处理引擎**，支持浏览器、Web Worker、Node、Bun 与 Cloudflare Workers 按子路径按需导入：

| 子路径导出 | 解决的核心工程问题 | 核心算法与关键指标 |
| :--- | :--- | :--- |
| **`@thup-ai/mcp/spot-heal`** | 4K 污点修复画笔与仿制图章（`src/engines/spot-heal`） | Telea FMM 快速行进（`r <= 8`）+ Criminisi 优先级纹理补全 + 热启动红黑 SOR 泊松梯度融合（4K `r = 180` 约 `~40 ms`） |
| **`@thup-ai/mcp/align`** | AI 前后对比滑块色彩无关亚像素配准（`src/engines/align`） | 3 层 Sobel 梯度幅值边缘金字塔 + 各向异性 `(sx, sy)` 缩放搜索 + NCC + 二次亚像素精修（`~150 ms`、`~1 px` 精度，跨黑白上色与 `21:9` 比例跳变） |
| **`@thup-ai/mcp/edge-io`** | 128 MB 边缘 Worker 零 OOM 图片流式 I/O（`src/engines/edge-io`） | 流式拆解 64 MB Base64 JSON（即使 `"thought": true` 出现在 `inlineData` 之后也能自动丢弃草稿图）+ `< 300 KB` 内存 4K PNG 蒙版转码 |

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

## 更多影像工程核心突破（2D FFT 频域去网点 & 整场 3D 摄像机环绕）

### 1. 纯 TS 边缘原生 2D FFT 频域去网点（`< 45 MB` 内存 · 4K 耗时 `-28%`）
1960s–1980s 丝绸压纹、蜂窝相纸与印刷网点在频域呈周期性二维晶格；纯靠提示词去网点不仅受制于 1:1 像素复制锁死，还常在暗部残留网纹回声。我们用纯 TS 实现 `512×512` **二维晶格双星对称检测**（约 `15–20 ms`，天然免疫条纹衬衫、百叶窗等一维纹理），再利用 **`R + iG` 复数通道打包**（`IFFT(M · FFT(R + iG)) = (m * R) + i(m * G)`，仅 2 次变换处理 3 个 RGB 通道，峰值内存 `< 45 MB`，精准陷波 `< 1%` 频点），在送入单图 4K 修复前从数学上消除网纹，端到端耗时从 `97 s` 降至 `70 s`（**`-28%`**）。-> [阅读技术笔记 02](https://github.com/thup-ai/imaging-engineering/blob/main/notes/zh-CN/02-edge-2d-fft-spectral-descreening.md)

| 2D 对数幅值频谱与 AI 前频域陷波结果 | 1:1 4K 去网点滑动对比动画 |
| :---: | :---: |
| ![2D FFT 对数幅值频谱与 1970s 丝绸压纹相纸 AI 前去网点结果](./docs/media/fft-spectrum-dsp.jpg) | ![2D FFT 去网点 4K 滑动对比](./docs/media/demo-fft-descreen.webp) |

### 2. 单图整场 3D 摄像机环绕（破除「背景像素锁死 / 转盘伪影」）
直接让通用生图模型旋转视角时，常见提示词（如 *"frozen 3D scene"*、*"keep everything else unchanged"*）会触发局部编辑模型的 2D 图层锁定先验——导致前景雕像独自在「转盘」上旋转，而约 98% 的拱顶与大厅背景纹丝不动。将视角解耦为连续球面坐标 + 显式有符号 3D 视差规则 + 按模型家族实时编译重拍指令后，无需 LoRA 与 3D 网格重建即可实现整场真实视差环绕。-> [阅读技术笔记 03](https://github.com/thup-ai/imaging-engineering/blob/main/notes/zh-CN/03-full-scene-3d-camera-orbit.md)

| 控制变量消融：背景锁死转盘 vs. 整场摄像机环绕 | 连续整场 3D 环绕演示 *（网页工作台）* |
| :---: | :---: |
| ![控制变量消融：背景像素锁死转盘 vs 整场 3D 摄像机环绕](./docs/media/3d-turntable-vs-orbit.jpg) | ![单图整场 3D 摄像机环绕演示](./docs/media/demo-3d-orbit.webp) |

---

## 创作者与媒体素材授权（CC BY 4.0）

[`docs/media/`](./docs/media/) 中的全部演示动画与 1:1 对比图，以及 [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering) 中的技术对比图，均按 **CC BY 4.0** 开放引用与剪辑（允许用于商业变现视频与文章），只需署名 **THUP.AI** 并附上 `https://thup.ai`。

## 配套技术研究仓库

| 仓库 | 简介 | 协议 |
| :--- | :--- | :---: |
| [**`thup-ai/thup-mcp`**](https://github.com/thup-ai/thup-mcp) *（本主力仓库）* | 交互式老照片修复 MCP 助手、Agent Skill、THUP PureFrame 核心解析与 3 大内置零依赖 TS 图像处理引擎（`spot-heal`、`align`、`edge-io`）。 | MIT |
| [**`thup-ai/imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 篇带 1:1 4K 实测图的影像工程完整技术笔记（THUP PureFrame、2D FFT 去网点、3D 环绕、像素锁定等）。*(中/英双语)* | CC BY 4.0 |
