# Contributing to Educational Insights

Thanks for helping. This project sits where code, data, and statistics meet, so we welcome contributions on all three: a corrected join or a better confidence interval matters as much as a new feature.

## Find something to work on

1. Browse [ROADMAP.md](ROADMAP.md) and the [open issues](../../issues). `good first issue` is a good place to start.
2. **Comment on the issue before starting** so we can avoid duplicate work and agree on an approach.
3. For anything not on the roadmap, open an issue first and describe what you want to change and why.

## Local setup

```bash
git clone https://github.com/leonardosor/school_buddy.git
cd school_buddy/web
cp .env.local.example .env.local
npm install
npm run dev
```

The default `.env.local` points to a **public, read-only** Convex deployment, so you can work on the app without any accounts. To work on the backend (`web/convex/`), create your own free Convex project with `npx convex dev` and import data from a pipeline run.

Before opening a PR:

```bash
npx tsc --noEmit   # type-check
npm run build      # production build
```

CI runs the same checks on every pull request.

## Workflow

- Fork, then branch from `main` (`data/ncessch-join`, `stats/fisher-ci`, `feat/year-selector`).
- Keep PRs focused: one roadmap deliverable per PR is ideal.
- Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org/) style (`fix:`, `feat:`, `docs:`, `data:`).
- Fill in the PR template, including **how you verified** the change.

## Standards for data & stats changes

These changes alter what readers believe, so they carry a higher bar:

- **Show before/after.** If a change moves any on-screen number (a state average, an r, a school count), include a short table of what changed and why.
- **Cite sources.** Link the dataset, year, table/endpoint, and the definition you used.
- **Document the method.** Add or update a note in `docs/` (create it if needed) explaining definitions, filters, and known limitations.
- **No private data.** Only public sources. Never commit credentials, connection strings, or `.env` files.
- **Mind small samples.** Don't present an estimate without its n; prefer showing uncertainty to hiding it.
- **Language.** The app describes associations. Avoid causal wording ("income causes", "drives") in UI text and AI prompts.

## Code style

- TypeScript strict, React function components, Tailwind for styling.
- Use the colors and tokens in `web/lib/theme.ts` and `web/app/globals.css`; don't hard-code new colors in charts.
- Data magnitude uses the single blue scale; the terracotta accent is for interaction and selection only, never for data.

## Code of conduct

Everyone taking part agrees to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Questions

Open a [discussion or issue](../../issues). There are no silly questions about the data.
