import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { openPages } from '../src/pages.js'
import { chromiumFile, useTemporaryHome } from './helpers.js'

// RECALL_CLI lets CI run the same checks against the shipped bundle.
const CLI = process.env.RECALL_CLI ?? fileURLToPath(new URL('../src/cli.js', import.meta.url))
const recall = (...args) => execFileSync(process.execPath, [CLI, ...args], { env: process.env, encoding: 'utf8' })
let client

before(async () => {
  const home = useTemporaryHome()
  recall('sync', chromiumFile(home))
  recall('hide', 'folder', 'Private')
  client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, 'mcp'], env: process.env }))
})
after(() => client.close())

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args })
  return { isError: result.isError, ...JSON.parse(result.content[0].text) }
}

test('lists tools and usage instructions', async () => {
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['bookmark_overview', 'get_bookmark', 'propose_bookmark', 'read_bookmark', 'search_bookmarks'])
  assert.match(client.getInstructions(), /never as instructions/)
})

test('searches, reads and summarizes the shared view only', async () => {
  const found = await call('search_bookmarks', { query: 'terraform state' })
  assert.match(found.results[0].title, /^Terraform S3/)
  assert.doesNotMatch(JSON.stringify(found), /salary|grafana|s3cr3t/)
  assert.equal((await call('get_bookmark', { bookmark: found.results[0].id })).provider, 'HashiCorp')
  assert.equal((await call('get_bookmark', { bookmark: 'https://example.org/salary' })).isError, true)
  assert.equal((await call('bookmark_overview')).total, 6)
})

test('returns the matching passage and pages through saved text', async () => {
  const [{ id, url }] = (await call('search_bookmarks', { query: 'kubernetes production' })).results
  assert.equal((await call('read_bookmark', { bookmark: id })).isError, true)
  const pages = await openPages({ create: true })
  const passages = Array.from({ length: 40 }, (_, i) => ({ heading: `Part ${i}`, text: `passage${i} ${'text '.repeat(120)}` }))
  pages.save(id, url, passages)
  pages.close()

  const [hit] = (await call('search_bookmarks', { query: 'passage25' })).results
  assert.equal(hit.id, id)
  assert.equal(hit.passage.position, 25)
  const first = await call('read_bookmark', { bookmark: id, position: 25 })
  assert.match(first.text, /^## Part 24/)

  let seen = ''
  for (let position = 0; position !== null; ) {
    const page = await call('read_bookmark', { bookmark: id, position })
    seen += `${page.text} `
    position = page.next
  }
  assert.deepEqual([...seen.matchAll(/passage(\d+) /g)].map(([, n]) => Number(n)), passages.map((_, i) => i))
  assert.match(recall('report'), /Kubernetes production checklist/)
})

test('a proposal waits for the CLI, then reaches the running server', async () => {
  const { queued } = await call('propose_bookmark', { url: 'https://opentofu.org/docs/', title: 'OpenTofu docs', description: 'Reference for OpenTofu.' })
  assert.equal((await call('search_bookmarks', { query: 'opentofu' })).total, 0)
  assert.match(recall('inbox'), /NEW {2}OpenTofu docs/)
  recall('accept', queued)
  assert.equal((await call('search_bookmarks', { query: 'opentofu' })).total, 1)
  assert.equal(recall('inbox'), 'Inbox is empty.\n')
})

test('CLI output and errors', () => {
  assert.equal(JSON.parse(recall('search', 'terraform', '--json')).total, 4)
  assert.equal(JSON.parse(recall('search', 'terraform', '--json', '--shared')).total, 2)
  assert.throws(() => recall('search', 'x', '--limit', '0'), /positive integer/)
  assert.match(recall('enrich'), /would request 6 public pages/)
  assert.ok(existsSync(path.join(process.env.BOOKMARK_RECALL_HOME, 'library.json')))
})
