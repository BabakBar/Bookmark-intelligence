import { createHash } from 'node:crypto'
import {
  appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { deriveBookmarkMetadata } from '../../frontend/src/bookmarkSignals.js'
import { canonicalizeUrl } from '../../frontend/src/bookmarkUrl.js'
import { newest, parseSource } from './sources.js'

/**
 * The library keeps one snapshot per source plus separate annotations, and
 * derives the merged view on load. Re-syncing a source therefore replaces what
 * that source said without losing descriptions or another source's records.
 */
const EMPTY_LIBRARY = { version: 1, sources: {}, annotations: {} }
const DEFAULT_CONFIG = { hiddenFolders: [], hiddenDomains: [], shareNotes: false, recordUsage: true }
// Later kinds win for titles; a live browser is the freshest evidence.
const SOURCE_ORDER = ['inbox', 'backup', 'html', 'chromium']

export function dataDirectory() {
  if (process.env.BOOKMARK_RECALL_HOME) return path.resolve(process.env.BOOKMARK_RECALL_HOME)
  const base = process.env.XDG_DATA_HOME || path.join(homedir(), '.local', 'share')
  return path.join(base, 'bookmark-recall')
}

export function filePath(name) {
  return path.join(dataDirectory(), name)
}

export function ensureDirectory() {
  mkdirSync(dataDirectory(), { recursive: true, mode: 0o700 })
}

function readJson(name, fallback) {
  const file = filePath(name)
  if (!existsSync(file)) return structuredClone(fallback)
  try {
    return { ...structuredClone(fallback), ...JSON.parse(readFileSync(file, 'utf8')) }
  } catch (error) {
    throw new Error(`Cannot read ${file}: ${error.message}`)
  }
}

function writeJson(name, value) {
  ensureDirectory()
  const file = filePath(name)
  const temporary = `${file}.${process.pid}.tmp`
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 })
  renameSync(temporary, file)
}

export const loadLibrary = () => readJson('library.json', EMPTY_LIBRARY)
export const saveLibrary = (library) => writeJson('library.json', library)
export const loadConfig = () => readJson('config.json', DEFAULT_CONFIG)
export const saveConfig = (config) => writeJson('config.json', config)

export function appendPrivateLine(name, value) {
  ensureDirectory()
  const file = filePath(name)
  appendFileSync(file, `${JSON.stringify(value)}\n`, { mode: 0o600 })
  chmodSync(file, 0o600)
}

export function readLines(name) {
  const file = filePath(name)
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

export function modifiedAt(file) {
  return statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0
}

export function libraryStamp(library) {
  const files = ['library.json', 'config.json'].map(filePath)
  for (const source of Object.values(library.sources)) {
    if (source.kind === 'chromium') files.push(...source.files)
  }
  return files.map(modifiedAt).join(':')
}

export function bookmarkId(url) {
  return createHash('sha256').update(canonicalizeUrl(url)).digest('hex').slice(0, 10)
}

export function readSource(files) {
  const parsed = files.map((file) => parseSource(readFileSync(file, 'utf8'), path.basename(file)))
  return {
    kind: parsed[0].kind,
    files: files.map((file) => path.resolve(file)),
    syncedAt: new Date().toISOString(),
    records: parsed.flatMap((source) => source.records),
  }
}

/** Re-read live browser files in memory. A locked or missing file keeps the snapshot. */
export function refreshLiveSources(library) {
  for (const [name, source] of Object.entries(library.sources)) {
    if (source.kind !== 'chromium') continue
    const files = source.files.filter(existsSync)
    if (files.length === 0) continue
    if (!files.some((file) => modifiedAt(file) > Date.parse(source.syncedAt))) continue
    try {
      library.sources[name] = { ...readSource(files), files: source.files }
    } catch {
      // The browser may be mid-write; the previous snapshot is still valid.
    }
  }
  return library
}

function emptyBookmark(canonicalUrl) {
  return {
    id: bookmarkId(canonicalUrl),
    canonicalUrl,
    url: '',
    title: '',
    domain: new URL(canonicalUrl).hostname,
    folders: [],
    tags: [],
    sources: [],
    note: '',
    keepReason: '',
    description: '',
    descriptionSource: null,
    linkStatus: 'unchecked',
    status: 'active',
    reviewState: 'unreviewed',
    addedAt: null,
    lastUsedAt: null,
  }
}

function addUnique(list, value) {
  if (value && !list.includes(value)) list.push(value)
}

export function mergedBookmarks(library) {
  const merged = new Map()
  const sources = Object.entries(library.sources).sort(
    ([, left], [, right]) => SOURCE_ORDER.indexOf(left.kind) - SOURCE_ORDER.indexOf(right.kind),
  )

  for (const [name, source] of sources) {
    for (const record of source.records) {
      const canonicalUrl = canonicalizeUrl(record.url)
      if (!canonicalUrl) continue
      if (!merged.has(canonicalUrl)) merged.set(canonicalUrl, emptyBookmark(canonicalUrl))
      const bookmark = merged.get(canonicalUrl)

      // The parsed form has no raw line breaks or terminal codes to print.
      bookmark.url = new URL(record.url).href
      bookmark.title = record.title
      addUnique(bookmark.sources, name)
      addUnique(bookmark.folders, record.folder?.join(' > '))
      for (const tag of record.tags ?? []) addUnique(bookmark.tags, tag)
      if (!bookmark.addedAt || (record.addedAt && record.addedAt < bookmark.addedAt)) {
        bookmark.addedAt = record.addedAt ?? null
      }
      bookmark.lastUsedAt = newest(bookmark.lastUsedAt, record.lastUsedAt)
      if (record.description) {
        bookmark.description = record.description
        bookmark.descriptionSource = 'export'
      }
      for (const field of ['note', 'keepReason', 'status', 'reviewState']) {
        if (record[field]) bookmark[field] = record[field]
      }
    }
  }

  for (const bookmark of merged.values()) {
    const annotation = library.annotations[bookmark.id]
    if (annotation?.description) {
      bookmark.description = annotation.description
      bookmark.descriptionSource = annotation.descriptionSource
    }
    if (annotation?.linkStatus) bookmark.linkStatus = annotation.linkStatus
    if (annotation?.reason && !bookmark.keepReason) bookmark.keepReason = annotation.reason
    for (const tag of annotation?.tags ?? []) addUnique(bookmark.tags, tag)

    const { topics, provider, contentType } = deriveBookmarkMetadata({
      ...bookmark,
      originalFolders: bookmark.folders,
      rootFolders: bookmark.folders.map((folder) => folder.split(' > ')[0]),
    })
    Object.assign(bookmark, { topics, provider, contentType })
  }
  return [...merged.values()]
}

export function findBookmark(bookmarks, reference) {
  const value = String(reference).trim()
  const canonicalUrl = canonicalizeUrl(value)
  if (canonicalUrl) return bookmarks.find((item) => item.canonicalUrl === canonicalUrl) ?? null
  if (value.length < 4) return null
  const matches = bookmarks.filter((item) => item.id.startsWith(value))
  return matches.length === 1 ? matches[0] : null
}
