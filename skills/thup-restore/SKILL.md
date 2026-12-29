---
name: thup-restore
description: Restore archival, damaged, faded, halftone, or grainy photographs to 2K/4K using THUP.AI Quick Restore (with THUP PureFrame 4.2 MP worm-artifact suppression and 2D FFT descreening) via the @thup-ai/mcp server. Use when the user asks to restore, de-scratch, denoise, descreen, dehaze, upscale to 2K/4K, or colorize a local photograph.
compatibility: Local photo inspection (thup_inspect_photo) runs offline with zero account. Hosted 2K/4K Quick Restore requires THUP_API_KEY (generated at https://thup.ai/en/dashboard/settings) and purchased THUP.AI credits.
metadata:
  version: "1.0.0"
  homepage: "https://thup.ai"
  repository: "https://github.com/thup-ai/thup-mcp"
---

# THUP.AI Quick Restore Skill

Restore old or damaged photographs directly from Claude Code, Cursor, Codex, or any MCP client using THUP.AI's production Quick Restore pipeline (THUP PureFrame + 2D FFT descreening + 2K/4K archival restoration).

## Local vs. Hosted Tools

| Tool | Account / Credits | Purpose |
| :--- | :--- | :--- |
| `thup_inspect_photo` | **Free (local, offline)** | Inspect local JPEG/PNG/WebP dimensions, size limit, and recommended 2K/4K + PureFrame preset |
| `thup_account_balance` | Requires `THUP_API_KEY` | Check available purchased credits and 2K/4K rates |
| `thup_quote_restore` | Requires `THUP_API_KEY` (read-only) | Upload local photo directly to THUP.AI and return exact credit quote + signed `quoteToken` |
| `thup_start_restore` | **Spends purchased credits** | Submit the quoted Quick Restore job (auto-refunds on failure) |
| `thup_get_restore_result` | Requires `THUP_API_KEY` | Check job status and download finished 2K/4K output directly to disk |

## Mandatory Rules

1. **Always inspect first (optional but fast)**: Call `thup_inspect_photo` to verify the file is JPEG/PNG/WebP and `<= 10 MB` before uploading.
2. **Always quote before spending**: Call `thup_quote_restore` first. Show the user the exact `creditCost` (2 credits for 1K/2K, 4 credits for 4K), target `outputDimensions`, enabled `operations`, and `denoiseMode`.
3. **Never spend credits without explicit user confirmation**: Do NOT call `thup_start_restore` until the user explicitly approves the quoted credit cost. Only then pass `userConfirmedCost: true`.
4. **Handle `OUT_OF_CREDITS` and `MISSING_API_KEY` cleanly**:
   - If `MISSING_API_KEY` is returned, direct the user to `https://thup.ai/en/dashboard/settings` (Settings → API key) to create a `thup_sk_...` key and stop.
   - If `OUT_OF_CREDITS` is returned, display the pricing link `https://thup.ai/en/pricing` (one-time non-expiring credit packs, no subscription) and stop — do not retry with lower resolution unless the user asks.
5. **Respect polite polling**: Wait at least **5 seconds** between `thup_get_restore_result` calls until `state` is `completed` or `failed`. Pass `saveToPath` to write the restored file directly to local disk.
6. **Keep `supplement` in concise English**: If passing an optional `supplement` note, write it in concise English regardless of the conversation language.
7. **Default PureFrame settings**: Keep `denoise` enabled with `denoiseMode: "auto"` by default so clean photographs pass through untouched while grainy archival scans are protected from 4K worm artifacts. Omit `denoise` only if the user explicitly asks to keep original film grain.
