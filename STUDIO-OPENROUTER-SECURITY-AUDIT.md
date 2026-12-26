# STUDIO — OPENROUTER SECURITY AUDIT
- `OPENROUTER_API_KEY` is read server-side only; never exposed to browser code or LibreChat client config.
- `OPENROUTER_ENV_PRESENT=False` in the current environment; no credentials are hardcoded or logged.
