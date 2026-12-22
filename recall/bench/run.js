// Measures how often the right bookmark is found.
// Usage: node bench/run.js <directory from fetch.js>
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createEngine } from '../src/engine.js'
import { extractDescription } from '../src/enrich.js'
import { bookmarkId, mergedBookmarks } from '../src/library.js'
import { openPages } from '../src/pages.js'
import { readPassages } from '../src/readable.js'
import { cleanText, decodeEntities } from '../src/text.js'
import { QUESTIONS } from './corpus.js'

const directory = process.argv[2]
const documents = readdirSync(directory).filter((file) => file.endsWith('.json')).map((file) => {
  const { name, url, html } = JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
  const title = cleanText(decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? name))
  return { name, url, title, description: extractDescription(html), passages: readPassages(html) }
})
const names = new Map(documents.map((item) => [bookmarkId(item.url), item.name]))

async function build({ descriptions, isSaved }) {
  const records = documents.map(({ url, title, description }) => ({ url, title, folder: [], ...(descriptions && { description }) }))
  const bookmarks = mergedBookmarks({ sources: { bench: { kind: 'html', records } }, annotations: {} })
  const pages = await openPages({ file: ':memory:', create: true })
  documents.forEach((item, position) => {
    if (item.passages.length && isSaved(position)) pages.save(bookmarkId(item.url), item.url, item.passages)
  })
  return createEngine(bookmarks, pages)
}

const VARIANTS = {
  'titles only': { descriptions: false, isSaved: () => false },
  '+ descriptions': { descriptions: true, isSaved: () => false },
  '+ page text': { descriptions: true, isSaved: () => true },
  'a third of pages unavailable': { descriptions: true, isSaved: (position) => position % 3 !== 0 },
}
console.log(`${documents.length} pages, ${QUESTIONS.length} questions. Cells: first place / top five.`)
for (const [label, variant] of Object.entries(VARIANTS)) {
  const engine = await build(variant)
  const groups = {}
  const started = performance.now()
  for (const [kind, question, expected] of QUESTIONS) {
    const found = engine.search(question, { limit: 5 }).results.map(({ bookmark }) => names.get(bookmark.id))
    for (const group of [kind, 'all']) {
      groups[group] ??= { asked: 0, first: 0, five: 0 }
      groups[group].asked += 1
      groups[group].first += found[0] === expected
      groups[group].five += found.includes(expected)
    }
  }
  const percent = (value, { asked }) => `${Math.round((100 * value) / asked)}%`
  const cells = Object.entries(groups).map(([name, group]) => `${name} ${percent(group.first, group)}/${percent(group.five, group)}`)
  console.log(`${label.padEnd(30)}${cells.join('  ')}  ${Math.round((performance.now() - started) / QUESTIONS.length)} ms each`)
}
