import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, test } from 'node:test'
import { projectTerms, recallForProject } from '../src/context.js'
import { describePage, enrichmentCandidates, extractDescription } from '../src/enrich.js'
import { loadLibrary, mergedBookmarks, readSource } from '../src/library.js'
import { agentView, isHidden, isPrivateAddress, isPrivateHost, redactUrl } from '../src/privacy.js'
import { buildIndex, search } from '../src/search.js'
import { cleanText, tokenize } from '../src/text.js'
import { chromiumFile, useTemporaryHome } from './helpers.js'

const CONFIG = { hiddenFolders: ['Private'], hiddenDomains: [], shareNotes: false }
let home
let bookmarks
beforeEach(() => {
  home = useTemporaryHome()
  const library = loadLibrary()
  library.sources.chrome = readSource([chromiumFile(home)])
  bookmarks = mergedBookmarks(library)
})
const titles = (query, options) =>
  search(buildIndex(bookmarks), query, options).results.map(({ bookmark }) => bookmark.title)

test('ranks full matches first and understands abbreviations and diacritics', () => {
  assert.match(titles('s3 state locking terraform')[0], /^Terraform S3/)
  assert.match(titles('k8s checklists')[0], /Kubernetes production/)
  assert.match(titles('luftung')[0], /Lüftung/)
  assert.deepEqual(titles('zzzz'), [])
  assert.deepEqual(titles('the'), [])
})

test('filters combine and an empty query lists', () => {
  assert.equal(titles('', { filters: { folder: 'aws' } }).length, 3)
  assert.equal(titles('', { filters: { domain: 'hashicorp.com' } }).length, 1)
  assert.equal(titles('terraform', { filters: { folder: 'private' } }).length, 1)
})

test('agents see no hidden folder, intranet host, note or credential', () => {
  bookmarks[0].note = 'private note'
  const view = agentView(bookmarks, CONFIG)
  const serialized = JSON.stringify(view)
  for (const secret of ['salary', 'grafana', 's3cr3t', 'private note']) assert.ok(!serialized.includes(secret), secret)
  assert.equal(view.length, 6)
  assert.match(JSON.stringify(agentView(bookmarks, { ...CONFIG, shareNotes: true })), /private note/)
})

test('recognizes private hosts and secret parameters', () => {
  for (const host of ['localhost', 'nas', '10.1.2.3', '172.20.0.1', '169.254.169.254', '[::1]', '[fd00::1]', '[::ffff:10.0.0.1]', 'a.internal', 'fritz.box'])
    assert.ok(isPrivateHost(host), host)
  for (const host of ['example.com', '8.8.8.8', '172.32.0.1', '[2606:4700::1111]']) assert.ok(!isPrivateHost(host), host)
  assert.ok(isPrivateAddress('2002:a00:1::'))
  for (const key of ['token', 'X-Amz-Signature', 'accessToken', 'api_key', 'sig', 'code', 'resourcekey'])
    assert.ok(redactUrl(`https://a.com/?${key}=v1`).redacted, key)
  for (const key of ['q', 'keyword', 'authuser', 'design', 'v']) assert.ok(!redactUrl(`https://a.com/?${key}=v1`).redacted, key)
  assert.equal(redactUrl('https://a.com/#access_token=x').url, 'https://a.com/')
})

test('project context is specific and stays quiet without evidence', () => {
  const project = path.join(home, 'project')
  mkdirSync(path.join(project, 'infra'), { recursive: true })
  const index = buildIndex(agentView(bookmarks, CONFIG))
  assert.deepEqual(projectTerms(project), [])
  writeFileSync(path.join(project, 'infra', 'main.tf'), 'provider "aws" {}\nresource "aws_s3_bucket" "b" {}\n')
  writeFileSync(path.join(project, 'pyproject.toml'), 'dependencies = [\n  "fastapi[standard]>=0.1",\n]\n')
  const terms = projectTerms(project)
  for (const term of ['terraform', 'aws', 's3', 'fastapi', 'python']) assert.ok(terms.includes(term), term)
  assert.match(recallForProject(index, terms)[0].bookmark.title, /^Terraform S3/)
  assert.deepEqual(recallForProject(index, ['rust', 'cargo']), [])
})

test('extracts page descriptions in any attribute order and cleans them', () => {
  assert.equal(extractDescription(`<meta content="It&#39;s a guide to a > b\n for ops" property='og:description'>`), "It's a guide to a > b for ops")
  assert.equal(extractDescription('<meta name="description" content="short">'), '')
  assert.equal(cleanText('a\u202Eb\u0007c'), 'a b c')
  assert.equal([...cleanText('😀'.repeat(400))].length, 300)
  assert.deepEqual(tokenize('How to use policies in Go'), ['policy', 'go'])
})

const page = (body, init) => async () => new Response(body, { headers: { 'content-type': 'text/html' }, ...init })
const describe = (fetchImpl) => describePage('https://example.com/a', { fetchImpl, checkHost: async () => {} })

test('reports only real 404s as dead', async () => {
  const ok = await describe(page('<meta name=description content="A useful longer description">'))
  assert.deepEqual([ok.linkStatus, ok.description], ['ok', 'A useful longer description'])
  assert.equal((await describe(page('', { status: 404 }))).linkStatus, 'dead')
  assert.equal((await describe(page('', { status: 403 }))).linkStatus, 'unknown')
  assert.equal((await describe(async () => { throw new Error('offline') })).linkStatus, 'unknown')
})

test('does not describe sign-in pages or follow redirects into a private network', async () => {
  const signIn = await describe(async (url) =>
    url.pathname === '/a'
      ? new Response(null, { status: 302, headers: { location: '/login?next=a' } })
      : new Response('<meta name="description" content="Sign in to continue please">', { headers: { 'content-type': 'text/html' } }),
  )
  assert.deepEqual([signIn.linkStatus, signIn.description], ['unknown', undefined])

  const visited = []
  await describePage('http://93.184.215.14/', {
    fetchImpl: async (url) => {
      visited.push(url.hostname)
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } })
    },
  })
  assert.deepEqual(visited, ['93.184.215.14'])
})

test('enrichment skips hidden, intranet, secret-bearing and already checked links', () => {
  const library = { annotations: { [bookmarks[0].id]: { checkedAt: 'x' } } }
  const candidates = enrichmentCandidates(bookmarks, library, (item) => isHidden(item, CONFIG))
  assert.equal(candidates.length, 4)
  const retried = enrichmentCandidates(bookmarks, library, (item) => isHidden(item, CONFIG), {
    retry: true, hasPage: (id) => id === bookmarks[1].id,
  })
  assert.deepEqual(retried.map((item) => item.id).includes(bookmarks[1].id), false)
  assert.equal(retried.length, 4)
})
