---
name: thup-restore
description: Restore archival, damaged, faded, halftone, or grainy photographs to 2K/4K using THUP.AI Quick Restore (THUP PureFrame 4.2 MP + 2D FFT descreening) via @thup-ai/mcp. Guides the host agent's own LLM through 1-3 adaptive clickable multiple-choice rounds (zero extra server LLM cost) before quoting and restoring.
compatibility: Works with Antigravity (AGY), Claude Code, Cursor, Codex, DeepSeek Harness (DSH), and any MCP client. Local photo inspection (thup_inspect_photo) runs offline with zero account; hosted 2K/4K Quick Restore requires THUP_API_KEY (https://thup.ai/en/dashboard/settings) and purchased THUP.AI credits.
metadata:
  version: "1.0.0"
  homepage: "https://thup.ai"
  repository: "https://github.com/thup-ai/thup-mcp"
---

# THUP.AI Quick Restore Skill

Restore old, faded, scratched, halftone, or grainy photographs directly from **Antigravity (AGY)**, **Claude Code**, **Cursor**, **Codex**, **DeepSeek Harness (DSH)**, or any MCP client using THUP.AI's production Quick Restore pipeline (THUP PureFrame 4.2 MP + edge-native 2D FFT descreening + 2K/4K archival restoration).

## Local vs. Hosted Tools

| Tool | Account / Credits | Purpose |
| :--- | :--- | :--- |
| `thup_inspect_photo` | **Free (local, offline, $0 LLM)** | Parse local JPEG/PNG/WebP dimensions, verify `<= 10 MB`, recommend 2K/4K + PureFrame Auto, and return the 1-3 round `clientGuidedInterview` blueprint |
| `thup_account_balance` | Requires `THUP_API_KEY` | Check available purchased credits and 2K/4K rates |
| `thup_quote_restore` | Requires `THUP_API_KEY` (read-only) | Stream local photo bytes directly to `api.thup.ai` (zero Base64 bloat) and return exact credit cost + signed `quoteToken` |
| `thup_start_restore` | **Spends purchased credits** | Submit the quoted Quick Restore job (auto-refunds on failure) |
| `thup_get_restore_result` | Requires `THUP_API_KEY` | Poll job status (`>= 5s`), save finished 2K/4K output directly to disk, generate a zero-dependency local Before/After slider (`*-compare.html`), and render an inline interactive MCP App slider in supporting hosts (e.g., Antigravity / AGY) |

## Host-LLM Interactive Q&A Workflow (1-3 Adaptive Rounds, Zero Server LLM Cost)

Your host coding agent already has its own multimodal LLM—do **not** rely on any extra server-side LLM analysis endpoint. Follow this lightweight adaptive flow:

1. **Inspect locally first**:
   - Call `thup_inspect_photo` on the local file (free, offline, verifies `<= 10 MB` and gives `recommendation` + `clientGuidedInterview`).
   - If your host supports reading images directly, inspect the local photo visually yourself so your choices match actual visible defects (scratches, yellowing, halftone print weave, film grain, or B&W vs. color).
2. **Run 1-3 adaptive clickable multiple-choice rounds (converge early!)**:
   - Use your host client's **native interactive choice popup** whenever available:
     - **Antigravity (AGY)**: `ask_question` tool (supports multi-select & single-select cards with `(Recommended)` labels)
     - **Claude Code**: `AskUserQuestion` tool
     - **Cursor / DeepSeek Harness (DSH)**: native interactive selection prompt
     - **Plain CLI fallback**: concise numbered choices (`1 / 2 / 3`)
   - Follow the `clientGuidedInterview` rounds from `thup_inspect_photo`, **skipping any round that is unnecessary or already answered by the user**:
     - **Round 1 — Damage & Color Intent**: core operations multi-select (`damage_cleanup`, `clarity`, `color_correction`, plus `descreen` if halftone/silk-paper texture is visible, `dehaze` if foggy, `lighting_glare` if glare/flash spots appear) + B&W colorization choice (`colorizeStyle`: `natural` / `warm_vintage` / `soft_pastel` vs `monochromeTone`: `clean_bw` / `warm_sepia`) **only if the photo is monochrome/faded sepia**.
     - **Round 2 — Film Grain / Texture (`THUP PureFrame`)**: ask if the photo shows noticeable grain/noise or if the user cares about texture (`auto` Recommended / `light` / `strong` / `off`); otherwise default to `denoise` + `denoiseMode: "auto"` and merge straight into the final round.
     - **Round 3 — Output Resolution & Format**: `4K (4 credits)` vs `2K (2 credits)` vs `1K (2 credits)` and `JPEG` vs `PNG` (skip if user already stated resolution/format).
   - **Fast-path**: If the user gave complete explicit instructions up front (e.g., *"Restore grandpa.jpg to 4K, natural colorize, PureFrame Auto"*), skip Q&A rounds entirely and go straight to Step 3!
3. **Quote before spending (mandatory)**:
   - Call `thup_quote_restore` with the chosen parameters.
   - Present a clean confirmation popup or prompt showing the exact `creditCost` (2 credits for 1K/2K, 4 credits for 4K), `outputDimensions`, enabled `operations`, and `denoiseMode` — with explicit **Confirm & Restore** vs **Cancel** choices.
4. **Never spend credits without explicit user confirmation**:
   - Only call `thup_start_restore` with `userConfirmedCost: true` AFTER the user approves the exact quoted cost.
5. **Poll politely, save to disk & present Before/After preview**:
   - Wait at least **5 seconds** between `thup_get_restore_result` calls until `state` is `completed` or `failed`.
   - Pass `saveToPath` so the restored 2K/4K image is written directly to local disk (never inline Base64).
   - `thup_get_restore_result` automatically writes a standalone interactive Before/After drag-slider HTML file (`compareHtmlPath`, zero dependencies) beside the output AND triggers the inline MCP App interactive comparison widget (`ui://thup-ai/compare-preview.html`) in hosts that support MCP Apps (such as Antigravity / AGY). Share both `savedPath` and `compareHtmlPath` with the user.

## Error & Formatting Rules

- **`MISSING_API_KEY`**: Direct the user to `https://thup.ai/en/dashboard/settings` (Settings → API key) to create a `thup_sk_...` key and stop.
- **`OUT_OF_CREDITS`**: Show `https://thup.ai/en/pricing` (one-time non-expiring credit packs, no subscription) and stop — do not silently downgrade resolution unless the user asks.
- **English `supplement` only**: If passing an optional `supplement` note to `thup_quote_restore`, write it in concise English regardless of the user's conversation language.
- **Default PureFrame**: Keep `denoise` enabled with `denoiseMode: "auto"` by default so clean photos pass through untouched while grainy archival scans avoid 4K worm artifacts. Omit `denoise` only if the user explicitly asks to preserve raw film grain.
