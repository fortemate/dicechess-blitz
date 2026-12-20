# Working on Blitz

Trace one concrete user action from the UI through its state transition and back to the screen.
Identify a neighboring mode that should behave exactly as before. Prefer a small change that
follows the existing ownership of state. Update README.md when a visitor or operator will notice
new behavior.

For browser changes, build and run the relevant spec on the desktop and touch projects.
For example, use `npm run build && npm run test:e2e -- e2e/booth.spec.ts` for the event station.
Use `npx --no-install prettier --write` on changed files only.

Finish with three short sections named **Change**, **Evidence** and **Remaining risk**.
Include the commands actually run, their results and the behavior you deliberately preserved.
