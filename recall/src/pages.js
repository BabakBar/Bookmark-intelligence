import { chmodSync, closeSync, existsSync, openSync } from 'node:fs'
import { ensureDirectory, filePath } from './library.js'
import { tokenize } from './text.js'

const FILE = 'pages.db'
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY, url TEXT NOT NULL, savedAt TEXT NOT NULL, characters INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS passages (
    rowid INTEGER PRIMARY KEY, page TEXT NOT NULL, position INTEGER NOT NULL,
    heading TEXT NOT NULL, body TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS passages_page ON passages (page, position);
  CREATE VIRTUAL TABLE IF NOT EXISTS passage_terms USING fts5 (terms, content='', contentless_delete=1);
`

/** Node still labels its built-in SQLite experimental; that notice is not for users. */
async function loadSqlite() {
  const emitWarning = process.emitWarning
  process.emitWarning = (warning, ...rest) => {
    if (!String(warning).includes('SQLite')) emitWarning.call(process, warning, ...rest)
  }
  try {
    return await import('node:sqlite')
  } catch {
    throw new Error('Saved pages need Node 22.13 or newer, or Bun.')
  } finally {
    process.emitWarning = emitWarning
  }
}

/** Local copies of page text, searchable by passage. Rebuildable by fetching. */
export async function openPages({ file = filePath(FILE), create = false } = {}) {
  if (!create && file !== ':memory:' && !existsSync(file)) return null
  const { DatabaseSync } = await loadSqlite()
  if (file !== ':memory:') {
    ensureDirectory()
    closeSync(openSync(file, 'a', 0o600)) // SQLite would create it readable by others.
  }
  const database = new DatabaseSync(file)
  if (file !== ':memory:') chmodSync(file, 0o600)
  database.exec('PRAGMA busy_timeout = 5000')
  database.exec('PRAGMA secure_delete = ON')
  database.exec(SCHEMA)

  const remove = (id) => {
    database.prepare('DELETE FROM passage_terms WHERE rowid IN (SELECT rowid FROM passages WHERE page = ?)').run(id)
    database.prepare('DELETE FROM passages WHERE page = ?').run(id)
    database.prepare('DELETE FROM pages WHERE id = ?').run(id)
  }
  const transaction = (work) => {
    database.exec('BEGIN IMMEDIATE')
    try {
      work()
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  return {
    save(id, url, passages) {
      transaction(() => {
        remove(id)
        const characters = passages.reduce((sum, passage) => sum + passage.text.length, 0)
        database.prepare('INSERT INTO pages VALUES (?, ?, ?, ?)').run(id, url, new Date().toISOString(), characters)
        const addPassage = database.prepare('INSERT INTO passages (page, position, heading, body) VALUES (?, ?, ?, ?)')
        const addTerms = database.prepare('INSERT INTO passage_terms (rowid, terms) VALUES (?, ?)')
        passages.forEach(({ heading, text }, position) => {
          const { lastInsertRowid } = addPassage.run(id, position, heading, text)
          addTerms.run(lastInsertRowid, tokenize(`${heading} ${text}`).join(' '))
        })
      })
    },
    /** Removed text must also leave the file, not only the index. */
    prune(ids) {
      if (ids.length === 0) return
      transaction(() => ids.forEach(remove))
      database.exec("INSERT INTO passage_terms (passage_terms) VALUES ('optimize')")
      database.exec('VACUUM')
    },
    ids: () => new Set(database.prepare('SELECT id FROM pages').all().map((row) => row.id)),
    read(id) {
      const page = database.prepare('SELECT * FROM pages WHERE id = ?').get(id)
      if (!page) return null
      const passages = database
        .prepare('SELECT position, heading, body AS text FROM passages WHERE page = ? ORDER BY position')
        .all(id)
        .map((row) => ({ ...row }))
      return { ...page, passages }
    },
    /** Best passage per page. Score rewards passages that cover the whole query. */
    search(query, isVisible = () => true, limit = 50) {
      const terms = [...new Set(tokenize(query))]
      if (terms.length === 0) return []
      // Filter before the limit, or hidden pages could crowd out visible ones.
      const saved = database.prepare('SELECT id FROM pages').all().map((row) => row.id)
      const visible = saved.filter(isVisible)
      const isPartial = visible.length < saved.length
      const rows = database
        .prepare(`
          SELECT passages.page, passages.position, passages.heading, passages.body, hits.score
          FROM (
            SELECT passage_terms.rowid AS rowid, -bm25(passage_terms) AS score
            FROM passage_terms ${isPartial ? 'JOIN passages ON passages.rowid = passage_terms.rowid' : ''}
            WHERE passage_terms MATCH ? ${isPartial ? 'AND passages.page IN (SELECT value FROM json_each(?))' : ''}
            ORDER BY score DESC LIMIT 1000
          ) AS hits JOIN passages ON passages.rowid = hits.rowid
        `)
        .all(terms.map((term) => `"${term}"`).join(' OR '), ...(isPartial ? [JSON.stringify(visible)] : []))
      const best = new Map()
      for (const row of rows) {
        const present = new Set(tokenize(`${row.heading} ${row.body}`))
        const matched = terms.filter((term) => present.has(term))
        const score = row.score * (0.4 + 0.6 * (matched.length / terms.length))
        if (score > (best.get(row.page)?.score ?? 0)) {
          best.set(row.page, { page: row.page, position: row.position, heading: row.heading, text: row.body, matched, score })
        }
      }
      return [...best.values()].sort((left, right) => right.score - left.score).slice(0, limit)
    },
    close: () => database.close(),
  }
}
