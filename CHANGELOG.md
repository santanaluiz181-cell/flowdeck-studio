# Changelog

## 0.1.0 (2026-12-27)

- Initial release of `flowdeck-studio` (MCP App server + CLI).
- Inline obsidian studio UI (`ui://flowdeck/app.html`) inspired by Google Flow (`#0c0c0d` canvas, single-file Vite bundle, dark/light theme support).
- 6 model-visible MCP tools: `flowdeck_status`, `flowdeck_login`, `flowdeck_generate_image`, `flowdeck_generate_video`, `flowdeck_job`, `flowdeck_studio`.
- 4 app-only MCP tools: `app_job_status`, `app_get_media`, `app_list_library`, `app_delete_item`.
- `flow` backend: pure UI Chrome CDP automation (`playwright-core`) with dedicated profile, selector registry with fallbacks, `flowdeck doctor`, credit quote guard, and challenge detection (`NeedsUserError`).
- `gemini_api` backend: official `@google/genai >= 3.8.0` Interactions API (`v1beta`) integration for `gemini-nano-banana-3` (image) and `gemini-omni-1.2-flash` (video), plus error redaction and mocked unit tests.
- `mock` backend: local zero-credit cinematic SVG generator for testing galleries and async video polling.
- Multi-client CLI: `flowdeck serve | status | login | doctor | setup [--client ...] [--write antigravity]`.
