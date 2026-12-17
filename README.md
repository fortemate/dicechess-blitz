# Dice Chess Blitz

Capture as many kings as you can in **60 seconds**. A solo, offline-friendly puzzle sprint
for the Cloud9 × JetBrains Event Mini Game category.

![Dice Chess Blitz start screen with the opening puzzle](docs/preview.png)

## Play

Choose **Start game**. Each of the three dice lets you move one matching white piece once.
Tap a white piece or its die, then a marked square. The same piece can move twice if you have
two matching dice. Capture the black king to score one point and advance immediately.
For the opening puzzle, take the rook on f3 straight up to f7.

- Use the arrow keys to navigate, Enter or Space to select and Escape to deselect.
- **Reset** restores the puzzle and dice. **Skip** advances without scoring. Neither stops the clock.
- Running out of moves automatically resets that position. The run ends when the clock expires
  or all 30 puzzles have been played. The result screen resets after 10 seconds.
- Every run has the same puzzle order. The top five scoring runs are kept in the current
  browser. Storage availability for local files varies. No accounts or server are required.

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

For browser tests install Google Chrome, run `npx playwright install webkit`, then
`npm run build` and `npm run test:e2e`. Playwright starts its own production preview.

## How it works

The pre-existing [Dice Chess engine](https://github.com/fortemate/dicechess-engine) supplies
the legal turn tree. The sprint, authored puzzles, scoring, graphics, interface and booth
reset are new. See [the workflow notes](AI_SHOWCASE.md) for a concrete testing example.

- [Puzzle data](src/puzzles.ts) describes white-to-move positions and fixed rolls.
- [Rules adapter](src/rules.ts) follows branches of the original tree until capture or exhaustion.
- [Round controller](src/game.ts) uses an absolute deadline and checks it on every action.
- [Browser client](src/main.ts) handles input, sound and the result screen.

The header uses the [official Fortemate mark](https://github.com/fortemate/brand/blob/a436e340c928f0f496d89bece42f695e142fe472/dist/identity/fortemate-mark-black.svg). The colorful die is the game icon.

## License

[AGPL-3.0-only](LICENSE). The client bundles the Fortemate Dice Chess engine under the
same license. Anton and DM Sans are distributed under the SIL Open Font License 1.1.
[Full notices](public/notices.txt).
