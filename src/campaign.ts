// Only these labels can reach D1. Never forward a URL or arbitrary query string.
export const sources = {
  chessvariants: 'reddit',
  playmygame: 'reddit',
  devpost: 'discord',
  cloud9: 'discord',
  scala_ru: 'telegram',
  ryazan: 'telegram',
  larchanka: 'telegram',
  reddit: 'reddit',
  discord: 'discord',
  telegram: 'telegram',
}
export type Campaign = keyof typeof sources
export function known(value: unknown): value is Campaign {
  return typeof value === 'string' && Object.hasOwn(sources, value)
}

export function campaignFor(query: string, referrer: string) {
  const params = new URLSearchParams(query)
  const source = params.get('utm_source')?.toLowerCase()
  const tag = params.get('utm_campaign')?.toLowerCase()
  if (known(tag) && sources[tag] === source) return tag
  if (source)
    return ['reddit', 'discord', 'telegram'].includes(source) && known(source) ? source : undefined
  if (!referrer) return undefined
  let host: string
  try {
    host = new URL(referrer).hostname
  } catch {
    return undefined
  }
  if (host === 'redd.it' || host === 'reddit.com' || host?.endsWith('.reddit.com')) return 'reddit'
  return undefined
}

export const events = ['visit', 'start', 'finish', 'replay'] as const
type Stage = (typeof events)[number]
export function funnel(send: (event: Stage) => void) {
  let index = 0
  return (action: Exclude<Stage, 'replay'>) => {
    const event = action === 'start' && events[index] === 'replay' ? 'replay' : action
    if (event !== events[index]) return
    index++
    send(event)
  }
}
