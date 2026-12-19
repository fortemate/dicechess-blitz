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

## Five wins, three starts, one best move

For the larger catalog we asked JetBrains Junie CLI with a local Qwen model to
write a [puzzle analyzer](scripts/analyze.ts). It received the rules adapter and
the original puzzles. We wanted to distinguish the number of winning lines from
the number of first moves a player can choose to earn three points.

White has a king on b1, a rook on h3 and a pawn on h5. Black has a king on d7,
a bishop on g6 and pawns on c5 and f7. With rook, rook and pawn dice there
are five winning lines. Three different first
moves can still win, but only **h3–d3** allows the shortest capture, followed
by **d3–d7**. The player has twelve legal first moves.

Junie's implementation tracked the best win in each first move's subtree.
We corrected the Node import and combined two traversals into one. We checked
the results against the initial implementation, then independently compared
them with [full move-by-move enumeration](tests/game.test.ts) on every puzzle.
The [playable deck](src/deck.ts) uses the resulting groups without running
the analyzer in the browser.

Run `node --test tests/analyze.test.ts tests/game.test.ts tests/deck.test.ts`
to check the example, the catalog and the draw rules.

## Two ways to recognize a capture

We asked Junie Local to compile the engine's turn trees and replay a journal
without loading the engine at request time. Its first compiler played every
move on a copy of the position and checked whether the black king disappeared.
It encoded a capture as 1, a dead end as 0 and a continuation as another tree.

In Blitz, White plays the entire roll. The black king stays put until captured.
We used that observation to [compile by destination square](scripts/compile-tree.ts)
and compared the serialized output against Junie's first implementation.
Both produced identical files for all 180 puzzles. We also shared the points
formula between the game and the [replay code](worker/replay.ts).

The [independent check](worker-tests/replay.test.mjs) keeps playing every
legal move with the engine. A missed losing branch matters too. It can change
when the board resets and which move the player can make next.
Run `npm run build:trees` and `node --test worker-tests/replay.test.mjs`
to compare the generated trees with the board after each move.

## Two players, one sequence

We asked Junie CLI with a local Qwen model to build the [Daily Challenge
generator](src/daily.ts) and test 365 UTC days. One proposed test described a
player who captured five kings and another who missed some. Both sides of the
test simply called `next()` five times. It checked the generator but could
still pass if the game advanced twice after a miss.

The [revised test](tests/daily.test.ts) plays two games. One player captures
immediately with **f3–f7**. The other plays **f3–f4, b3–b4, c2–a1** and misses.
Their scores differ, yet they must see the same next board and roll. Both
then capture with **d6–e6** and compare the third board as well.
