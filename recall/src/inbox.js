import { randomUUID } from 'node:crypto'
import { isSupportedBookmarkUrl } from '../../frontend/src/bookmarkUrl.js'
import { appendPrivateLine, bookmarkId, readLines } from './library.js'
import { cleanText } from './text.js'

const FILE = 'inbox.jsonl'
const MAX_PENDING = 500

/** Append-only log: agents add proposals, only the person's CLI adds decisions. */
export function pendingProposals() {
  const pending = new Map()
  for (const entry of readLines(FILE)) {
    if (entry.type === 'proposal') pending.set(entry.id, entry)
    if (entry.type === 'decision') pending.delete(entry.id)
  }
  return [...pending.values()]
}

export function propose({ url, title, description, tags, reason }) {
  if (!isSupportedBookmarkUrl(url)) {
    throw new Error('Only HTTP(S) URLs without credentials can be proposed.')
  }
  const pending = pendingProposals()
  if (pending.length >= MAX_PENDING) {
    throw new Error('The inbox is full. Run `recall inbox` to review it first.')
  }
  const proposal = {
    type: 'proposal',
    id: randomUUID().slice(0, 8),
    proposedAt: new Date().toISOString(),
    url: new URL(url).href,
    title: cleanText(title, 200),
    description: cleanText(description, 300),
    tags: [...new Set((tags ?? []).map((tag) => cleanText(tag, 40).toLowerCase()).filter(Boolean))].slice(0, 10),
    reason: cleanText(reason, 300),
  }
  const isRepeat = pending.some((item) =>
    ['url', 'title', 'description', 'reason'].every((key) => item[key] === proposal[key]),
  )
  if (isRepeat) throw new Error('The same proposal is already waiting for review.')
  appendPrivateLine(FILE, proposal)
  return proposal
}

export function recordDecision(id, decision) {
  appendPrivateLine(FILE, { type: 'decision', id, decision, decidedAt: new Date().toISOString() })
}

/** Apply an accepted proposal to the library object. The caller saves it. */
export function applyProposal(library, proposal, exists) {
  const id = bookmarkId(proposal.url)
  if (!exists) {
    library.sources.inbox ??= { kind: 'inbox', files: [], records: [] }
    library.sources.inbox.syncedAt = new Date().toISOString()
    library.sources.inbox.records.push({
      url: proposal.url,
      title: proposal.title || new URL(proposal.url).hostname,
      folder: [],
      addedAt: proposal.proposedAt,
    })
  }
  const annotation = (library.annotations[id] ??= {})
  if (proposal.description) {
    annotation.description = proposal.description
    annotation.descriptionSource = 'accepted-proposal'
  }
  if (proposal.reason) annotation.reason = proposal.reason
  annotation.tags = [...new Set([...(annotation.tags ?? []), ...proposal.tags])]
  return id
}
