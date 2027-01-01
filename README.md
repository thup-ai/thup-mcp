<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/media/thup-hero-banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/media/thup-hero-banner-light.svg" />
    <img alt="THUP.AI — Photo Restore MCP, PureFrame Engine & Zero-Dep Imaging Kernels" src="./docs/media/thup-hero-banner-light.svg" width="100%" />
  </picture>
</p>

# Photo Restore MCP (`@thup-ai/mcp`) — Interactive Photo Restoration Assistant, PureFrame Engine & Zero-Dep Imaging Kernels

**Turn Antigravity (AGY), Claude Code, Cursor, Codex, DeepSeek Harness (DSH), or any MCP client into an interactive photo restoration assistant — featuring 100% Free Host-Native Mode, adaptive 1–3 round clickable Q&A, an interactive Before/After slider, and three MIT-licensed zero-dependency TypeScript imaging engines.**

- **100% Free Host-Native Mode (`$0`, no account, no login)**: Inspect photos offline, choose restoration options in native popups, restore directly using your own host's built-in image quota (**Antigravity built-in Nano Banana** or **GPT built-in image editing**), and inspect the result with our interactive Before/After drag slider.
- **Optional Cloud 2K/4K Mode (Zero-Key Single-Device Browser Sign-In)**: Built-in host tools typically cap around ~1K–2K, amplify coarse film grain into **worm/maze artifacts**, and drift on framing. When you need true 4K archival detail, deterministic anti-worm grain suppression (**THUP PureFrame**), silk-paper 2D FFT descreening, or pixel-locked framing, your first cloud restore automatically opens [THUP.AI](https://thup.ai) in your browser for one-click single-device authorization (pay-per-use credits, explicit cost confirmation before every run, disconnectable anytime in Settings).

<p align="left">
  <img src="./docs/media/icons/agy.svg" alt="Antigravity (AGY)" height="30" />
  <img src="./docs/media/icons/claude-code.svg" alt="Claude Code" height="30" />
  <img src="./docs/media/icons/cursor.svg" alt="Cursor" height="30" />
  <img src="./docs/media/icons/codex.svg" alt="Codex" height="30" />
  <img src="./docs/media/icons/dsh.svg" alt="DSH (DeepSeek)" height="30" />
  <img src="./docs/media/icons/mcp.svg" alt="MCP Standard" height="30" />
</p>

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Web Workbench](https://thup.ai) · [4K Gallery](https://thup.ai/en/gallery) · [Engineering Notes](https://github.com/thup-ai/imaging-engineering) · [Manage Authorized Device](https://thup.ai/en/dashboard/settings#settings-api-key) · [llms.txt](https://thup.ai/llms.txt)

![Interactive Agent CLI Demo — Client-LLM Multi-Choice Popup, Exact Quote, Inline Harbor Family Before/After Slider](./docs/media/demo-mcp-workflow.webp)

---

## Free Host-Native Mode vs. Direct GPT Image 2 vs. THUP.AI 4K

Same 1950 grainy silver-halide scan (`2048×1959`, CC0) and identical prompt tested across **Direct Nano Banana (no PureFrame)**, **Direct GPT Image 2**, and **THUP.AI 4K (PureFrame 4.2 MP)** — click any image to inspect 1:1 native pixels:

![4-Way Controlled 1:1 Comparison — Original vs Direct Nano Banana vs Direct GPT Image 2 vs THUP.AI 4K PureFrame](./docs/media/model-comparison-4way.webp)

| Mode | Account / Cost | Resolution & Alignment | 1:1 Empirical Result (Same Input & Prompt) |
| :--- | :--- | :--- | :--- |
| **Free Host-Native Mode** *(AGY Nano Banana / GPT built-in)* | **Free (`$0`)** — uses your own host quota, no THUP.AI account | Typically ~`1K–2K` (host cap); great for clean everyday photos | Full interactive Q&A + Before/After slider (`thup_create_compare_preview`). On grainy scans without pre-filtering, direct Nano Banana amplifies **coarse sandpaper / worm artifacts (`L20 = 34.6`)**. |
| **Direct GPT Image 2** *(general editor)* | Your own GPT quota | `2944×2816` (~`8.3 MP`) · **Visible framing/zoom drift** | Cleans noise, but invents pink/red dress trim, **shifts subject position & hand pose**, and **alters the newborn's facial likeness**. |
| **Optional THUP.AI 4K Mode** | One-click browser sign-in (`2 cr` 2K / `4 cr` 4K, auto-refund on fail) | **True 4K (`4148×3968`, `16.5 MP`)** · **`0.0 px` framing drift** | **THUP PureFrame 4.2 MP** cuts flat-zone worm noise by **`-56.9%` (`L20 = 14.9`)** while keeping faces, lace, and pixel alignment locked. |

### 1:1 Native Detail Output Proof *(Mid-20th c. Harbor Family Portrait)*

![1:1 Native Detail Comparison — Mid-20th c. Harbor Family Portrait](./docs/media/harbor-family-1to1-detail.webp)

---

## Deep Dive: THUP PureFrame — Eliminating 4K AI "Worm" Artifacts

When archival silver-halide scans or high-ISO photos enter 4K/8K generative restoration models, stochastic film grain is frequently misinterpreted as micro-surface detail and etched into dense, connected **"worm" / "maze" ridges** across smooth cheeks, foreheads, and bokeh:

![THUP PureFrame — 1970 Outdoor Portrait 1:1 4K Comparison (Baseline 4K vs With THUP PureFrame)](./docs/media/pureframe-portrait-ab.jpg)

### Why Conventional Fixes Fail
1. **Why VLM pre-analyzers & post-resize detectors miss grain**: Vision-language pre-analyzers ingest downscaled `1024–1600 px` JPEGs, and running a detector *after* bilinear/Triangle downscaling on `>4.2 MP` scans averages out `1–2 px` grain—triggering false negatives.
2. **Why naive `1024 px` pre-downscaling fails**: Shrinking inputs to `1024 px` before 4K upscaling smears coarse grain into muddy skin blotches, softens eye catchlights and knitwear, and can erase tiny low-contrast details outright (see Column 2 in the 4-way ablations below).
3. **Why Gaussian blur / NLM underperform**: Isotropic Gaussian blur softens eyelashes, irises, and lace; pure-JS NLM is slow and creates painterly "oil-paint banding" across flat skin.

### How THUP PureFrame Works (Pure TypeScript · `<= 52 MB` Peak Heap · `0.0 px` Seam)

**THUP PureFrame** is a deterministic pure-TypeScript pre-filtering engine running at **up to 4.2 MP native pixels** inside `128 MB` Cloudflare Worker isolates—with zero native bindings, zero WASM bloat, and **bit-for-bit pass-through on clean photographs**:

1. **Pre-Resize Native-Pixel Three-Guard Detector** *(zero false smoothing on clean photos)*:
   - **Guard 1 — Resolution Floor (`longEdge >= 900 px`)**: Prevents spatial kernels from spanning entire facial features on small thumbnails.
   - **Guard 2 — Midtone Flat-Patch Residual (`midStd15`)**: Computes the residual between Rec.601 luminance and a separable `9×9` Gaussian (`sigma = 2.2`), filters `16×16` blocks to midtones (`mean in [35, 220]`), and takes the **15th percentile** block RMS—isolating true background/skin noise floor while staying immune to hair, fur, grass, and woven fabrics.
   - **Guard 3 — Dual-Scale Immerkaer Laplacian Gate**: Evaluates Immerkaer's `3×3` high-frequency noise estimator at native (`imm1`) and 2× area-downscaled (`imm2`) scales (`hf = max(imm1, 1.35 * imm2) >= 1.6`). For `>4.2 MP` museum scans (e.g., `8.6 MP`), a centered native `1600×1600` probe runs **before** any downscaling. Clean photos (`midStd15 < 3.6`) bypass untouched with zero extra storage writes.
2. **4.2 MP Zero-Downscale Causal-Halo Striped $O(N)$ Luminance-Guided Filter**:
   - Uses a multi-pass **luminance-guided filter** (He et al., 2010) implemented via separable 1D box means (`Float64` horizontal prefix sums + a `~56 KB` vertical ring buffer) for strict **$O(N)$ complexity independent of kernel radius `r`**. Regions with variance near the measured noise floor smooth cleanly, while high-variance edges (eyelashes, pupils, teeth, lace) stay locked at 1:1 sharpness.
   - Images `>2.0 MP` automatically execute in `<= 2.0 MP` horizontal strips reusing one set of scratch buffers (**`<= 52 MB` peak heap**). Because each guided-filter pass applies two sequential box means (receptive field `2 * r_i`), padding every strip by the exact multi-pass causal halo **`pad = 2 * sum(r_i) + 2`** makes every output pixel **mathematically equivalent to full-frame execution with `0.0 px` seam error**.
   - **Adaptive Tiers**: `3.6 <= midStd15 < 4.8` runs 2-pass Light Auto (`r = 5, 4`); `midStd15 >= 4.8` runs 3-pass Strong Auto (`r = 6, 4, 3`). Users can also pick Light/Strong manually or turn it off to preserve analog film grain.

### Controlled 4-Way 1:1 4K Ablations *(Same 4K Route & Target Resolution)*

![PureFrame 4-way 1:1 4K skin and eyelash comparison — Baseline vs Naive 1024px vs PureFrame Only vs PureFrame + Prompt](./docs/media/pureframe-skin-4way.jpg)

![PureFrame 4-way 1:1 4K eyes and knitwear comparison — Baseline vs Naive 1024px vs PureFrame Only vs PureFrame + Prompt](./docs/media/pureframe-eyes-4way.jpg)

| Benchmark Metric *(49-Master / 116-Render 4K Screening)* | Baseline 4K (No PureFrame) | With THUP PureFrame 4.2 MP | Measured Gain |
| :--- | :---: | :---: | :---: |
| **1950 Mother & Infant (`2048×1959`)** — Flat-Zone `L20` / JPEG Size | `34.62` · `10.63 MB` | **`14.93`** · **`7.97 MB`** | **`-56.9%` worm energy · `-25.0%` bytes** |
| **1880s Cabinet Portrait (`3650×2359`, `8.6 MP`)** — Flat-Zone `L20` | `27.96` · `10.42 MB` | **`12.24`** · **`8.39 MB`** | **`-56.2%` worm energy · `-19.5%` bytes** |
| **1970 Outdoor Portrait (`2048×1355`)** — Cheek Worm-Band FFT | `4170.1` · `11.35 MB` | **`1398.9`** · **`7.71 MB`** | **`-66%` cheek FFT · `-32%` bytes** |
| **Clean Archival Scans (`midStd15 < 3.6`, 19/49 masters)** | Native pass-through | **Bit-for-bit untouched** | **`0` false smoothing · `0` extra R2 writes** |

![THUP PureFrame — 1880s-90s 8.6 MP Cabinet Card Portrait 1:1 4K Comparison (-56.2% flat-zone energy)](./docs/media/pureframe-cabinet-1880s.jpg)

![THUP PureFrame 1:1 4K animated wipe comparison](./docs/media/demo-pureframe-wipe.webp)

> Full paper, mathematical derivations, and all 5 single-variable 4K archival cases -> **[Note 01: THUP PureFrame in `thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering/blob/main/notes/01-pureframe-guided-grain-suppression.md)**

---

## How the Interactive Assistant Works

1. **Offline Photo Inspection (`thup_inspect_photo`)**: Reads local JPEG/PNG/WebP header bytes (`$0`, no account) and returns a 1–3 round `clientGuidedInterview` blueprint.
2. **Adaptive Clickable Q&A on Your Host LLM (`$0` server LLM cost)**: Your coding agent inspects the photo visually with its own multimodal model and shows native clickable options (`ask_question` in **Antigravity / AGY**, `AskUserQuestion` in **Claude Code**, native prompts in **Cursor** & **DSH**), letting you pick either **Free Host-Native Mode** or **THUP.AI 2K/4K**.
3. **Instant Before/After Slider Preview (Works in BOTH Free & Cloud Modes)**:
   - **Standalone Local Slider (`*-compare.html`)**: Written beside your restored file with zero dependencies and zero Base64 bloat — full aspect ratio, drag slider, Side-by-Side, Hold-Before, and `2x`/`4x` zoom offline in any browser.
   - **Inline MCP App Slider (`ui://thup-ai/compare-preview.html`)**: Renders directly inside MCP Apps hosts (such as **Antigravity / AGY** and Claude Desktop) via a session-scoped app-only reader (`thup_app_load_compare_images`) with **zero LLM image token overhead**.

---

## Quick Start (30 Seconds — Zero API Keys!)

Install once with **zero environment variables or API keys**:
- **Free Host-Native Mode** (`thup_inspect_photo` + Q&A + host built-in image editing + `thup_create_compare_preview`) works immediately offline without logging in.
- **Optional 2K/4K Cloud Mode**: The first time you run a cloud 2K/4K restore (or run `npx -y @thup-ai/mcp login`), your browser automatically opens `thup.ai` for **one-click single-device PKCE authorization** (strictly 1 active computer per account; all AI tools on that computer share it; disconnect anytime at [thup.ai/en/dashboard/settings](https://thup.ai/en/dashboard/settings#settings-api-key)).

### Antigravity (`agy`) — Native Plugin + Built-in Free Image Generation
This repo ships native Antigravity plugin files at root (`plugin.json`, `mcp_config.json`, `skills/thup-restore/SKILL.md`).
Add to `~/.gemini/config/mcp_config.json`:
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
Or install under `.agents/plugins/thup-ai/` so `ask_question` popups, Antigravity's built-in free image generator, and the inline MCP App Before/After slider all work together out of the box.

### Claude Code
```text
/plugin marketplace add thup-ai/thup-mcp
/plugin install thup-restore@thup-ai
```
Or add MCP directly:
```bash
claude mcp add --scope user thup-ai -- npx -y @thup-ai/mcp
```

### Cursor (`.cursor/mcp.json`)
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

### DeepSeek Harness (`dsh`)
Merge [`dsh/cordis.patch.yml`](./dsh/cordis.patch.yml) into `~/.dsh/profiles/<profile>/cordis.patch.yml` (or print via `npx -y @thup-ai/mcp config dsh`):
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

### CLI Auth & Config Generator
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore

npx -y @thup-ai/mcp login           # Optional: authorize this computer right away
npx -y @thup-ai/mcp status          # Show local authorization status
npx -y @thup-ai/mcp logout          # Clear saved local authorization

npx -y @thup-ai/mcp config agy      # Antigravity JSON
npx -y @thup-ai/mcp config dsh      # DeepSeek Harness Cordis YAML
npx -y @thup-ai/mcp config cursor   # Cursor JSON
npx -y @thup-ai/mcp config claude   # Claude Code CLI
npx -y @thup-ai/mcp config codex    # Codex CLI
```

---

## Available MCP Tools

| Tool | Auth | Description |
| :--- | :---: | :--- |
| `thup_inspect_photo` | **None (Free / Offline)** | Parse local JPEG/PNG/WebP headers, check size limits, recommend settings, and return the local 1–3 round `clientGuidedInterview` Q&A blueprint. |
| `thup_create_compare_preview` | **None (Free / Offline)** | Generate a standalone `*-compare.html` drag slider and render the inline MCP App Before/After slider (`ui://thup-ai/compare-preview.html`) for any original + restored photo pair (including Free Host-Native Mode outputs). |
| `thup_connect_account` | **Browser sign-in (1 device)** | Open `thup.ai` in your browser to authorize this single computer (replaces any previous computer immediately). |
| `thup_disconnect_account` | **Local** | Remove saved local authorization from this computer. |
| `thup_account_balance` | Auto browser sign-in | Return available purchased THUP.AI credits and 2K (`2 cr`) / 4K (`4 cr`) rates. |
| `thup_quote_restore` | Auto browser sign-in | Stream raw local bytes directly to `api.thup.ai` (zero Base64 in LLM context) and return exact credit quote + signed `quoteToken` (read-only, no charge). |
| `thup_start_restore` | Auto browser sign-in | Deduct quoted credits and start 2K/4K cloud restoration (refuses unless `userConfirmedCost: true`; auto-refunds on failure). |
| `thup_get_restore_result` | Auto browser sign-in | Poll status (`>= 5s`), save finished 2K/4K image to disk, write `*-compare.html`, and open the inline MCP App Before/After slider. |

---

## Bundled Open-Source Imaging Engines (Zero Dependencies · MIT)

In addition to the MCP server and Agent Skill, `@thup-ai/mcp` ships **three production-tested, zero-dependency pure-TypeScript imaging engines** as tree-shakeable subpath exports (browser, Web Worker, Node, Bun, and Cloudflare Workers):

| Subpath Import | What It Solves | Core Algorithm & Measured Performance |
| :--- | :--- | :--- |
| **`@thup-ai/mcp/spot-heal`** | 4K Spot Healing Brush & Clone Stamp (`src/engines/spot-heal`) | Telea Fast Marching Method (`r <= 8`) + Criminisi priority-driven exemplar synthesis + warm-started Red-Black SOR Poisson gradient solver (`~40 ms` at 4K `r = 180`) |
| **`@thup-ai/mcp/align`** | Color-invariant sub-pixel registration for before/after sliders (`src/engines/align`) | 3-level Sobel gradient-magnitude edge pyramid + anisotropic `(sx, sy)` scale search + NCC + quadratic sub-pixel refinement (`~150 ms`, `~1 px` accuracy across B&W->color & `21:9` aspect snaps) |
| **`@thup-ai/mcp/edge-io`** | Zero-OOM GenAI image I/O inside 128 MB edge isolates (`src/engines/edge-io`) | Streaming 64 MB Base64 JSON extractor (auto-discards Gemini `"thought": true` drafts even when `"thought"` follows `inlineData`) + `< 300 KB` streaming 4K PNG mask transcoder |

| `@thup-ai/mcp/spot-heal` — 4K Spot Healing & Clone Stamp | `@thup-ai/mcp/align` — Sub-Pixel Before/After Registration |
| :---: | :---: |
| ![4K Spot Healing Brush & Clone Stamp real before/after](./docs/media/spot-heal-demo.jpg) | ![Sub-pixel Sobel edge-pyramid alignment verification](./docs/media/alignment-verification.jpg) |

```ts
// 1. 4K Spot Healing Brush & Clone Stamp (browser / Web Worker / Node)
import { applySpotHealRoi, rasterizeStrokeMask } from "@thup-ai/mcp/spot-heal";

// 2. Color-invariant Before/After Sub-Pixel Alignment
import { alignResultToOriginal, grayFromRgba } from "@thup-ai/mcp/align";

// 3. 128 MB Edge Worker Streaming Base64 JSON Extractor & 4K PNG Mask Transcoder
import { extractBase64Image, convertAlphaMaskToBinaryRgbPng } from "@thup-ai/mcp/edge-io";
```

---

## More Edge Imaging Engineering (2D FFT Descreening & 3D Camera Orbit)

### 1. Edge-Native 2D FFT Spectral Descreening (`< 45 MB` RAM · `-28%` 4K Latency)
Vintage embossed silk, honeycomb, and halftone prints create periodic carrier grids that cause prompt-only AI descreening to suffer pixel copy-lock and faint residual stippling. Our pure-TypeScript DSP runs a fast `512×512` **2D lattice twin-star check** (`~15–20 ms`, naturally ignoring 1D striped shirts and fences), then packs Red and Green into one complex transform **`IFFT(M · FFT(R + iG)) = (m * R) + i(m * G)`** (2 transforms for 3 RGB channels, `< 45 MB` peak Worker RAM, `< 1%` frequency bins notched)—eliminating the periodic weave before single-image 4K restoration and cutting end-to-end latency from `97 s` to `70 s` (**`-28%`**). -> [Full Note 02](https://github.com/thup-ai/imaging-engineering/blob/main/notes/02-edge-2d-fft-spectral-descreening.md)

| 2D Log-Magnitude Spectrum & Pre-AI Notch Result | 1:1 4K Animated Descreening Wipe |
| :---: | :---: |
| ![2D FFT log-magnitude spectrum and pre-AI descreening result on 1970s embossed silk paper](./docs/media/fft-spectrum-dsp.jpg) | ![2D FFT spectral descreening wipe comparison](./docs/media/demo-fft-descreen.webp) |

### 2. Full-Scene 3D Camera Orbit (Solving Background Pixel-Lock)
When prompting diffusion editors for 3D camera rotations, standard wording like *"frozen 3D scene"* or *"keep everything else unchanged"* triggers 2D layer-preservation priors—making the foreground statue spin on a "turntable" while ~98% of the vaulted hall freezes. Decoupling camera geometry into continuous spherical pose + explicit signed 3D parallax + architecture-specific re-shoot compilation rotates the camera around the entire 3D room without LoRAs or mesh reconstruction. -> [Full Note 03](https://github.com/thup-ai/imaging-engineering/blob/main/notes/03-full-scene-3d-camera-orbit.md)

| Controlled Ablation: Turntable Lock vs. Full-Scene Orbit | Continuous Full-Scene 3D Orbit *(Web Workbench)* |
| :---: | :---: |
| ![Controlled ablation: turntable background pixel-lock vs full-scene 3D camera orbit](./docs/media/3d-turntable-vs-orbit.jpg) | ![Full-scene 3D camera orbit animation](./docs/media/demo-3d-orbit.webp) |

---

## Creator & Media Kit (CC BY 4.0)

All animated WebP demos and 1:1 comparison plates in [`docs/media/`](./docs/media/) and [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering) may be reused, cropped, and edited—including in monetized videos or articles—under **CC BY 4.0** by crediting **THUP.AI** (`https://thup.ai`).

## Companion Research Repository

| Repository | Description | License |
| :--- | :--- | :---: |
| [**`thup-ai/thup-mcp`**](https://github.com/thup-ai/thup-mcp) *(this flagship repo)* | Interactive Photo Restore MCP server, Agent Skill, THUP PureFrame showcase & 3 bundled zero-dependency TS imaging engines (`spot-heal`, `align`, `edge-io`). | MIT |
| [**`thup-ai/imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 empirical imaging engineering notes with 1:1 4K ablations (THUP PureFrame, 2D FFT descreening, 3D orbit, pixel copy-lock, registration, archival trade-offs). *(EN / 中文)* | CC BY 4.0 |

## License

Source code is released under the [MIT License](./LICENSE). Optional hosted 2K/4K restoration services at `https://thup.ai` and `https://api.thup.ai` are governed by [Terms of Service](https://thup.ai/en/terms) and [Acceptable Use Policy](https://thup.ai/en/acceptable-use).
