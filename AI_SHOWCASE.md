# Four ways to move a knight

Our booth game gives each visitor one minute. Losing a point to a bad answer key would
be especially frustrating. We needed a way to accept every legal capture without
revealing which moves lead to a win.

Consider a white rook on a1, a white knight on a4 and a black king on a8.
The knight blocks the rook. A single answer key might say **a4–b6, a1–a8**.
But the knight can also go to **b2, c3 or c5**. All four moves clear the file.

## What we asked Junie to do

We gave JetBrains Junie CLI a local Qwen model and a deliberately narrow task.
Write Node tests for a function returning every winning line. Compare paths without
assuming an order. Use the four known knight destinations as independent expectations.
Leave the rules implementation to a separate coding session.

Junie wrote [three tests](tests/paths.test.ts). For the second test, the black king moves
to e8. With a single rook die there is no solution. Replacing the pawn die with a second
rook die restores all four solutions, each ending with **a1–a8, a8–e8**.

## How we checked the work

We reviewed the expected moves against the board geometry. Codex implemented the
[adapter](src/rules.ts) around our existing engine. The tests exercise that engine
directly, without a mock. Each move follows a branch of the original turn tree and a
capture ends the search immediately, even when dice remain.

Run `npm ci` and `node --test tests/paths.test.ts` with Node.js 26 to reproduce the
four, zero and four winning paths. The local model is only used during development.
The player needs no model, subscription or internet connection.
