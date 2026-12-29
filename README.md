# THUP.AI MCP — Archival 2K/4K Photo Restoration for AI Agents

**Connect Antigravity (AGY), Claude Code, Cursor, Codex, DeepSeek Harness (DSH), or any MCP client to [THUP.AI](https://thup.ai) Quick Restore — powered by THUP PureFrame (4.2 MP zero-downscale worm-artifact suppression) and edge-native 2D FFT descreening — with adaptive client-LLM clickable Q&A (`$0` server LLM cost) and free offline photo inspection.**

<p align="left">
  <img src="./docs/media/icons/agy.svg" alt="Antigravity (AGY)" height="30" />
  <img src="./docs/media/icons/claude-code.svg" alt="Claude Code" height="30" />
  <img src="./docs/media/icons/cursor.svg" alt="Cursor" height="30" />
  <img src="./docs/media/icons/codex.svg" alt="Codex" height="30" />
  <img src="./docs/media/icons/dsh.svg" alt="DSH (DeepSeek)" height="30" />
  <img src="./docs/media/icons/mcp.svg" alt="MCP Standard" height="30" />
</p>

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Try THUP.AI Web](https://thup.ai) · [Live 4K Gallery](https://thup.ai/en/gallery) · [Get API Key](https://thup.ai/en/dashboard/settings) · [llms.txt](https://thup.ai/llms.txt)

![THUP.AI MCP Interactive Agent CLI Demo — Client-LLM Multi-Choice Popup, Exact Credit Quote, Inline Harbor Family Before/After Slider](./docs/media/demo-mcp-workflow.webp)

### 1:1 Native Detail Output Proof *(Click to Inspect Full-Size Pixels)*

[![THUP.AI Quick Restore 1:1 Native Detail Comparison — Harbor Family Portrait](./docs/media/harbor-family-1to1-detail.webp)](https://thup.ai/en/gallery/harbor-family-portrait)

---

## Native Client-LLM Interactive Q&A + Instant Before/After Preview

Instead of charging extra server-side LLM tokens to analyze your photo, `@thup-ai/mcp` runs an **adaptive 1–3 round decision workflow directly on your host agent's own LLM**, followed by an **interactive Before/After comparison slider**:

1. **Offline Inspection (`thup_inspect_photo`)**: Reads local JPEG/PNG/WebP header bytes (`$0`, no account) and returns a structured `clientGuidedInterview` blueprint tailored to the photo's resolution.
2. **Host Native Clickable Popups**: Your agent inspects the image visually with its own multimodal model and renders native interactive multiple-choice cards (`ask_question` in **Antigravity / AGY**, `AskUserQuestion` in **Claude Code**, native prompts in **Cursor** & **DSH**, or numbered choices in plain CLI) — converging early in 1–2 rounds or skipping Q&A completely when you already specified exact options.
3. **Explicit Spend Guard (`thup_quote_restore` -> `thup_start_restore`)**: Streams raw local image bytes straight to `https://api.thup.ai` (zero Base64 token bloat in LLM context), displays exact credit cost (`2 cr` for 1K/2K, `4 cr` for 4K), and refuses to execute unless you explicitly confirm (`userConfirmedCost: true`).
4. **Instant Before/After Compare Preview (`thup_get_restore_result`)**:
   - **Standalone Local Slider (`*-compare.html`)**: Automatically written alongside every restored image with zero dependencies and zero Base64 duplication — full aspect ratio, drag slider, Side-by-Side, Hold-Before, and `2x`/`4x` zoom offline in any browser (works on AGY, Claude Code, Cursor, Codex, and DSH).
   - **Inline MCP App Slider (`ui://thup-ai/compare-preview.html`)**: In hosts that support MCP Apps (such as **Antigravity / AGY** and Claude Desktop), an interactive Before/After drag slider renders directly inside the conversation via a hidden session-scoped app-only reader (`thup_app_load_compare_images`) with **zero LLM image token overhead**.

---

## See THUP.AI Engines in Action

Every Quick Restore run triggered through `@thup-ai/mcp` executes on **[THUP.AI](https://thup.ai)**'s production imaging pipeline:

| THUP PureFrame 4.2 MP — Worm-Artifact Suppression (`-56.9%`) | Edge-Native 2D FFT Descreening — Silk Paper (`-28%` latency) |
| :---: | :---: |
| [![THUP PureFrame 1:1 4K wipe comparison](./docs/media/demo-pureframe-wipe.webp)](https://thup.ai/en/gallery/newborn-welcome-1950) | [![2D FFT spectral descreening wipe comparison](./docs/media/demo-fft-descreen.webp)](https://thup.ai/en/gallery) |
| **Full-Scene 3D Camera Orbit** *(Web Workbench)* | **Client-LLM Interactive Popup + Inline Before/After Slider** |
| [![Full-scene 3D camera orbit animation](./docs/media/demo-3d-orbit.webp)](https://thup.ai) | [![MCP interactive workflow demo](./docs/media/demo-mcp-workflow.webp)](https://thup.ai/en/gallery/harbor-family-portrait) |

---

## Local Free vs. Hosted Cloud (Open-Core Boundary)

No Cloudflare Worker setup, no Docker container, and no upstream model API keys required:

| Layer | Account / Credits | Where It Runs | What It Does |
| :--- | :--- | :--- | :--- |
| **`thup_inspect_photo` + `clientGuidedInterview`** | **Free (no account, `$0` LLM)** | 100% local on your machine | Parses local JPEG/PNG/WebP header bytes, checks `<= 10 MB` limit, recommends 2K/4K + PureFrame Auto, and supplies the 1–3 round Q&A blueprint for your host agent LLM. |
| **Companion OSS DSP Libraries** | **Free (MIT)** | 100% local / browser / edge | [`@thup-ai/spot-heal`](https://github.com/thup-ai/spot-heal), [`@thup-ai/before-after-align`](https://github.com/thup-ai/before-after-align), [`@thup-ai/edge-genai-image-io`](https://github.com/thup-ai/edge-genai-image-io). |
| **Quick Restore (`thup_quote_restore` -> `thup_start_restore` -> `thup_get_restore_result`)** | **Paid credits** (`THUP_API_KEY`) | Hosted at `https://api.thup.ai` | Full closed-source THUP.AI Quick Restore pipeline: safety check, 2D FFT descreening, THUP PureFrame 4.2 MP pre-filter, 2K (`2 credits`) or 4K (`4 credits`) archival restoration, and automatic 100% refund on failure. |

> **Strict Key Isolation**: Personal API keys (`thup_sk_...`) are scoped exclusively to **paid Quick Restore** (cannot consume free 1K quota, change account settings, or reach admin routes).

---

## Quick Start (1 Minute)

### Step 1: Create your Personal API Key *(skip if only using offline `thup_inspect_photo`)*
1. Sign in at **[thup.ai/en/dashboard/settings](https://thup.ai/en/dashboard/settings)** → open **API key (MCP & CLI)** → click **Generate API key**.
2. Copy your `thup_sk_...` key (shown once; rotate or revoke anytime).
3. Top up non-expiring credit packs (one-time purchase, no subscription) at **[thup.ai/en/pricing](https://thup.ai/en/pricing)**.

### Step 2: Connect Your AI Agent

#### Antigravity (`agy`)
This repository ships native Antigravity plugin files at root (`plugin.json`, `mcp_config.json`, `skills/thup-restore/SKILL.md`).
Add to `~/.gemini/config/mcp_config.json` (or print it via `npx -y @thup-ai/mcp config agy`):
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
Or clone/install the repo as an Antigravity plugin under `.agents/plugins/thup-ai/` (with `THUP_API_KEY` exported in your shell) so both `@thup-ai/mcp` and the `thup-restore` skill load together with native `ask_question` popups.

#### Claude Code
Install the plugin (bundles the `thup-restore` Agent Skill + `@thup-ai/mcp` server with native `AskUserQuestion` popups):
```text
/plugin marketplace add thup-ai/thup-mcp
/plugin install thup-restore@thup-ai
```
Or add the MCP server directly:
```bash
claude mcp add --scope user thup-ai -e THUP_API_KEY=thup_sk_YOUR_KEY -- npx -y @thup-ai/mcp
```

#### Cursor
Add to `.cursor/mcp.json` (or print via `npx -y @thup-ai/mcp config cursor`):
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

#### DeepSeek Harness (`dsh`)
Merge [`dsh/cordis.patch.yml`](./dsh/cordis.patch.yml) into `~/.dsh/profiles/<profile>/cordis.patch.yml` (or print via `npx -y @thup-ai/mcp config dsh`) and export `THUP_API_KEY` in your shell:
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

#### Agent Skill Only (`skills.sh`) & CLI Config Generator
```bash
# Install the cross-client SKILL.md
npx skills add thup-ai/thup-mcp --skill thup-restore

# Print ready-to-paste config for any client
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
| `thup_inspect_photo` | None (Offline) | Parse local JPEG/PNG/WebP header bytes, check `<= 10 MB` limit, recommend 2K/4K + PureFrame Auto, and return the local 1–3 round `clientGuidedInterview` Q&A blueprint (`$0` server LLM). |
| `thup_account_balance` | `THUP_API_KEY` | Return available purchased credits and 2K (`2 cr`) / 4K (`4 cr`) rates. |
| `thup_quote_restore` | `THUP_API_KEY` | Stream local photo bytes directly to `api.thup.ai` (zero Base64 in LLM context) and return exact credit cost + signed `quoteToken` (read-only, no charge). |
| `thup_start_restore` | `THUP_API_KEY` | Deduct quoted credits and launch Quick Restore (requires `userConfirmedCost: true`). Supports `denoise` (`auto`/`light`/`strong`), `damage_cleanup`, `clarity`, `color_correction`, `colorize` (`natural`/`warm_vintage`/`soft_pastel`), `monochromeTone` (`clean_bw`/`warm_sepia`), `lighting_glare`, `descreen`, `dehaze`, and English `supplement`. |
| `thup_get_restore_result` | `THUP_API_KEY` | Poll job status (`>= 5s` interval), download finished 2K/4K image to `saveToPath`, auto-generate local `*-compare.html` slider, and render the inline MCP App slider (`ui://thup-ai/compare-preview.html`) in supporting hosts. |

---

## Creator & Media Kit (CC BY 4.0)

Making a YouTube video, blog post, newsletter, or social thread about **THUP.AI**, **THUP PureFrame**, or AI photo restoration engineering?

You are welcome to reuse, crop, and edit all animated WebP demos in [`docs/media/`](./docs/media/) and all 1:1 4K comparison plates in [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering)—**including in monetized content**—under **CC BY 4.0**. Simply credit **THUP.AI** and link `https://thup.ai` (no separate permission needed).

---

## THUP.AI Open-Source Ecosystem

| Repository | Description | License |
| :--- | :--- | :---: |
| [**`thup-mcp`**](https://github.com/thup-ai/thup-mcp) | Official Quick Restore MCP server & Agent Skill (`@thup-ai/mcp`) for Antigravity (AGY), Claude Code, Cursor, Codex, and DSH. | MIT |
| [**`imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 empirical imaging engineering notes with 1:1 4K crops (THUP PureFrame, 2D FFT descreening, 3D orbit, pixel copy-lock, registration, archival model trade-offs). *(EN / 中文)* | CC BY 4.0 |
| [**`spot-heal`**](https://github.com/thup-ai/spot-heal) | Zero-dependency pure-TS 4K Spot Healing Brush & Clone Stamp engine (Telea FMM + Criminisi exemplar + Red-Black SOR Poisson, ~40 ms at 4K). | MIT |
| [**`before-after-align`**](https://github.com/thup-ai/before-after-align) | Zero-dependency color-invariant Sobel edge-pyramid sub-pixel registration kernel for before/after comparison sliders. | MIT |
| [**`edge-genai-image-io`**](https://github.com/thup-ai/edge-genai-image-io) | Zero-OOM streaming Base64 JSON extractor (auto-discarding Gemini thought drafts) and `< 300 KB` 4K PNG mask transcoder for 128 MB edge workers. | MIT |

---

## FAQ

**Does `@thup-ai/mcp` require me to host my own Cloudflare Worker or model keys?**
No. `@thup-ai/mcp` is a zero-dependency local stdio bridge that talks directly to THUP.AI's production endpoint (`https://api.thup.ai`) using your personal `THUP_API_KEY`.

**Does the interactive 1–3 round Q&A cost extra THUP.AI credits or server LLM calls?**
No (`$0` server LLM cost). Your host coding agent's own multimodal LLM inspects the photo and renders native clickable choice popups (`ask_question` in AGY, `AskUserQuestion` in Claude Code, Cursor/DSH prompts) using the offline `clientGuidedInterview` blueprint from `thup_inspect_photo`.

**Are my photos sent through the LLM context window as Base64 during upload/download?**
No. `thup_quote_restore` streams raw local bytes directly from disk to `api.thup.ai`, and `thup_get_restore_result` writes the restored 2K/4K image straight back to local disk.

**What happens if a restoration fails or I run out of credits?**
Failed restorations refund 100% of reserved credits automatically. If your balance is insufficient, `thup_quote_restore` returns `OUT_OF_CREDITS` with a direct link to [thup.ai/en/pricing](https://thup.ai/en/pricing).

## License

Source code in this repository is released under the [MIT License](./LICENSE). Hosted restoration services at `https://thup.ai` and `https://api.thup.ai` are governed by [THUP.AI Terms of Service](https://thup.ai/en/terms) and [Acceptable Use Policy](https://thup.ai/en/acceptable-use).
