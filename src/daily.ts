import { seededDraw, type Pools } from './draw.ts'

// A daily descriptor is assigned by the server and persisted per UTC day.
// The seed is a uint32 random value, never derived from the date itself.
export type DailyDescriptor = {
  readonly day: string
  readonly seed: number
  readonly version: string
}

// Convert an explicit epoch millisecond timestamp to a UTC day key (YYYY-MM-DD).
export function utcDayKey(epochMs: number): string {
  if (!Number.isSafeInteger(epochMs)) throw new RangeError('Invalid start time')
  // ISO years outside 0000..9999 have a sign and six digits.
  const day = new Date(epochMs).toISOString().split('T')[0]
  if (day.length !== 10) throw new RangeError('Unsupported UTC year')
  return day
}

// Create an independent daily puzzle sequence for a single player.
// The version must match the player's supported replay version.
// Returns a sequential next() starting at index zero with no cap.
export function createDailySequence<T>(
  descriptor: DailyDescriptor,
  catalog: Pools<T>,
  playerVersion: string,
): { next: () => T } {
  // Round-trip to reject impossible dates that Date.parse normalizes (e.g. Feb 30).
  if (utcDayKey(Date.parse(descriptor.day + 'T00:00:00Z')) !== descriptor.day) {
    throw new RangeError('Invalid challenge day')
  }
  if (!descriptor.version.trim()) throw new RangeError('Replay version must be nonempty')
  if (descriptor.version !== playerVersion) throw new Error('Version mismatch')
  // The draw excludes the previous board when a tier refills.
  for (const pool of [catalog.direct, catalog.double, catalog.narrow, catalog.triple]) {
    if (!pool.some((entry) => entry !== pool[0])) {
      throw new RangeError('Each challenge tier needs at least two distinct entries')
    }
  }
  const draw = seededDraw(catalog, descriptor.seed)
  let index = 0
  return { next: () => draw(index++) }
}
