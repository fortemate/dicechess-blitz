# Dice Chess Blitz

This TypeScript browser game runs as a site, an installed PWA and a single offline HTML file.
Read the relevant part of README.md and the closest tests before editing. Keep player-facing
copy, comments, commits and PRs in English.

## Project map

- `src/main.ts` coordinates screens and shared dialogs. Keep feature behavior in its module.
- `src/booth-ui.ts` manages the station, `src/booth.ts` local records and `src/spectator.ts` the read-only mirror.
- `src/game.ts`, `src/rules.ts` and `src/score.ts` handle play. Use the installed Dice Chess engine.
- `src/daily*.ts` and `src/online.ts` coordinate online attempts. Server code lives in `worker/`.
- `tests/` uses Node's test runner. Browser flows live in `e2e/`. Built Worker tests live in `worker-tests/`.

## Verification

Use Node.js 26 and `npm ci --ignore-scripts` in a fresh checkout. Reuse an existing installation.
Run `npm run check` for Prettier, unit tests, type checking and the build. Playwright serves
the built output on port 5187. Rebuild after source changes before `npm run test:e2e`.
Run `npm run build:cloudflare` and `node --test worker-tests/*.test.mjs` for server changes.
Use the local dry run only. Report anything you could not verify.

## Scope

- Keep the patch focused. Preserve offline play, keyboard and touch access, and existing stored data.
- Avoid new dependencies and generated output in commits. Do not edit the puzzle catalog by hand.
- Never expose credentials, private game histories, raw AI transcripts or internal infrastructure.
- Use a branch and pull request. The owner handles merges, production data changes and releases.
