import { tokenize } from './text.js'

const FIELD_WEIGHTS = {
  title: 3, tags: 3, keepReason: 2, note: 2, topics: 2, folders: 1.5, description: 1.5, domain: 1.5, path: 1,
}
const K1 = 1.4
const B = 0.4
const PREFIX_WEIGHT = 0.4

function fieldText(bookmark, field) {
  if (field === 'path') {
    const url = new URL(bookmark.url)
    try {
      return decodeURIComponent(url.pathname)
    } catch {
      return url.pathname
    }
  }
  const value = bookmark[field]
  return Array.isArray(value) ? value.join(' ') : value
}

/** Weighted-field BM25. A few thousand records need no database or embeddings. */
export function buildIndex(bookmarks) {
  const postings = new Map()
  const lengths = bookmarks.map((bookmark, index) => {
    const weights = new Map()
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
      // Count a term once per field so keyword-stuffed text cannot dominate.
      for (const token of new Set(tokenize(fieldText(bookmark, field)))) {
        weights.set(token, (weights.get(token) ?? 0) + weight)
      }
    }
    let length = 0
    for (const [token, weight] of weights) {
      if (!postings.has(token)) postings.set(token, new Map())
      postings.get(token).set(index, weight)
      length += weight
    }
    return length
  })
  const averageLength = lengths.reduce((sum, length) => sum + length, 0) / (lengths.length || 1)
  return { bookmarks, postings, lengths, averageLength }
}

export function matchesFilters(bookmark, filters) {
  const includes = (values, wanted) =>
    values.some((value) => value.toLowerCase().includes(wanted.toLowerCase()))
  if (!filters.includeArchived && bookmark.status !== 'active') return false
  if (filters.folder && !includes(bookmark.folders, filters.folder)) return false
  if (filters.topic && !bookmark.topics.includes(filters.topic.toLowerCase())) return false
  if (filters.tag && !bookmark.tags.some((tag) => tag.toLowerCase() === filters.tag.toLowerCase())) return false
  if (filters.contentType && bookmark.contentType !== filters.contentType) return false
  if (filters.missingDescription && bookmark.description) return false
  if (filters.domain) {
    const domain = filters.domain.toLowerCase().replace(/^www\./, '')
    if (bookmark.domain !== domain && !bookmark.domain.endsWith(`.${domain}`)) return false
  }
  return true
}

function expansions(index, term) {
  const terms = index.postings.has(term) ? [[term, 1]] : []
  if (term.length >= 4) {
    for (const candidate of index.postings.keys()) {
      if (candidate !== term && candidate.startsWith(term)) terms.push([candidate, PREFIX_WEIGHT])
    }
  }
  return terms
}

function trustBoost(bookmark) {
  let boost = 1
  if (['keep', 'active', 'learning'].includes(bookmark.reviewState)) boost *= 1.15
  if (bookmark.keepReason || bookmark.note) boost *= 1.1
  if (bookmark.linkStatus === 'dead') boost *= 0.4
  return boost
}

/**
 * @param coverage how strongly to prefer records matching every term: high for
 * a typed query, zero for a bag of project terms where one hit is enough.
 */
export function search(index, query, { filters = {}, limit = 10, coverage = 0.6 } = {}) {
  const terms = [...new Set(tokenize(query))]
  const total = index.bookmarks.length

  if (terms.length === 0) {
    if (String(query ?? '').trim()) return { total: 0, results: [] }
    const listed = index.bookmarks
      .filter((bookmark) => matchesFilters(bookmark, filters))
      .sort((left, right) => (right.addedAt ?? '').localeCompare(left.addedAt ?? ''))
    return {
      total: listed.length,
      results: listed.slice(0, limit).map((bookmark) => ({ bookmark, score: 0, matched: [] })),
    }
  }

  const hits = new Map()
  for (const term of terms) {
    const best = new Map()
    for (const [token, tokenWeight] of expansions(index, term)) {
      const posting = index.postings.get(token)
      const idf = Math.log(1 + (total - posting.size + 0.5) / (posting.size + 0.5))
      for (const [position, weight] of posting) {
        const norm = K1 * (1 - B + (B * index.lengths[position]) / index.averageLength)
        const score = (tokenWeight * idf * weight * (K1 + 1)) / (weight + norm)
        if (score > (best.get(position) ?? 0)) best.set(position, score)
      }
    }
    for (const [position, score] of best) {
      const hit = hits.get(position) ?? { score: 0, matched: [] }
      hit.score += score
      hit.matched.push(term)
      hits.set(position, hit)
    }
  }

  const results = []
  for (const [position, { score, matched }] of hits) {
    const bookmark = index.bookmarks[position]
    if (!matchesFilters(bookmark, filters)) continue
    const covered = 1 - coverage + coverage * (matched.length / terms.length)
    results.push({ bookmark, score: score * covered * trustBoost(bookmark), matched })
  }
  results.sort(
    (left, right) =>
      right.score - left.score || left.bookmark.canonicalUrl.localeCompare(right.bookmark.canonicalUrl),
  )
  return { total: results.length, results: results.slice(0, limit) }
}

export function countValues(bookmarks, select, limit = 25) {
  const counts = new Map()
  for (const bookmark of bookmarks) {
    for (const value of new Set([select(bookmark)].flat().filter(Boolean))) {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }
  return [...counts]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }))
}
