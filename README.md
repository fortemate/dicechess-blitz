# Dice Chess Blitz

Capture as many kings as you can in **60 seconds**. A solo, offline-friendly puzzle sprint
for the Cloud9 × JetBrains Event Mini Game category.

Every puzzle comes from a real game. A player rolled these dice and could
have taken the king, but the game went on. Can you spot the win?

[Play Dice Chess Blitz](https://blitz.fortemate.com/) ·
[Explore 4,000 missed wins](https://blitz.fortemate.com/catalog/) ·
[GitHub Pages mirror](https://fortemate.github.io/dicechess-blitz/) ·
[Open the standalone HTML](https://fortemate.github.io/dicechess-blitz/Dice-Chess-Blitz.html)

![Dice Chess Blitz showing a rook capture on the home screen](docs/preview.png)

## Play

Choose **Play**. The game tries to start a verified round when online and
falls back to local play if the server is unavailable. You always get the full
minute. Turn off **Verify moves online** before playing to keep moves on this
device. Your browser remembers the setting when storage is available.

Each of the three dice lets you move one matching white piece once.
Tap a white piece or its die, then a marked square. The same piece can move twice if you have
two matching dice. Each position gives you one attempt. Capture the black king
to score. If you run out of legal moves first, you score zero. Both outcomes
immediately draw the next position.

Watch the three examples on the home screen or try the moves yourself.

1. The rook goes straight from f3 to the black king on f7.
2. Two queen dice let the same queen move from d4 to d7 and then capture on f7.
3. The rook moves from c1 to b1. The bishop takes the vacated square on c1,
   clearing the way for the queen to capture from d1 on d8.

Each shows **+3** for a shortest capture. Tap the highlighted piece or die,
then the destination. You have eight seconds to continue a move yourself
before the demonstration resumes. Pause keeps the current step available.
With reduced motion, you can step through the examples by hand.

Choose **Play** at any time for a fresh round. The examples never start the
clock, draw a puzzle or save a score.

## Install on your phone

Open [blitz.fortemate.com](https://blitz.fortemate.com/) for the full game.
In Safari on iPhone, choose **Share → Add to Home Screen** and leave **Open as
Web App** on if offered. On Android, look for **Install app** in your browser
menu or **Install Blitz** under **How to play → Install & play offline**.

Open the installed app once online. Check **How to play → Offline play** for
**Ready to play offline**. Regular Play and personal records work offline.
Verification, Daily Challenge and public leaderboards need a connection.

On iPhone, the Home Screen app can have a separate profile. Your records stay
in Safari. Check the verification setting before your first game in the app.
Finish any Daily attempt in the browser where you started it. There is no
profile sync between storage containers or between sites.

## Daily Challenge

The only game mode on the home screen is **Play**.
Use the [Daily Challenge link](https://blitz.fortemate.com/#daily) to check
your attempt without starting the clock. Everyone gets the same sequence. Choose
**Start challenge** when ready. Each browser profile gets one scored attempt per
UTC day. Leaving early uses the attempt. Only the server can confirm the result.
The next challenge opens at midnight UTC.

**Practice** replays the same puzzles locally and leaves your first score
untouched. This browser keeps the latest puzzle set for practice. If storage is
unavailable, practice lasts for this page session. Daily and practice scores
stay separate from personal records, regular Play boards and Booth Mode.

After verification, **Daily leaderboard** shows the competition for the UTC
day you started. To enter, choose **Post … to Daily**, review your nickname
and confirm **Post score**. To post later that day, reopen the challenge link
in the same browser and choose **Daily leaderboard**. Only a verified first
attempt worth at least one point qualifies. Practice never replaces it.

**Share result** lets you copy a spoiler-free summary.
Each square represents one puzzle. 🟩 earns three points, 🟨 two, 🟧 one and
⬜ zero. The link opens the challenge for the current UTC day. The text
contains no moves, puzzle seed, profile credentials or link to a saved score.

The [GitHub Pages link](https://fortemate.github.io/dicechess-blitz/#daily)
opens Daily on the main site. Reopen the link from home to check your score
or practice. Opening `#daily` in the same tab cannot interrupt a round or
Booth Mode. The standalone file ignores the link. With verification turned
off, opening Daily asks before going online and keeps regular Play local.

## Share a result

After a regular round, choose **Share result** and then **Create link**. Copy the
link or use your device’s share sheet. Anyone with the link can see the score
for 30 days. Creating a link does not send it to anyone. Booth Mode and the
standalone HTML keep sharing disabled. The game works without the API.

For a local round, creating a link sends points, kings, perfect captures and misses.
The legacy `skipped` counter is always zero in new rounds. Older cards still
show any recorded skips and omit the two new statistics. Local cards are marked unverified. For a
verified round, the server creates the card from the saved result. Either kind
of card is unlisted, omits the profile and returns 404 after 30 days.

## Campaign counts

Use [a tagged link](https://blitz.fortemate.com/?utm_source=reddit&utm_medium=social&utm_campaign=chessvariants)
for each community. See [supported source and campaign pairs](src/campaign.ts).
An untagged Reddit referral counts under `reddit` if the browser supplies the host.
The medium is for link compatibility only. Unknown labels never enter the counters.

With online verification enabled, a visible campaign landing can send four small
requests to `POST /api/metrics`. Each increments one UTC daily counter in D1.
A visit means a page load, so refreshing starts another visit. Start means the
first regular round actually opened. Finish means the results screen appeared,
even if online verification failed. Replay means another round started after that
finish. Each step counts at most once per page. Offline play, standalone files,
Daily rounds and booth rounds send no events. Turning off verification stops
further events. A landing can count before switching to Booth Mode.

Counters contain no visitor IDs, IPs, scores, credentials, moves or raw URLs.
The Worker uses the connection IP for rate limiting only. These client reports
are estimates. Requests may be blocked, lost, or fabricated. Events can cross
midnight. Never use them for rankings or as counts of unique people.

Run this read-only report in the results database for a UTC date range.

```sql
SELECT campaign,
  SUM(CASE WHEN event='visit' THEN total ELSE 0 END) AS visits,
  SUM(CASE WHEN event='start' THEN total ELSE 0 END) AS starts,
  SUM(CASE WHEN event='finish' THEN total ELSE 0 END) AS finishes,
  SUM(CASE WHEN event='replay' THEN total ELSE 0 END) AS replays
FROM campaign_metrics
WHERE day BETWEEN ?1 AND ?2
GROUP BY campaign;
```

## Online verification

**Play** and **Play again** use the same flow. With verification enabled, the
browser gives the server up to 800 ms to supply a compatible session, including
any retry for an expired profile. The clock starts once the board is ready.
Offline browsers, Booth Mode and the standalone HTML skip the request entirely.

During a server-backed round, the browser records moves and times
in memory. It sends this journal automatically at the buzzer. The server checks
the moves and saves the score privately. Posting to the leaderboard is always
a separate choice. Local rounds never record a journal. Personal records still
work if a connection fails at either end of the round.

The anonymous profile is local to one browser origin. Clearing storage or
switching between GitHub Pages and the custom domain gives you a different
profile. The browser stores a random access key, or holds it in memory when
storage is blocked. D1 stores a hash of the key, session details, final counters
and a digest for matching retries. Raw moves and IP addresses never enter D1.
The Worker uses the connecting IP to rate-limit requests. Sharing a card and
posting a score to the leaderboard are separate choices. Expiration hides the
card while the profile and score remain saved.

### Global leaderboards

Open the trophy to see **Personal** records on this device. Choose **Today**
or **All time** to compare regular Play scores across both web editions.
The [Daily Challenge](#daily-challenge) has its own leaderboard. Booth Mode
and the standalone file keep their local tables.

After a verified Play round with at least one point, choose **Post to leaderboard**.
Keep the suggested nickname or choose a unique one of up to 16 characters.
Start with a letter or number. Spaces, hyphens and underscores are also
allowed. Names are normalized and compared in lowercase. Confirm **Post score**
for each round you want to enter. Other rounds stay private.

Each board ranks your best posted score by points alone. Equal scores share
a place (1, 1, 3). Earlier finishes appear first within a tie. The list shows
20 players plus your own row if it falls outside those 20, even in a tie.

Today, All time and Daily Challenge each show your rank and the number of
players on that board. Once a board has at least 10 players, it also shows
your share from the top. For example, #378 of 12,450 is **Top 3.1%**. We divide the
shared rank by the number of players and round the percentage up to the
next tenth. Tied players see the same percentage.

Today resets at midnight UTC using the server finish time. A late submission
from a previous day can still improve your all-time score.

**Edit nickname** updates all public tables. Choose **Leave leaderboard**
and confirm to remove your name and all public entries. This keeps private
scores, local records and anonymous share links. Use the same browser and site
to manage your entries. Clearing site data loses the profile key.

The Worker reads both Play boards at `POST /api/leaderboard`. A post to
`/api/leaderboard/post` supplies the run ID and name with the profile key in
the Authorization header. D1 reads the verified counters from the owned run
and updates the two bests in one batch. `POST /api/leaderboard/profile`
accepts a new name or `null` to leave. Public rows omit IDs and credentials.

Daily loads separately at `POST /api/leaderboard/daily`. Send an empty object
for today or a UTC `day` for today or yesterday. This allows a round to finish
after midnight without changing its competition. Only the authenticated owner
on the main site can see a pending private score and attempt ID, outside the
public rows. `POST /api/daily/post` accepts only `day`, `id` and `name`.
The Worker checks the owner and start day against the finished attempt and
copies its counters into the Daily board in one D1 batch.

All three boards share the existing index and score distribution. Period zero
represents all-time Play. A positive UTC epoch day represents Play on that date
and its negative represents the Daily Challenge for that date. Daily posts
prune up to 50 entries older than yesterday. This leaves private receipts intact.

D1 triggers maintain one count per period and point value when a public
best changes, expires or is withdrawn. The Worker assigns places to the
first 20 rows in score order. For your personal row, one scan of that
period's score counts gives the total and the number of players ahead.
Only the viewer's row includes `total`.

### How a verified round works

The browser runs the engine for the entire minute. At the buzzer, the Worker
replays the journal against move trees compiled at build time. The player
can then choose either action below, both, or neither.

```mermaid
flowchart TD
    P["Play"] --> Q{"Verification enabled and online?"}
    Q -->|Yes| S["Request a session"]
    Q -->|No| A["Local round"]
    S -->|Unavailable or slow| A
    S -->|Seed and run ID| B["60 seconds in the browser"]
    B -->|Run ID and action journal| W["Worker replays the round"]
    T["Precomputed move trees"] --> W
    W -->|Valid replay| D[("Private score in D1")]
    D -->|Share result| C["30-day anonymous card"]
    D -->|Post to leaderboard| L["Best scores under a nickname"]
    L -->|D1 triggers| H["Player counts by period and points"]
    L -->|First 20 players| R["Public standings"]
    H -->|Players ahead and total| R
```

### Session protocol

1. `POST /api/sessions` accepts the rules and catalog version. A fresh profile
   receives its access key once. Subsequent requests use a bearer token. The
   Worker chooses the seed and session ID and records the server start time.
2. `POST /api/sessions/finish` accepts only the ID and journal. The Worker
   accepts the first valid submission 60 to 65 seconds after issuance. The five
   seconds cover transport. All events must be within the original 60 seconds.
   An identical retry returns the saved result. A conflicting retry fails.
3. `POST /api/sessions/share` creates a separate random link on request. Only
   the profile that started the round can finish it or create its link.

Verification confirms legal moves and the computed score within a server
submission window. It cannot prove who played or authenticate individual
client timestamps. A rules change requires a reload before the next start.

### Replay implementation

For a reproducible round, `recordedGame(start, seed)` draws from the same
difficulty pools using a 32-bit seed and no browser history. The journal stores
pairs of elapsed milliseconds and a UCI move. The verifier derives captures
and misses from the tree and rejects reset and skip commands. Both sides
use the number of completed attempts to select the next difficulty.

The build compiles every legal branch through capture or dead end, including
the shortest solution length for each puzzle. `npm run build:trees` writes
`.cloudflare/replay/trees.json` as a reference for the engine checks.

`npm run build:cloudflare` also [packs the trees](scripts/pack-replay.ts)
into a directed acyclic graph. Identical continuations share one node.
Each board keeps its own slot in the original pool order, even when two
boards have identical moves. This keeps seeded draws and refills in sync.

```mermaid
flowchart LR
    A[Ordered catalog] --> B[Engine move trees]
    B --> C[Reference JSON]
    C --> D[Merge equal branches]
    D --> E[replay.bin]
    E --> F[Worker]
    G[Move journal] --> F
    F --> H[Verified score]
```

The Worker imports `replay.bin` as a private data module. At startup it reads
the header and the ordered roots. During replay the [reader](worker/replay-graph.ts)
expands one set of legal moves at a time. Each 32-bit edge stores the two
squares in 12 bits and a continuation ID in 20 bits. IDs 0 and 1 mark a miss
and a capture. The packer rejects moves that need a promotion suffix.

After `npm run build` and `npm run build:cloudflare`, run
`node --test worker-tests/replay*.test.mjs` to compare every packaged branch
with the JSON and the browser engine, then replay Play and Daily journals.
Neither replay file ships in the static site or the offline HTML.

## Difficulty waves

The clock is the only finish line. Each capture earns up to three points. Solo and Booth Mode use the same progression.

| Puzzle numbers          | One move | Regular two moves | Narrow two moves | Three moves |
| ----------------------- | -------: | ----------------: | ---------------: | ----------: |
| 1–10                    |        5 |                 3 |                0 |           2 |
| 11–20                   |        3 |                 3 |                1 |           3 |
| Each ten from 21 onward |        4 |                 1 |                1 |           4 |

The first three-move puzzles appear at positions 6, 9, 13, 16 and 19.
From puzzle 21 onward, each group of ten has three-move captures in slots
2, 4, 7 and 10. A direct capture follows every three-move puzzle, including
across waves. A miss advances the wave just like a capture. Play continues
as long as a legal move remains, even if capturing the king has become impossible.

### Where the puzzles come from

Each of the [4,000 scored puzzles](src/positions.json) comes from a different
game between human players. Each game contains exactly one missed win across
both sides. A miss means the roll allowed a legal king capture in one, two or
three moves and the player completed the turn without taking the king.
Several winning lines on the same roll count once. The replay cannot tell
us why the player chose another move.

We [replayed every roll](scripts/single-miss.ts) from the starting position
through the final king capture, including forced passes. We matched the
single missed turn to the board and dice in the catalog. We excluded rolls
where an adjacent bishop, rook, queen or king could take the opposing king
immediately, even if another piece could also win. Try a king capture
[in two moves](https://blitz.fortemate.com/catalog/#1759)
or [in three](https://blitz.fortemate.com/catalog/#2406).

The [interactive catalog](https://blitz.fortemate.com/catalog/) groups the boards by the
fewest moves needed to capture the king. Select a tile, enter a board number or
try [the two-queen-dice puzzle](https://blitz.fortemate.com/catalog/#2369).
Use Left and Right to step through the deck. Up and Down stay in the same
column within a difficulty group. Copy the address to share a board. Board
numbers refer to the current edition of the catalog.

**Game history** opens a public replay on DiceChess.com in a new tab. Find the
move number and color shown below the board. For example, board 2,369 comes
from Black’s turn on move 15. The replay shows the original colors and may
show player names.

Only the catalog page loads the [public replay references](src/catalog/replays.json).
Each pair contains a game ID and a one-based turn number in the same order as
the scored puzzles. The first turn is White’s first move, the second is Black’s.
The [catalog test](tests/catalog.test.ts) pins each pairing so a reordered deck
cannot silently change the links. The browser contacts DiceChess.com only
when you follow a link. The game, offline file and PWA cache stay independent
of these references.

The three [animated examples](src/examples.ts) use fixed layouts outside
the scored draw. They stay the same when the catalog changes.

White always moves. For games where Black rolled, we swapped the colors
and flipped the ranks. We excluded castling rights, en passant and any
reachable pawn promotion. A position and its horizontal mirror count as
one board, even with different dice. All 56 possible rolls appear.

| Pool             | Positions |
| ---------------- | --------: |
| Direct           |     1,200 |
| Regular two-move |       900 |
| Narrow two-move  |       300 |
| Three-move       |     1,600 |

In a narrow two-move puzzle, at most one in twelve legal first moves leads
to a shortest capture. Of the three-move puzzles, 450 roll one piece type,
1,103 roll two and 47 roll three. The king can also clear a line for a rook,
bishop or queen.

The [wave](src/draw.ts) determines how often each pool appears in play.
Array order is part of the browser and Worker replay version.

Each pool is drawn without replacement until exhausted, then refilled.
Local games prefer positions you haven't seen in the last three runs on this
browser. Without storage, that history lasts until you close or reload the
page. Verified games follow the server seed independently of local history.

### Daily Challenge API

The [generator](src/daily.ts) and [Worker](worker/daily.ts) support one private
attempt per anonymous profile and UTC start date. The [browser client](src/daily-run.ts)
uses a separate journal for that attempt. [The menu](src/daily-ui.ts) reads
the private receipt after a reload. Public posting requires separate confirmation.
Scored Daily attempts use the profile on `https://blitz.fortemate.com`. The Worker accepts attempts only from that
browser origin. A different browser or cleared storage creates a new profile.

1. When the player opens the confirmation screen, POST `{}` to `/api/daily/status`.
   Use the existing bearer token or save the returned token before starting.
   The response includes the server's UTC `day`, replay `version` and state
   (`ready`, `started`, `expired`, `finished` or `unavailable`). It never includes
   the seed. A finished attempt includes the private score and ID, even at zero.
2. On confirmation, POST `{day, version, requestId}` to `/api/daily/start`
   with that token and a fresh UUID v4. The first start pins the day's random
   seed and version. A successful response (201) contains `id`, `day`, `seed`,
   `version` and `elapsed` in milliseconds. If a response is lost, retry with
   the same request ID that day and deduct the returned elapsed time (200).
   A different request ID, a stale date or a mismatched version returns 409.
   Leaving the game consumes the attempt.
3. Draw once to open the board and once per capture or miss. There is no
   puzzle limit or mid-round API call. POST `{id, events}` to `/api/daily/finish`
   with the same token. The Worker uses the pinned sequence, the existing
   move trees and the same 60–65 second receipt window as Play. Midnight
   does not change the start day. Repeating an accepted journal returns the
   original score. Another journal cannot replace it.

Daily attempts never enter regular Play leaderboards or shared result cards. A replay
version change during a pinned day prevents new starts and unfinished replays
on that version. Schedule incompatible changes at a UTC day boundary and
allow for sessions still in flight. Run `node --test tests/daily.test.ts`
for the generator and the packaged Worker tests below for the API.

### Checking difficulty

Run `npm run analyze` for the table or `npm run --silent analyze -- --json` for
machine-readable results. The [analyzer](scripts/analyze.ts) counts occupied squares,
legal first moves, winning lines, losing terminal paths and first moves that permit
a win or a shortest win. A two-move puzzle is classed as narrow when at most one
in twelve legal first moves allows a shortest capture. This threshold is a design
choice. Actual solving times will depend on the player.

For offline curation, pipe one seven-field DFEN per line through
`npm run --silent analyze -- --stdin`. The output is JSON Lines. Each input
produces a one-based `id` and either a rejection reason or a candidate. For
example, this position needs the king and knight to clear the rook's file.

```sh
echo '4k3/8/8/4N3/8/4K3/8/4R3 w - - 0 1 KNR' | npm run --silent analyze -- --stdin
```

The analyzer turns Black's positions into White's by reversing ranks and
swapping colours. It sorts the three rolled faces, including K. The
`boardKey` groups horizontal reflections and rolls on the same board. Use it
to pick at most one candidate per layout. Castling rights, en passant,
reachable promotions and positions without a win are excluded. The candidate
filter also rejects a roll if the king can take the other king on the first move.

- `distinctFaces` counts types on the dice. A king on a die can be unused.
- `optimalLines` counts all shortest captures. `pieceOrders` and
  `capturePieces` give the distinct mover sequences and finishing types.
  Two legal knight destinations may lead to the same piece order.
- `kingOpens` marks a shortest line where the white king vacates a ray for a
  stationary rook, bishop or queen to capture. A line ending with the king
  making the capture does not count as a clearance.
- `optimalShare` measures how often a legal first move can still earn full
  points. Compare this within a tier, then balance rolls, finishing pieces
  and board density. Validate human difficulty with playtests.

The pools are prepared ahead of time. Tests verify the classifications and compare
the counts of wins and distinct first moves against exhaustive play. No analysis
service or network connection is required during a run.

## Booth mode

Choose **Booth mode** on the home screen. For two monitors, extend the desktop,
choose **Open spectator screen**, move the new window to the second display and
use its fullscreen button. Allow pop-ups if prompted. **Play on one screen**
works without a second monitor. To leave, choose **Booth on → Exit booth mode**.

- While the station is idle, both screens cycle through the same three
  examples. The spectator follows the station's moves, dice and hints.
  Visitors can try the captures without entering the local top five.
- Each visitor enters a public nickname (up to 12 characters) or skips it for
  a guest name. The timer only starts after confirmation. The result screen
  offers **Next player** and returns home automatically after 10 seconds.
- If a visitor walks away, **Today’s top 5** returns to the start screen after
  30 seconds of inactivity and **How to play** after 60 seconds. Moving the pointer,
  tapping, pressing a key or scrolling restarts the full countdown. Closing either
  dialog manually from the results screen gives the visitor another 10 seconds.
  Standings and the spectator window stay in place.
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
rook move earns 2 points.

**Perfect** counts shortest captures. **Missed** counts attempts that ended
without a capture. A position still in play at the buzzer counts toward neither.
**Accuracy** is the percentage of completed attempts that resulted in captures.
**Efficiency** measures points earned out of three per captured king.
Both percentages round to the nearest integer and show 0% for an empty denominator.

For example, two shortest captures and one miss earn six points, 67% accuracy
and 100% efficiency. Leaderboard rank still depends only on points.

- Use the arrow keys to navigate, Enter or Space to select and Escape to deselect.
- Each position ends at capture or when no legal moves remain. There is no reset or skip.
- The result screen appears at
  the end of the minute. Local and Booth Mode results return home after 10 seconds.
  Server-backed results stay on screen until you leave or choose **Play again**.
- The top five scoring runs are kept in the current
  browser. Ties favour more kings, then less time. Fewer skips break any remaining tie involving older records. Earlier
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

### Booth endurance

The browser suite plays 12 consecutive rounds in the offline HTML on both browser
projects. One player window and one spectator window stay open. The test plays
the boards it sees, checks both displays and the daily top five, and alternates
**Next player** with the automatic return. It fails on uncaught browser errors or
HTTP(S) requests. All nicknames and scores stay in an isolated browser context.

After building, run a longer desktop test locally or choose **Actions → Booth
endurance → Run workflow** on GitHub. Both options leave the live site alone.

| Mode        | Local command                                         | What it exercises                                            |
| ----------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| Accelerated | `BOOTH_ROUNDS=450 npm run test:booth`                 | Hundreds of handoffs with a fast-forwarded clock             |
| Real time   | `BOOTH_REALTIME=1 BOOTH_ROUNDS=60 npm run test:booth` | 60 full minutes of play plus about 5 minutes between players |

#### Reading a performance report

The [Booth endurance workflow](.github/workflows/booth.yml) shows a table on its
run summary and keeps the `booth-performance` JSON artifact for 14 days. Local
Chromium runs write `test-results/**/booth-performance.json`. Playwright adds the
probes only to the test browser. No player names or game records enter the report.

- **Memory** — After visitor 2, every tenth visitor and the last visitor, the
  test waits for the home screen and samples the shared JavaScript heap before
  and after garbage collection. Compare the retained MiB, DOM nodes and event
  listeners over several checkpoints after warm-up. These counters cover the
  shared renderer. Total browser and GPU memory are outside their scope.
- **Rendering work** — Layout and style times are Chromium's elapsed milliseconds
  per round since the previous checkpoint, including handoffs. Compare runs with
  the same clock mode and hardware.
- **Frame timing** — Only real-time runs sample `requestAnimationFrame` intervals
  during active play, separately in both windows. Look for rising p95 intervals,
  isolated long gaps and the count above 50 ms. FPS describes callback cadence
  in the test browser. A physical monitor can behave differently.

The figures are diagnostic. A single heap increase or slow frame on a shared
runner does not fail the test. The accelerated run skips most animation frames.

## Checks and delivery

Pull requests run the same checks plus Playwright in Chromium and touch-emulated
WebKit. Dependency review flags newly introduced high and critical vulnerabilities.
Dependabot checks npm and GitHub Actions weekly. Changes go through pull requests.

When PR checks start, [PR Labeler](.github/workflows/labeler.yml) uses the branch
prefix and [changed files](.github/labeler.yml) to label the PR for release notes.
For example, a `fix/` branch that changes tests gets both `bug` and `testing`.
Labeling runs from `main` without checking out the contributor's code.

Each successful build saves the standalone HTML as the `dice-chess-blitz` artifact
for 14 days. Pushes to `main` publish the tested `dist/` to Cloudflare Workers Static
Assets and GitHub Pages in separate jobs. To redeploy both sites, run **CI** on
`main` with the tag field empty. Personal scores stay in
the browser and are separate for each hostname and the offline file.

The hosted build generates a service worker scoped to the site directory.
It precaches the game, puzzle catalog, fonts, icons and notices with integrity
checks. API calls, result links and the portable HTML bypass this cache. Close
all Blitz windows (including spectator displays) to let a downloaded update
take over. The standalone HTML needs no installation or service worker.

### Results API

[Cloudflare configuration](cloudflare.config.ts) maps the Worker to
`blitz.fortemate.com`. Static files take precedence. Both web editions use
`POST /api/results` on this domain. The Worker serves the resulting
`/r/<uuid>` page with its own link preview metadata.

Run `npm run build:cloudflare` after `npm run build` and then
`node --test worker-tests/*.test.mjs`. These checks package the Worker separately
from the game, validate a dry run and exercise a temporary local D1 database
with Miniflare. No Cloudflare login or remote writes are required.

For production, provision a dedicated D1 database and apply
[the share schema](migrations/0001_shared_results.sql) followed by
[the session schema](migrations/0002_verified_runs.sql),
[the leaderboard schema](migrations/0003_leaderboards.sql),
[the score distribution](migrations/0004_score_distribution.sql),
[missed attempts](migrations/0005_missed.sql),
[Daily Challenge](migrations/0006_daily_challenges.sql) and
[campaign counters](migrations/0007_campaign_metrics.sql) before deploying.
Apply each file as a batch, keeping trigger bodies intact. Migration 0004
backfills existing bests and preserves the previous index for rollback.
Apply 0005 once. It adds a nullable `missed` column to `shared_results`
and `verified_runs`. Existing rows keep NULL because old rounds did not track misses.
Set its ID in the Actions variable `BLITZ_RESULTS_DATABASE_ID`. Only the
Cloudflare publish step receives the Actions secrets `CLOUDFLARE_ACCOUNT_ID`
and `CLOUDFLARE_API_TOKEN`. It deploys the prebuilt files and CI verifies
the commit served on the custom domain.

To prepare a release, run **CI** on `main` with a new tag such as `v0.1.0`.
This creates an unpublished draft with the tested HTML and notes grouped by
pull request labels. Review and publish it manually in GitHub Releases.

## How it works

The browser runs the game with native HTML controls, CSS and SVG pieces.
Vite builds the TypeScript source into the site and standalone game. Cloudflare
Workers replay online rounds against precomputed move trees and store private
scores in D1. We used JetBrains Junie CLI with a local model for the
[Daily generator and its tests](AI_SHOWCASE.md#two-players-one-sequence).

The pre-existing [Dice Chess engine](https://github.com/fortemate/dicechess-engine) supplies
the legal turn tree. The sprint, puzzle selection, scoring, graphics, interface and booth
reset are new. See [the workflow notes](AI_SHOWCASE.md) for a concrete testing example.

- [Puzzle data](src/positions.json) describes white-to-move positions and fixed rolls.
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
