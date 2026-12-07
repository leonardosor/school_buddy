# Security Policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Instead, report them privately through GitHub: **Security → Report a vulnerability** on this repository. You should get a response within a week.

Relevant areas include:

- The `/api/insights` route, which calls a paid LLM API, and its usage caps (`web/convex/usage.ts`)
- Anything that could write to or exfiltrate data from the Convex deployment
- Secrets accidentally committed to the repo or its history

## Secrets

- Never commit `.env` files, API keys, or database connection strings.
- `NEXT_PUBLIC_CONVEX_URL` is public by design: the deployment exposes read-only queries plus the usage-cap mutations.
- `ANTHROPIC_API_KEY` must only ever be set as a server-side environment variable.
