import {
  filePath, libraryStamp, loadConfig, loadLibrary, mergedBookmarks, modifiedAt, refreshLiveSources,
} from './library.js'
import { openPages } from './pages.js'
import { agentView } from './privacy.js'
import { buildIndex, matchesFilters, search } from './search.js'
import { tokenize } from './text.js'

// Chosen on bench/: page text carries most of the signal. A record whose page
// could not be saved has only its metadata, so that has to count for more.
const METADATA_WEIGHT = 0.5
const METADATA_WEIGHT_WITHOUT_PAGE = 2
const RELATIVE_CUTOFF = 0.2

const stampFor = (library) => `${libraryStamp(library)}:${modifiedAt(filePath('pages.db'))}`

export function createEngine(bookmarks, pages = null) {
  const index = buildIndex(bookmarks)
  const byId = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark]))
  const pageIds = pages?.ids() ?? new Set()

  return {
    bookmarks,
    index,
    pages,
    hasPage: (id) => pageIds.has(id),
    readPage: (id) => (byId.has(id) ? (pages?.read(id) ?? null) : null),
    search(query, { filters = {}, limit = 10 } = {}) {
      const terms = [...new Set(tokenize(query))]
      const metadata = search(index, query, { filters, limit: terms.length ? Infinity : limit })
      if (terms.length === 0) return { ...metadata, coverage: null }

      const hits = new Map()
      for (const { bookmark, score, matched } of metadata.results) {
        const weight = pageIds.has(bookmark.id) ? METADATA_WEIGHT : METADATA_WEIGHT_WITHOUT_PAGE
        hits.set(bookmark.id, { bookmark, score: score * weight, matched, passage: null })
      }
      // Visibility and filters apply inside the page search, so a hidden record's
      // text can neither appear nor crowd out a visible one.
      const isEligible = (id) => byId.has(id) && matchesFilters(byId.get(id), filters)
      for (const passage of pages?.search(query, isEligible, 200) ?? []) {
        const hit = hits.get(passage.page) ?? { bookmark: byId.get(passage.page), score: 0, matched: [] }
        hit.score += passage.score
        hit.matched = [...new Set([...hit.matched, ...passage.matched])]
        hit.passage = passage
        hits.set(passage.page, hit)
      }

      const ranked = [...hits.values()].sort(
        (left, right) =>
          right.score - left.score || left.bookmark.canonicalUrl.localeCompare(right.bookmark.canonicalUrl),
      )
      const relevant = ranked.filter((hit) => hit.score >= ranked[0].score * RELATIVE_CUTOFF)
      return {
        total: relevant.length,
        results: relevant.slice(0, limit),
        coverage: ranked.length ? ranked[0].matched.length / terms.length : 0,
      }
    },
  }
}

export async function openEngine({ shared = false } = {}) {
  const bookmarks = mergedBookmarks(refreshLiveSources(loadLibrary()))
  return createEngine(shared ? agentView(bookmarks, loadConfig()) : bookmarks, await openPages())
}

/** The agent view, reloaded only when the library, config, pages or browser change. */
export function createEngineReader() {
  let cached = null
  return async () => {
    if (!cached || stampFor(cached.library) !== cached.stamp) {
      const library = refreshLiveSources(loadLibrary())
      const stamp = stampFor(library)
      cached?.engine.pages?.close()
      const bookmarks = agentView(mergedBookmarks(library), loadConfig())
      cached = { library, stamp, engine: createEngine(bookmarks, await openPages()) }
    }
    return cached.engine
  }
}
