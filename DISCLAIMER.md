# Disclaimer

FlowDeck (`flowdeck-studio`) is an independent, unofficial open-source project and is **not** affiliated with, endorsed by, or sponsored by Google LLC.

- **Pure UI automation only:** The `flow` backend drives a local Chrome window launched with a dedicated user profile over CDP (`playwright-core`). It does **not** mint or replay reCAPTCHA tokens, call private Google Flow RPC endpoints, or attempt to bypass verification challenges.
- **Human-in-the-loop:** If Google displays a sign-in screen or verification challenge, FlowDeck pauses and asks you to complete it manually in the Chrome window.
- **Credit guard:** Before clicking Generate, FlowDeck reads the credit quote displayed in the UI and aborts if it is unreadable or exceeds your configured `max_credits` (defaults: `5` for images, `20` for video).
- **Account responsibility:** You are responsible for ensuring your use of Google Flow and the Gemini API complies with applicable Google Terms of Service, regional availability rules, and content policies.
- **API keys:** When using the `gemini_api` backend, keys are read solely from the `GEMINI_API_KEY` environment variable and are never logged, persisted, or bundled.
