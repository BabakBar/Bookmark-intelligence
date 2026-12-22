import { appendPrivateLine, loadConfig, readLines } from './library.js'

const FILE = 'usage.jsonl'
const DAY_MS = 24 * 60 * 60 * 1000
const WEAK_COVERAGE = 0.5
// Agents rephrase until something fits, so a weak try before a success is no miss.
const FOLLOW_UP_MS = 10 * 60 * 1000

/** Local evidence for one question: does this bring back anything useful? */
export function recordUsage(event) {
  try {
    if (loadConfig().recordUsage) appendPrivateLine(FILE, { at: new Date().toISOString(), ...event })
  } catch {
    // Measuring must never break answering.
  }
}

export function usageReport(days, now = Date.now()) {
  const since = new Date(now - days * DAY_MS).toISOString()
  const events = readLines(FILE)
    .filter((entry) => entry.at >= since)
    .map((entry, position) => ({ ...entry, position }))
  const searches = events.filter((entry) => entry.event === 'search' && entry.query)
  const used = new Map()
  const uses = events.filter((item) => ['read', 'open'].includes(item.event))
  for (const entry of uses) {
    used.set(entry.id, (used.get(entry.id) ?? 0) + 1)
  }
  const missed = new Map()
  for (const entry of searches) {
    const isFollowUp = (use) =>
      use.position > entry.position && Date.parse(use.at) - Date.parse(entry.at) <= FOLLOW_UP_MS
    if (uses.some(isFollowUp)) continue
    if (entry.total === 0 || entry.coverage < WEAK_COVERAGE) missed.set(entry.query, (missed.get(entry.query) ?? 0) + 1)
  }
  return {
    searches: searches.length,
    byAgents: searches.filter((entry) => entry.via === 'mcp').length,
    contexts: events.filter((entry) => entry.event === 'context').length,
    activeDays: new Set(events.map((entry) => entry.at.slice(0, 10))).size,
    used: [...used].sort((left, right) => right[1] - left[1]),
    missed: [...missed].sort((left, right) => right[1] - left[1]),
  }
}
