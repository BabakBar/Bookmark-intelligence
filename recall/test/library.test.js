import assert from 'node:assert/strict'
import { mkdirSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, test } from 'node:test'
import { applyProposal, pendingProposals, propose, recordDecision } from '../src/inbox.js'
import {
  bookmarkId, findBookmark, loadLibrary, mergedBookmarks, readSource, refreshLiveSources, saveLibrary,
} from '../src/library.js'
import { findBrowserProfiles, parseBookmarkHtml, parseSource } from '../src/sources.js'
import { chromiumFile, useTemporaryHome } from './helpers.js'

let home
beforeEach(() => {
  home = useTemporaryHome()
})

function synced(extra) {
  const library = loadLibrary()
  library.sources['Chrome/Default'] = readSource([chromiumFile(home, extra)])
  return library
}

test('reads a Chromium profile without localized root names or unsafe links', () => {
  const bookmarks = mergedBookmarks(synced())
  assert.equal(bookmarks.length, 8)
  const s3 = bookmarks.find((item) => item.title.startsWith('Terraform S3'))
  assert.deepEqual(s3.folders, ['Cld > AWS'])
  assert.equal(s3.addedAt, '2025-07-25T00:00:03.000Z')
  assert.equal(bookmarks.filter((item) => item.title.startsWith('EC2')).length, 2)
})

test('reads Netscape HTML with nesting, entities, toolbar flag and descriptions', () => {
  const records = parseBookmarkHtml(`<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
    <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Lesezeichenleiste</H3><DL><p>
      <DT><H3>Dev &amp; Ops</H3><DL><p>
        <DT><A HREF="https://example.com/?a=1&amp;b=2" ADD_DATE="1753401603" TAGS="x,y">R&amp;D</A>
        <DD>A short summary
      </DL><p>
      <DT><A HREF="https://example.com/after" ADD_DATE="1753401603000000">After</A>
    </DL><p></DL>`)
  assert.equal(records.length, 2)
  assert.deepEqual(records[0].folder, ['Dev & Ops'])
  assert.equal(records[0].url, 'https://example.com/?a=1&b=2')
  assert.equal(records[0].description, 'A short summary')
  assert.deepEqual(records[0].tags, ['x', 'y'])
  assert.deepEqual(records[1].folder, [])
  assert.equal(records[1].addedAt, null)
})

test('agrees with the app importer on its own fixture', async () => {
  const { readFileSync } = await import('node:fs')
  const fixture = new URL('../../frontend/e2e/fixtures/devcld-bookmarks.html', import.meta.url)
  const records = parseBookmarkHtml(readFileSync(fixture, 'utf8'))
  assert.equal(new Set(records.map((record) => bookmarkId(record.url))).size, 5)
  assert.deepEqual(records.at(-1).folder, ['Sia'])
})

test('rejects unknown files', () => {
  assert.throws(() => parseSource('{"a":1}', 'x.json'), /not a browser export/)
  assert.throws(() => parseSource('hello', 'x.html'), /No bookmark list/)
})

test('merges workspace context and keeps descriptions across re-sync', () => {
  const library = synced()
  const url = 'https://learnk8s.io/production-best-practices'
  library.sources.backup = parseSourceRecord({
    schema: 'bookmark-intelligence-workspace',
    bookmarks: [{ url, title: 'Old title', folderPaths: [['Cld']], userTags: ['prod'], userNote: 'Used at work', reviewState: 'keep', status: 'active' }],
  })
  library.annotations[bookmarkId(url)] = { description: 'Checklist', descriptionSource: 'page' }
  library.sources['Chrome/Default'] = readSource([chromiumFile(home)])

  const bookmark = findBookmark(mergedBookmarks(library), url)
  assert.match(bookmark.title, /^Learnk8s/)
  assert.equal(bookmark.note, 'Used at work')
  assert.equal(bookmark.description, 'Checklist')
  assert.deepEqual(bookmark.sources, ['backup', 'Chrome/Default'])
})

function parseSourceRecord(data) {
  return { ...parseSource(JSON.stringify(data), 'backup.json'), files: [], syncedAt: new Date().toISOString() }
}

test('picks up live browser changes, including deletions', () => {
  const library = synced()
  const file = chromiumFile(home, [{ type: 'url', name: 'New', url: 'https://example.net/new', date_added: '0' }])
  const later = new Date(Date.now() + 5000)
  utimesSync(file, later, later)
  assert.equal(mergedBookmarks(refreshLiveSources(library)).length, 9)
  chromiumFile(home)
  utimesSync(file, new Date(Date.now() + 9000), new Date(Date.now() + 9000))
  assert.equal(mergedBookmarks(refreshLiveSources(library)).length, 8)
})

test('stores the library privately', () => {
  saveLibrary(synced())
  const file = path.join(process.env.BOOKMARK_RECALL_HOME, 'library.json')
  assert.equal(statSync(file).mode & 0o777, 0o600)
})

test('finds profiles with local and account bookmarks', () => {
  const profile = path.join(home, '.config', 'google-chrome', 'Profile 1')
  mkdirSync(profile, { recursive: true })
  for (const name of ['Bookmarks', 'AccountBookmarks']) writeFileSync(path.join(profile, name), '{}')
  const profiles = findBrowserProfiles(home, 'linux')
  assert.equal(profiles.length, 1)
  assert.equal(profiles[0].name, 'Chrome/Profile 1')
  assert.equal(profiles[0].files.length, 2)
})

test('a proposal changes nothing until it is accepted', () => {
  const library = synced()
  const proposal = propose({ url: 'https://opentofu.org/docs/', title: 'OpenTofu', description: 'Docs for OpenTofu.', tags: ['IaC'] })
  assert.throws(() => propose({ url: 'https://opentofu.org/docs/', title: 'OpenTofu', description: 'Docs for OpenTofu.' }), /already waiting/)
  assert.throws(() => propose({ url: 'file:///etc/passwd' }), /HTTP/)
  assert.equal(pendingProposals().length, 1)
  assert.equal(findBookmark(mergedBookmarks(library), proposal.url), null)

  applyProposal(library, proposal, false)
  recordDecision(proposal.id, 'accepted')
  const saved = findBookmark(mergedBookmarks(library), proposal.url)
  assert.equal(saved.description, 'Docs for OpenTofu.')
  assert.deepEqual(saved.tags, ['iac'])
  assert.equal(pendingProposals().length, 0)
})
