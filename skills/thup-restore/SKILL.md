---
name: thup-restore
description: Interactive photo restoration assistant for AI coding agents via @thup-ai/mcp. Supports a 100% free host-native workflow (offline photo inspection, 1-3 round clickable Q&A, built-in Antigravity/GPT image editing using your own host quota, and interactive Before/After slider preview) plus an optional THUP.AI 2K/4K archival pipeline with zero-key single-device browser authorization.
compatibility: Works with Antigravity (AGY), Claude Code, Cursor, Codex, DeepSeek Harness (DSH), and any MCP client. Free Host-Native Mode (thup_inspect_photo + thup_create_compare_preview + built-in host image editor) requires ZERO account and ZERO sign-in. Optional cloud 2K/4K restoration opens thup.ai automatically in your browser to authorize 1 device (manage/disconnect anytime at https://thup.ai/en/dashboard/settings#settings-api-key).
metadata:
  version: "1.1.0"
  homepage: "https://thup.ai"
  repository: "https://github.com/thup-ai/thup-mcp"
---

# Photo Restore Skill (`@thup-ai/mcp`)

Turn **Antigravity (AGY)**, **Claude Code**, **Cursor**, **Codex**, **DeepSeek Harness (DSH)**, or any MCP client into an interactive photo restoration assistant with two seamless execution modes:

- **Free Host-Native Mode (`$0`, no account, no login)**: Inspect locally, run 1-3 clickable Q&A rounds on your host LLM, restore directly with your host's built-in image generator/editor (e.g., Antigravity `image-generator` or GPT built-in image editing using your own host quota), and inspect the result in an interactive Before/After drag slider.
- **Optional THUP.AI 2K/4K Pipeline (Zero-Key Single-Device Browser Sign-In)**: When you need true 2K/4K archival resolution, anti-worm grain suppression (PureFrame), halftone/silk-paper 2D FFT descreening, or pixel-locked zero framing drift. On first cloud use, `@thup-ai/mcp` automatically opens `thup.ai` in your browser to approve 1 device (strictly 1 active device per account, disconnectable anytime in Settings).

## Local Free vs. Optional Cloud Tools

| Tool | Auth / Credits | Purpose |
| :--- | :--- | :--- |
| `thup_inspect_photo` | **Free (local, offline)** | Parse local JPEG/PNG/WebP dimensions, check size, recommend settings, and return the 1-3 round `clientGuidedInterview` Q&A blueprint |
| `thup_create_compare_preview` | **Free (local, offline)** | Build a standalone offline Before/After slider (`*-compare.html`) and render the inline MCP App drag slider (`ui://thup-ai/compare-preview.html`) for any original + restored image pair |
| `thup_connect_account` | **Browser sign-in (1 device)** | Explicitly open `thup.ai` in your browser to authorize this computer (all cloud tools also trigger this automatically on first use) |
| `thup_disconnect_account` | **Local** | Remove saved local authorization on this computer |
| `thup_account_balance` | Auto browser sign-in | Check available purchased THUP.AI credits and 2K/4K rates |
| `thup_quote_restore` | Auto browser sign-in (read-only) | Stream local photo bytes directly to `api.thup.ai` (zero Base64 bloat) and return exact credit cost + signed `quoteToken` |
| `thup_start_restore` | **Spends purchased credits** | Submit the quoted 2K/4K Quick Restore job (auto-refunds on failure) |
| `thup_get_restore_result` | Auto browser sign-in | Poll job status (`>= 5s`), save finished 2K/4K output to disk, write `*-compare.html`, and open the inline MCP App Before/After slider |

## Adaptive Interactive Workflow (1-3 Clickable Rounds, Zero Extra Server LLM Cost)

1. **Inspect locally first (always free)**:
   - Call `thup_inspect_photo` on the local photo.
   - If your host supports reading images directly, visually inspect the photo yourself so your suggested options match real visible defects (scratches, fading, halftone/silk weave, film grain, or B&W vs. color).
2. **Run 1-3 adaptive clickable Q&A rounds (converge early!)**:
   - Use your host's native interactive choice widget whenever available:
     - **Antigravity (AGY)**: `ask_question`
     - **Claude Code**: `AskUserQuestion`
     - **Cursor / DeepSeek Harness (DSH)**: native interactive prompt
     - **Plain CLI fallback**: concise numbered choices (`1 / 2 / 3`)
   - Follow `clientGuidedInterview` from `thup_inspect_photo`, skipping rounds already answered by the user or irrelevant to the photo:
     - **Round 1 — Damage & Color Intent**: core operations multi-select + colorize vs. monochrome choice (only if photo is B&W/sepia).
     - **Round 2 — Film Grain / Texture**: ask if visible grain/noise matters; otherwise default to `auto`.
     - **Round 3 — Execution Engine**: let the user choose between:
       - **Free — Host Built-in Image Tool (`$0`)**: uses the user's own Antigravity / GPT built-in image quota (no THUP.AI account needed; note that built-in tools typically output ~1K-2K rather than 4K).
       - **THUP.AI 2K / 4K Pipeline**: 2 credits (2K) or 4 credits (4K) for true 4K detail, anti-worm grain control, halftone descreening, and zero framing drift.
   - **Fast-path**: If the user already specified both options and engine up front, skip Q&A rounds cleanly.
3. **Execute the chosen track**:
   - **Track A — Free Host-Native Mode (`host_free`)**:
     1. Translate the user's chosen Q&A answers into a concise, plain-English restoration request (keep original framing, faces, and readable text intact).
     2. Call your host's built-in image editing/generation tool (e.g., `image-generator` in Antigravity / AGY, or built-in GPT image editing) using the local photo as reference and save the restored image to disk. *(If your host has no built-in image editor, give the user the concise English brief so they can run it anywhere, or offer to switch to Track B.)*
     3. Immediately call **`thup_create_compare_preview(originalPath, restoredPath)`** so the user gets both the offline `*-compare.html` slider and the inline MCP App Before/After slider in supporting hosts.
   - **Track B — Optional THUP.AI 2K/4K Mode (`thup_4k` / `thup_2k`)**:
     1. Call `thup_quote_restore` first (if this computer is not authorized yet, `@thup-ai/mcp` automatically opens `thup.ai` in the browser for one-click single-device approval) and show exact `creditCost` + `outputDimensions` in a confirmation prompt (**Confirm & Restore** vs **Cancel**).
     2. **NEVER** call `thup_start_restore` without explicit user approval (`userConfirmedCost: true`).
     3. Poll `thup_get_restore_result` (`>= 5s` interval) with `saveToPath` — it saves the 2K/4K file to disk, writes `*-compare.html`, and opens the inline MCP App Before/After slider.

## Error & Formatting Rules

- **`AUTH_CANCELLED` / `AUTH_TIMEOUT` / `AUTH_BROWSER_UNAVAILABLE`** (Track B only): Offer either **Free Host-Native Mode** right now (`$0`) OR calling `thup_connect_account` / running `npx -y @thup-ai/mcp login` to complete single-device browser approval.
- **`OUT_OF_CREDITS`** (Track B only): Show `https://thup.ai/en/pricing` (one-time non-expiring credit packs, no subscription) or offer Free Host-Native Mode — do not silently downgrade resolution unless asked.
- **English `supplement` only**: Write optional `supplement` notes for `thup_quote_restore` in concise English regardless of conversation language.
