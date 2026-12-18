# Dice Chess Blitz

Capture kings in **60 seconds** and earn up to **90 points**. A solo, offline-friendly puzzle sprint
for the Cloud9 × JetBrains Event Mini Game category.

[Play Dice Chess Blitz](https://fortemate.github.io/dicechess-blitz/) ·
[Open the standalone HTML](https://fortemate.github.io/dicechess-blitz/Dice-Chess-Blitz.html)

![Dice Chess Blitz start screen with an example opening puzzle](docs/preview.png)

## Play

Choose **Start game**. Each of the three dice lets you move one matching white piece once.
Tap a white piece or its die, then a marked square. The same piece can move twice if you have
two matching dice. Capture the black king to score and advance immediately.
The home screen previews your first puzzle and highlights a piece that can take
the king in one move. For example, in the screenshot the rook goes from f3 to f7.

## A fresh set each run

Each sprint draws **30 puzzles from 180**. The catalog combines the original 30
compositions with 150 positions from games between human players. Only the board
and dice are included. Every position is White to move, without castling rights,
en passant or a reachable promotion.

Solo and Booth Mode use the same progression. Every run includes 12 direct captures,
13 regular two-move puzzles and 5 harder ones. Two of those five require a precise
first move and three need the whole roll. The first five puzzles include four direct
captures. The final five include none. The shortest solutions always total 51 moves.

The game sets aside all 30 puzzles from each of the last three runs on this browser,
even if time expired early. With storage disabled the history lasts until you close
or reload the page. Reset keeps the position and roll. Play again draws a fresh set.

### Checking difficulty

Run `npm run analyze` for the table or `npm run --silent analyze -- --json` for
machine-readable results. The [analyzer](scripts/analyze.ts) counts occupied squares,
legal first moves, winning lines, losing terminal paths and first moves that permit
a win or a shortest win. A two-move puzzle is classed as narrow when at most one
in twelve legal first moves allows a shortest capture. This threshold is a design
choice. Actual solving times will depend on the player.

The pools are prepared ahead of time. Tests verify the classifications and compare
the counts of wins and distinct first moves against exhaustive play. No analysis
service or network connection is required during a run.

## Booth mode

Choose **Booth mode** on the home screen. For two monitors, extend the desktop,
choose **Open spectator screen**, move the new window to the second display and
use its fullscreen button. Allow pop-ups if prompted. **Play on one screen**
works without a second monitor. To leave, choose **Booth on → Exit booth mode**.

- Each visitor enters a public nickname (up to 12 characters) or skips it for
  a guest name. The timer only starts after confirmation. The result screen
  offers **Next player** and returns home automatically after 10 seconds.
- The daily top five keep the best completed, nonzero score per nickname
  (case-insensitive). Use distinct nicknames for different people. Guest numbers
  are reused once they leave the top five. The day changes at local midnight,
  using the finish time. Personal records stay separate.
- Run one player window per station. The player window mirrors the board, dice,
  clock and scores directly into a read-only window on the same computer. No
  account, server or Wi-Fi is needed when using the standalone HTML. The scores
  stay in this browser, or in memory until reload if storage is unavailable.
  Reloading the game returns to solo play. Reopen the display from **Booth mode**.

![Spectator window during a run with example scores](docs/booth.png)

## Scoring

The shortest legal capture from the starting position earns **3 points**, whether
it takes one, two or three moves. One extra move earns **2 points** and two extra
moves earn **1 point**. In the screenshot, moving the b3 pawn to b4 before the winning
rook move earns 2 points. Only moves in the successful attempt count.

**Perfect** counts shortest captures. **Efficiency** is the percentage of available
points earned for captured kings, rounded to the nearest whole percent. A run with
no captures shows 0%. Skips earn no points and do not enter the percentage.

- Use the arrow keys to navigate, Enter or Space to select and Escape to deselect.
- **Reset** restores the puzzle and dice. **Skip** advances without scoring. Neither stops the clock.
- Running out of moves automatically resets that position. The run ends when the clock expires
  or all 30 puzzles have been played. The result screen resets after 10 seconds.
- The top five scoring runs are kept in the current
  browser. Ties are settled by more kings, then less time, then fewer skips. Earlier
  kings-only records remain available separately. Storage availability for local files
  varies. No accounts or server are required.

## Run locally

Use Node.js 26 and npm.

```sh
npm ci
npm test
npm run dev
```

Open the URL Vite prints. For a booth, run `npm run build` and copy
`dist/Dice-Chess-Blitz.html` to the machine. Open that single file in a modern browser,
even without a network. Alternatively serve the whole `dist/` directory over HTTP.

Run `npm run check` to check formatting, run the puzzle tests, type-check the
client and build both editions. For browser tests install Google Chrome, run
`npx playwright install webkit`, then `npm run test:e2e`. Playwright starts
its own production preview.

## Checks and delivery

Pull requests run the same checks plus Playwright in Chromium and touch-emulated
WebKit. Dependency review flags newly introduced high and critical vulnerabilities.
Dependabot checks npm and GitHub Actions weekly. Changes go through pull requests.

When PR checks start, [PR Labeler](.github/workflows/labeler.yml) uses the branch
prefix and [changed files](.github/labeler.yml) to label the PR for release notes.
For example, a `fix/` branch that changes tests gets both `bug` and `testing`.
Labeling runs from `main` without checking out the contributor's code.

Each successful build saves the standalone HTML as the `dice-chess-blitz` artifact
for 14 days. Pushes to `main` deploy the tested site to GitHub Pages. To redeploy,
run **CI** on `main` with the tag field empty.

To prepare a release, run **CI** on `main` with a new tag such as `v0.1.0`.
This creates an unpublished draft with the tested HTML and notes grouped by
pull request labels. Review and publish it manually in GitHub Releases.

## How it works

The pre-existing [Dice Chess engine](https://github.com/fortemate/dicechess-engine) supplies
the legal turn tree. The sprint, puzzle selection, scoring, graphics, interface and booth
reset are new. See [the workflow notes](AI_SHOWCASE.md) for a concrete testing example.

- [Puzzle data](src/puzzles.ts) describes white-to-move positions and fixed rolls.
- [Deck selection](src/deck.ts) draws without replacement within each difficulty pool.
- [Rules adapter](src/rules.ts) follows branches of the original tree until capture or exhaustion.
- [Round controller](src/game.ts) uses an absolute deadline and checks it on every action.
- [Browser client](src/main.ts) handles input, sound and the result screen.

The [lightning die](public/blitz.svg) identifies Dice Chess Blitz beside the Fortemate
name and in the browser tab. The [home screen icon](public/blitz-180.png) uses the same
die on the game's lavender background.

## License

The Fortemate name and logo are reserved for identification and are excluded from the software license.

[AGPL-3.0-only](LICENSE). The client bundles the Fortemate Dice Chess engine under the
same license. Anton and DM Sans are distributed under the SIL Open Font License 1.1.
[Full notices](public/notices.txt).
