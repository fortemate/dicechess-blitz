import { seededDraw } from './draw.ts'
import { Game, type Action } from './game.ts'
import { catalog } from './puzzles.ts'
import { position } from './rules.ts'

// Only explicitly recorded games use this path. No browser history or storage.
export function recordedGame(start: number, seed: number) {
  const draw = seededDraw(catalog, seed)
  const actions: Action[] = []
  const game = new Game(start, position(draw(0)), draw, actions)
  return { game, actions }
}
