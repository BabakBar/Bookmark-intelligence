// Downloads the benchmark pages and near-neighbour distractors into a directory.
// Usage: node bench/fetch.js <directory>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { PAGES } from './corpus.js'

const PER_SITE = 55
const DISTRACTOR_INDEXES = [
  ['https://www.postgresql.org/docs/current/', /\/current\/[\w-]+\.html$/],
  ['https://docs.python.org/3/library/index.html', /\/library\/[\w.-]+\.html$/],
  ['https://sre.google/sre-book/table-of-contents/', /\/sre-book\/[\w-]+\/$/],
  ['https://kubernetes.io/docs/concepts/', /\/docs\/concepts\/[\w/-]+\/$/],
  ['https://kubernetes.io/docs/tasks/', /\/docs\/tasks\/[\w/-]+\/$/],
  ['https://developer.hashicorp.com/terraform/language', /\/terraform\/language\/[\w/-]+$/],
  ['https://go.dev/blog/all', /\/blog\/[\w-]+$/],
]
const directory = process.argv[2]
if (!directory) throw new Error('Give a directory outside the repository.')
mkdirSync(directory, { recursive: true })

async function download(url) {
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; link-preview)' }
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

const withoutSlash = (url) => url.replace(/\/$/, '')
const wanted = new Set(PAGES.map(([, url]) => withoutSlash(url)))
const queue = [...PAGES]
await Promise.all(DISTRACTOR_INDEXES.map(async ([index, pattern], site) => {
  const links = new Set()
  for (const [, href] of (await download(index)).matchAll(/href="?([^"\s>#]+)/g)) {
    const url = URL.canParse(href, index) ? new URL(href, index).href : ''
    if (url.startsWith(new URL(index).origin) && pattern.test(url) && !wanted.has(withoutSlash(url))) links.add(url)
  }
  const step = Math.max(1, Math.floor(links.size / PER_SITE))
  const picked = [...links].filter((_, position) => position % step === 0).slice(0, PER_SITE)
  picked.forEach((url, position) => queue.push([`distractor-${site}-${position}`, url]))
}))

let failed = 0
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const [name, url] = item
    const file = path.join(directory, `${name}.json`)
    if (existsSync(file)) continue
    try {
      writeFileSync(file, JSON.stringify({ name, url, html: await download(url) }))
    } catch (error) {
      failed += 1
      console.log(`${error.message} ${url}`)
    }
  }
}))
console.log(`Done, ${failed} failed.`)
