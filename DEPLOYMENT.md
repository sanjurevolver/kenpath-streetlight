# Hosting the demo

Deploy one Node 22.13+ instance behind HTTPS with a persistent writable volume for SQLite. The Dockerfile is provided for container hosts. The Render blueprint is an example and provisions paid resources if used as written; check hosting costs before applying it.

Set `NODE_ENV=production`, `HOST=0.0.0.0`, `DB_PATH` to a file on the mounted volume, `COOKIE_SECURE=true`, `DEMO_USER=officer`, and a fresh demo-only `DEMO_PASSWORD` of at least 20 characters. Set the password in the host's secret manager and share it privately with reviewers. Never commit credentials or a database file.

Optional: set a server-side `OPENAI_API_KEY` and, if needed, `OPENAI_MODEL`. The workflow still runs without a key and labels suggestions as rule-based templates. Use fictional data only.

After deployment, check `/health`, sign in over HTTPS, complete the walkthrough, and restart the instance to check that case history persists. Sessions are in memory, so reviewers will need to sign in again after a restart.
