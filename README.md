# THUP.AI MCP — Archival 2K/4K Photo Restoration for AI Agents

**Connect Claude Code, Cursor, Codex, or any MCP client to [THUP.AI](https://thup.ai) Quick Restore — powered by THUP PureFrame (4.2 MP zero-downscale worm-artifact suppression) and edge-native 2D FFT descreening — plus free offline photo inspection.**

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Try THUP.AI Web](https://thup.ai) · [Live 4K Gallery](https://thup.ai/en/gallery) · [Get API Key](https://thup.ai/en/dashboard/settings) · [llms.txt](https://thup.ai/llms.txt)

![THUP.AI MCP Terminal Walkthrough — Inspect, Quote, Confirm, Restore 4K](./docs/media/demo-mcp-workflow.gif)

---

## See THUP.AI Engines in Action

Every Quick Restore run triggered through `@thup-ai/mcp` executes on **[THUP.AI](https://thup.ai)**'s production imaging pipeline—automatically applying deterministic pre-filtering before 2K/4K restoration without ever exposing your local files as bloated Base64 tokens in LLM context:

| THUP PureFrame 4.2 MP — Worm-Artifact Suppression (`-56.9%`) | Edge-Native 2D FFT Descreening — Silk Paper (`-28%` latency) |
| :---: | :---: |
| [![THUP PureFrame 1:1 4K wipe comparison](./docs/media/demo-pureframe-wipe.gif)](https://thup.ai/en/gallery/newborn-welcome-1950) | [![2D FFT spectral descreening wipe comparison](./docs/media/demo-fft-descreen.gif)](https://thup.ai/en/gallery) |
| **Full-Scene 3D Camera Orbit** *(Web Workbench)* | **Zero-Dependency Local + Cloud MCP Flow** |
| [![Full-scene 3D camera orbit animation](./docs/media/demo-3d-orbit.gif)](https://thup.ai) | [![MCP quick restore workflow](./docs/media/demo-mcp-workflow.gif)](https://thup.ai/en/dashboard/settings) |

---

## Local Free vs. Hosted Cloud (Open-Core Boundary)

No Cloudflare Worker setup, no Docker container, and no upstream API keys required:

| Layer | Account / Credits | Where It Runs | What It Does |
| :--- | :--- | :--- | :--- |
| **`thup_inspect_photo`** | **Free (no account)** | 100% local on your machine | Inspects local JPEG/PNG/WebP dimensions, aspect ratio, file size limit (`<= 10 MB`), and recommends 2K/4K + PureFrame Auto settings. |
| **Companion OSS DSP Libraries** | **Free (MIT)** | 100% local / browser / edge | [`@thup-ai/spot-heal`](https://github.com/thup-ai/spot-heal), [`@thup-ai/before-after-align`](https://github.com/thup-ai/before-after-align), [`@thup-ai/edge-genai-image-io`](https://github.com/thup-ai/edge-genai-image-io). |
| **Quick Restore (`thup_quote_restore` → `thup_start_restore` → `thup_get_restore_result`)** | **Paid credits** (`THUP_API_KEY`) | Hosted at `https://api.thup.ai` | Full closed-source THUP.AI Quick Restore pipeline: safety check, 2D FFT descreening, THUP PureFrame 4.2 MP pre-filter, 2K (`2 credits`) or 4K (`4 credits`) archival restoration, and automatic refund on failure. |

> **Built-in Spend Protection**: `thup_start_restore` refuses to execute unless `userConfirmedCost: true` is passed after showing the exact signed credit quote from `thup_quote_restore`. API keys are scoped strictly to **paid Quick Restore only** (cannot access free 1K quota, account settings, or admin endpoints).

---

## Quick Start (1 Minute)

### Step 1: Create your Personal API Key *(skip if only using offline `thup_inspect_photo`)*
1. Sign in at **[thup.ai/en/dashboard/settings](https://thup.ai/en/dashboard/settings)** → open **API key (MCP & CLI)** → click **Generate API key**.
2. Copy your `thup_sk_...` key (shown once; can be rotated or revoked anytime).
3. Top up non-expiring credit packs (one-time purchase, no subscription) at **[thup.ai/en/pricing](https://thup.ai/en/pricing)**.

### Step 2: Connect Your AI Agent

#### Claude Code
Install the plugin (bundles the `thup-restore` Agent Skill + `@thup-ai/mcp` server):
```text
/plugin marketplace add thup-ai/thup-mcp
/plugin install thup-restore@thup-ai
```
Or add the MCP server directly:
```bash
claude mcp add --scope user thup-ai -e THUP_API_KEY=thup_sk_YOUR_KEY -- npx -y @thup-ai/mcp
```

#### Cursor
Add to `.cursor/mcp.json` (or install from `.cursor-plugin/`):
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

#### Agent Skill Only (`skills.sh`)
```bash
npx skills add thup-ai/thup-mcp --skill thup-restore
```

#### Generic MCP Clients
Print ready-to-paste JSON anytime with:
```bash
npx -y @thup-ai/mcp config
```

---

## Available MCP Tools

| Tool | Auth | Description |
| :--- | :---: | :--- |
| `thup_inspect_photo` | None (Offline) | Parse local JPEG/PNG/WebP header bytes, check `<= 10 MB` limit, recommend 2K/4K + PureFrame Auto. |
| `thup_account_balance` | `THUP_API_KEY` | Return available purchased credits and 2K (`2 cr`) / 4K (`4 cr`) rates. |
| `thup_quote_restore` | `THUP_API_KEY` | Stream local photo bytes directly to `api.thup.ai` (zero Base64 in LLM context) and return exact credit cost + signed `quoteToken` (read-only, no charge). |
| `thup_start_restore` | `THUP_API_KEY` | Deduct quoted credits and launch Quick Restore (requires `userConfirmedCost: true`). Supports `denoise` (`auto`/`light`/`strong`), `damage_cleanup`, `clarity`, `color_correction`, `colorize` (`natural`/`warm_vintage`/`soft_pastel`), `lighting_glare`, `descreen`, `dehaze`, and English `supplement`. |
| `thup_get_restore_result` | `THUP_API_KEY` | Poll job status (`>= 5s` interval) and download finished 2K/4K image directly to `saveToPath` on disk. |

---

## Creator & Media Kit (CC BY 4.0)

Making a YouTube video, blog post, newsletter, or social thread about **THUP.AI**, **THUP PureFrame**, or AI photo restoration engineering?

You are welcome to reuse, crop, and edit all animated GIFs in [`docs/media/`](./docs/media/) and all 1:1 4K comparison plates in [`thup-ai/imaging-engineering`](https://github.com/thup-ai/imaging-engineering)—**including in monetized content**—under **CC BY 4.0**. Simply credit **THUP.AI** and link `https://thup.ai` (no separate permission needed).

---

## THUP.AI Open-Source Ecosystem

| Repository | Description | License |
| :--- | :--- | :---: |
| [**`thup-mcp`**](https://github.com/thup-ai/thup-mcp) | Official Quick Restore MCP server & Agent Skill (`@thup-ai/mcp`) for Claude Code, Cursor, and Codex. | MIT |
| [**`imaging-engineering`**](https://github.com/thup-ai/imaging-engineering) | 6 empirical imaging engineering notes with 1:1 4K crops (THUP PureFrame, 2D FFT descreening, 3D orbit, pixel copy-lock, registration, archival model trade-offs). *(EN / 中文)* | CC BY 4.0 |
| [**`spot-heal`**](https://github.com/thup-ai/spot-heal) | Zero-dependency pure-TS 4K Spot Healing Brush & Clone Stamp engine (Telea FMM + Criminisi exemplar + Red-Black SOR Poisson, ~40 ms at 4K). | MIT |
| [**`before-after-align`**](https://github.com/thup-ai/before-after-align) | Zero-dependency color-invariant Sobel edge-pyramid sub-pixel registration kernel for before/after comparison sliders. | MIT |
| [**`edge-genai-image-io`**](https://github.com/thup-ai/edge-genai-image-io) | Zero-OOM streaming Base64 JSON extractor (auto-discarding Gemini thought drafts) and `< 300 KB` 4K PNG mask transcoder for 128 MB edge workers. | MIT |

---

## FAQ

**Does `@thup-ai/mcp` require me to host my own Cloudflare Worker or model keys?**
No. `@thup-ai/mcp` is a zero-dependency local stdio bridge that talks directly to THUP.AI's production endpoint (`https://api.thup.ai`) using your personal `THUP_API_KEY`.

**Are my photos sent through the LLM context window as Base64?**
No. `thup_quote_restore` reads raw image bytes directly from your disk and streams them to `api.thup.ai`, and `thup_get_restore_result` writes the finished 2K/4K image straight to disk. Zero image bytes bloat your LLM tokens.

**What happens if a restoration fails or I run out of credits?**
Failed restorations refund 100% of reserved credits automatically. If your balance is insufficient, `thup_quote_restore` returns `OUT_OF_CREDITS` with a direct link to [thup.ai/en/pricing](https://thup.ai/en/pricing).

**Can I use the interactive web workbench instead?**
Yes—upload, compare 1:1, fine-tune 15 non-destructive sliders, use browser-local Spot Heal / Clone Stamp, or run Creative Editing at **[https://thup.ai](https://thup.ai)**.

## License

Source code in this repository is released under the [MIT License](./LICENSE). Hosted restoration services at `https://thup.ai` and `https://api.thup.ai` are governed by [THUP.AI Terms of Service](https://thup.ai/en/terms) and [Acceptable Use Policy](https://thup.ai/en/acceptable-use).
