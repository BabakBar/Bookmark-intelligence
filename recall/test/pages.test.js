import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, test } from 'node:test'
import { createEngine, createEngineReader } from '../src/engine.js'
import { annotate, describePage, enrich } from '../src/enrich.js'
import { loadConfig, loadLibrary, mergedBookmarks, readSource, saveConfig, saveLibrary } from '../src/library.js'
import { openPages } from '../src/pages.js'
import { agentView } from '../src/privacy.js'
import { readPassages } from '../src/readable.js'
import { recordUsage, usageReport } from '../src/usage.js'
import { chromiumFile, useTemporaryHome } from './helpers.js'

const filler = 'This paragraph is long enough for the reader to treat the page as an article and keep it. '
const ARTICLE = `<html><head><title>T</title></head><body><nav>Menu Home About</nav><article>
  <h1>Operations guide</h1><p>${filler.repeat(4)}</p>
  <h2>Draining nodes</h2><p>Evict workloads with a disruption budget before maintenance. ${filler.repeat(3)}</p>
  <ul><li><p>Nested item once</p></li></ul></article><footer>Imprint</footer></body></html>`

let bookmarks
const byTitle = (text) => bookmarks.find((item) => item.title.includes(text))
beforeEach(() => {
  const home = useTemporaryHome()
  const library = loadLibrary()
  library.sources.chrome = readSource([chromiumFile(home)])
  saveLibrary(library)
  bookmarks = mergedBookmarks(library)
})

test('keeps article text under its headings, without menus or repeats', () => {
  const passages = readPassages(ARTICLE)
  const text = passages.map((passage) => passage.text).join('\n')
  assert.match(passages.find((passage) => passage.heading === 'Draining nodes').text, /disruption budget/)
  assert.doesNotMatch(text, /Menu Home|Imprint/)
  assert.equal(text.match(/Nested item once/g).length, 1)
  assert.deepEqual(readPassages('<html><body><div id="root"></div></body></html>'), [])
})

test('finds a bookmark by what its page says, and replaces text on refresh', async () => {
  const pages = await openPages({ create: true })
  const target = byTitle('Learnk8s')
  const passages = [{ heading: 'Intro', text: 'General advice' }, { heading: 'Draining nodes', text: 'Use a disruption budget for eviction' }]
  pages.save(target.id, target.url, passages)
  pages.save(target.id, target.url, passages)

  const { results, total } = createEngine(bookmarks, pages).search('eviction disruption budgets')
  assert.equal(total, 1)
  assert.equal(results[0].bookmark.id, target.id)
  assert.equal(results[0].passage.position, 1)
  assert.equal(pages.read(target.id).passages.length, 2)

  pages.save(target.id, target.url, [{ heading: '', text: 'Entirely different' }])
  assert.equal(createEngine(bookmarks, pages).search('eviction').total, 0)
  assert.equal(statSync(path.join(process.env.BOOKMARK_RECALL_HOME, 'pages.db')).mode & 0o777, 0o600)
  pages.close()
})

test('query syntax is searched as plain words', async () => {
  const pages = await openPages({ file: ':memory:', create: true })
  pages.save(bookmarks[0].id, bookmarks[0].url, [{ heading: '', text: 'near miss' }])
  const engine = createEngine(bookmarks, pages)
  for (const query of ['"', 'NEAR(', 'a* OR b"', 'terms:miss', '-- miss']) assert.doesNotThrow(() => engine.search(query), query)
  assert.equal(engine.search('terms:miss').total > 0, true)
})

test('hidden pages cannot be found or read, and filters apply to page text', async () => {
  const pages = await openPages({ file: ':memory:', create: true })
  for (const item of bookmarks) pages.save(item.id, item.url, [{ heading: '', text: 'zebra crossing' }])
  const secret = byTitle('salary')
  const view = agentView(bookmarks, { ...loadConfig(), hiddenFolders: ['Private'] })
  const engine = createEngine(view, pages)
  assert.equal(engine.search('zebra', { limit: 50 }).total, view.length)
  assert.equal(engine.readPage(secret.id), null)
  assert.equal(engine.search('zebra', { limit: 50, filters: { folder: 'AWS' } }).total, 3)
})

test('a page that could not be saved is not buried by ones that were', async () => {
  const pages = await openPages({ file: ':memory:', create: true })
  for (const item of bookmarks) {
    if (!item.title.startsWith('Terraform S3')) pages.save(item.id, item.url, [{ heading: '', text: 'terraform appears here in passing' }])
  }
  assert.match(createEngine(bookmarks, pages).search('terraform state locking').results[0].bookmark.title, /^Terraform S3/)
})

test('the running reader notices new pages and settings', async () => {
  const read = createEngineReader()
  assert.equal((await read()).search('quokka').total, 0)
  const pages = await openPages({ create: true })
  pages.save(byTitle('Learnk8s').id, 'https://x.test/', [{ heading: '', text: 'quokka' }])
  pages.close()
  assert.equal((await read()).search('quokka').total, 1)
  saveConfig({ ...loadConfig(), hiddenDomains: ['learnk8s.io'] })
  assert.equal((await read()).search('quokka').total, 0)
})

test('enrichment returns text, falls back to an excerpt, and keeps accepted wording', async () => {
  const html = async () => new Response(ARTICLE, { headers: { 'content-type': 'text/html' } })
  const result = await describePage('https://example.com/', { fetchImpl: html, checkHost: async () => {} })
  assert.ok(result.passages.length > 0)
  assert.equal(result.descriptionSource, 'excerpt')
  const kept = annotate({ description: 'Mine', descriptionSource: 'accepted-proposal' }, result)
  assert.equal(kept.description, 'Mine')
  assert.equal(kept.linkStatus, 'ok')
  assert.equal('passages' in kept, false)
})

test('reports use and missed searches, only while recording is on', (t) => {
  // Everything in one millisecond: only the order of the log tells them apart.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  recordUsage({ event: 'search', via: 'mcp', query: 'rephrased later', total: 3, coverage: 0.2 })
  recordUsage({ event: 'read', via: 'mcp', id: 'abc' })
  recordUsage({ event: 'search', via: 'cli', query: 'weak match', total: 3, coverage: 0.3 })
  recordUsage({ event: 'search', via: 'cli', query: 'nothing', total: 0, coverage: 0 })
  saveConfig({ ...loadConfig(), recordUsage: false })
  recordUsage({ event: 'read', via: 'mcp', id: 'def' })
  const report = usageReport(14)
  assert.deepEqual([report.searches, report.byAgents], [3, 1])
  assert.deepEqual(report.used, [['abc', 1]])
  assert.deepEqual(report.missed.map(([query]) => query), ['weak match', 'nothing'])
  assert.equal(usageReport(14, Date.now() + 30 * 86_400_000).searches, 0)
})

test('requests one page at a time per site', async () => {
  const active = new Map()
  let done = 0
  const items = ['a', 'a', 'a', 'b', 'c'].map((domain, id) => ({ id, domain, url: domain }))
  await enrich(items, () => { done += 1 }, {
    describe: async (site) => {
      active.set(site, (active.get(site) ?? 0) + 1)
      assert.equal(active.get(site), 1)
      await new Promise((resolve) => setTimeout(resolve, 2))
      active.set(site, 0)
      return {}
    },
  })
  assert.equal(done, 5)
})
