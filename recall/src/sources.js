import { existsSync, readdirSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import path from 'node:path'
import { isSupportedBookmarkUrl } from '../../frontend/src/bookmarkUrl.js'
import { cleanText, decodeEntities, parseAttributes } from './text.js'

const CHROME_EPOCH_OFFSET_SECONDS = 11_644_473_600
const BACKUP_SCHEMA = 'bookmark-intelligence-workspace'

function isoFromSeconds(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  const date = new Date(seconds * 1000)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Chromium stores microseconds since 1601-01-01. "0" means never. */
function isoFromChrome(value) {
  const microseconds = Number(value)
  if (!microseconds) return null
  return isoFromSeconds(microseconds / 1_000_000 - CHROME_EPOCH_OFFSET_SECONDS)
}

export function newest(left, right) {
  if (!left || !right) return left || right || null
  return left > right ? left : right
}

export function parseChromeBookmarks(json) {
  const roots = JSON.parse(json)?.roots
  if (!roots || typeof roots !== 'object') throw new Error('Not a Chromium Bookmarks file.')

  const records = []
  const visit = (node, folder) => {
    if (node?.type === 'url' && isSupportedBookmarkUrl(node.url)) {
      records.push({
        url: node.url,
        title: cleanText(node.name) || new URL(node.url).hostname,
        folder,
        addedAt: isoFromChrome(node.date_added),
        lastUsedAt: isoFromChrome(node.date_last_used),
      })
    }
    for (const child of node?.children ?? []) {
      visit(child, child.type === 'folder' ? [...folder, cleanText(child.name)] : folder)
    }
  }
  // Root names are localized ("Lesezeichenleiste"), so folders start below them.
  for (const root of Object.values(roots)) visit(root, [])
  return records
}

/** Netscape bookmark HTML: exported by every browser, Raindrop and Pinboard. */
export function parseBookmarkHtml(html) {
  const records = []
  const stack = []
  let pendingFolder = null
  let lastRecord = null
  let sawList = false

  const tokens =
    /<h3\b([^>]*)>([\s\S]*?)<\/h3>|<a\b([^>]*)>([\s\S]*?)<\/a>|<dd>([^<]*)|<(\/?)dl\b[^>]*>/gi
  for (const match of html.matchAll(tokens)) {
    const [, folderAttributes, folderName, linkAttributes, linkText, description, closing] = match
    if (folderName !== undefined) {
      const name = cleanText(decodeEntities(folderName.replace(/<[^>]*>/g, '')))
      const isToolbar =
        parseAttributes(folderAttributes).personal_toolbar_folder === 'true' ||
        (stack.filter(Boolean).length === 0 && name === 'Bookmarks bar')
      pendingFolder = isToolbar ? '' : name || 'Untitled'
      lastRecord = null
    } else if (linkText !== undefined) {
      const attributes = parseAttributes(linkAttributes)
      const url = attributes.href?.trim()
      lastRecord = null
      if (!url || !isSupportedBookmarkUrl(url)) continue
      lastRecord = {
        url,
        title:
          cleanText(decodeEntities(linkText.replace(/<[^>]*>/g, ''))) || new URL(url).hostname,
        folder: stack.filter(Boolean),
        addedAt: isoFromSeconds(Number(attributes.add_date)),
        tags: (attributes.tags ?? '').split(',').map((tag) => cleanText(tag)).filter(Boolean),
      }
      records.push(lastRecord)
    } else if (description !== undefined) {
      if (lastRecord) lastRecord.description = cleanText(decodeEntities(description))
    } else if (closing) {
      stack.pop()
    } else {
      sawList = true
      stack.push(pendingFolder ?? '')
      pendingFolder = null
    }
  }
  if (!sawList) throw new Error('No bookmark list found in the HTML file.')
  return records
}

export function parseWorkspaceBackup(json) {
  const data = JSON.parse(json)
  if (data?.schema !== BACKUP_SCHEMA || !Array.isArray(data.bookmarks)) {
    throw new Error('Not a Bookmark Intelligence workspace backup.')
  }
  return data.bookmarks
    .filter((record) => isSupportedBookmarkUrl(record?.url))
    .flatMap((record) => {
      const paths = record.folderPaths?.length ? record.folderPaths : [[]]
      return paths.map((folder) => ({
        url: record.url,
        title: cleanText(record.title) || new URL(record.url).hostname,
        folder: folder.map((name) => cleanText(name)),
        addedAt: record.addedAt ?? null,
        lastUsedAt: record.lastOpenedAt ?? null,
        tags: (record.userTags ?? []).map((tag) => cleanText(tag)),
        note: record.userNote ?? '',
        keepReason: record.keepReason ?? '',
        status: record.status,
        reviewState: record.reviewState,
      }))
    })
}

export function parseSource(content, fileName) {
  if (!content.trimStart().startsWith('{')) {
    return { kind: 'html', records: parseBookmarkHtml(content) }
  }
  const data = JSON.parse(content)
  if (data.schema === BACKUP_SCHEMA) {
    return { kind: 'backup', records: parseWorkspaceBackup(content) }
  }
  if (data.roots) return { kind: 'chromium', records: parseChromeBookmarks(content) }
  throw new Error(`${fileName} is not a browser export, Chromium file, or workspace backup.`)
}

function browserRoots(home, system) {
  if (system === 'darwin') {
    const base = path.join(home, 'Library', 'Application Support')
    return {
      Chrome: path.join(base, 'Google', 'Chrome'),
      Chromium: path.join(base, 'Chromium'),
      Brave: path.join(base, 'BraveSoftware', 'Brave-Browser'),
      Edge: path.join(base, 'Microsoft Edge'),
      Vivaldi: path.join(base, 'Vivaldi'),
      Arc: path.join(base, 'Arc', 'User Data'),
    }
  }
  if (system === 'win32') {
    const base = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local')
    return {
      Chrome: path.join(base, 'Google', 'Chrome', 'User Data'),
      Brave: path.join(base, 'BraveSoftware', 'Brave-Browser', 'User Data'),
      Edge: path.join(base, 'Microsoft', 'Edge', 'User Data'),
      Vivaldi: path.join(base, 'Vivaldi', 'User Data'),
    }
  }
  const base = path.join(home, '.config')
  return {
    Chrome: path.join(base, 'google-chrome'),
    Chromium: path.join(base, 'chromium'),
    Brave: path.join(base, 'BraveSoftware', 'Brave-Browser'),
    Edge: path.join(base, 'microsoft-edge'),
    Vivaldi: path.join(base, 'vivaldi'),
  }
}

/** Every Chromium profile on this machine that has bookmarks. Reads nothing. */
export function findBrowserProfiles(home = homedir(), system = platform()) {
  const profiles = []
  for (const [browser, root] of Object.entries(browserRoots(home, system))) {
    if (!existsSync(root)) continue
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      // Recent Chrome keeps account-synced bookmarks in a second file.
      const files = ['Bookmarks', 'AccountBookmarks']
        .map((file) => path.join(root, entry.name, file))
        .filter((file) => existsSync(file))
      if (files.length) profiles.push({ name: `${browser}/${entry.name}`, files })
    }
  }
  return profiles
}


