import { lookup } from 'node:dns/promises'
import { fetchPublic } from './fetch.js'
import { isPrivateAddress, isPrivateHost, redactUrl } from './privacy.js'
import { readPassages } from './readable.js'
import { cleanText, decodeEntities, parseAttributes } from './text.js'

const TIMEOUT_MS = 12_000
const MAX_BYTES = 3 * 1024 * 1024
const MAX_REDIRECTS = 5
const SIGN_IN_PATH = /(^|[/.-])(log-?in|sign-?in|sso|oauth2?|authorize|auth)([/.?-]|$)/i
const META_NAMES = ['description', 'og:description', 'twitter:description']

export function extractDescription(html) {
  const found = {}
  for (const [tag] of html.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi)) {
    const attributes = parseAttributes(tag)
    const name = (attributes.name ?? attributes.property ?? '').toLowerCase()
    if (META_NAMES.includes(name) && attributes.content) {
      // Some sites encode twice ("&amp;#39;"), so decode once more.
      found[name] ??= cleanText(decodeEntities(attributes.content))
    }
  }
  return META_NAMES.map((name) => found[name]).find((text) => text?.length >= 15) ?? ''
}

async function assertPublic(url) {
  if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname)) {
    throw new Error('private or unsupported address')
  }
  const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true })
  if (addresses.some(({ address }) => isPrivateAddress(address))) throw new Error('private address')
}

async function readLimited(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk)
    size += chunk.length
    if (size >= MAX_BYTES) break
  }
  const bytes = Buffer.concat(chunks)
  const declared =
    /charset=["']?([\w-]+)/i.exec(response.headers.get('content-type') ?? '') ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))
  try {
    return new TextDecoder(declared?.[1] ?? 'utf-8').decode(bytes)
  } catch {
    return bytes.toString('utf8')
  }
}

function parsePassages(html) {
  try {
    return readPassages(html)
  } catch {
    return [] // One malformed page must not stop the rest.
  }
}

/**
 * Returns the page's own summary and its readable text. A block, timeout, or sign-in page is never
 * reported as a dead link: only 404 and 410 are.
 */
export async function describePage(rawUrl, { fetchImpl = fetchPublic, checkHost = assertPublic, isBlocked = () => false } = {}) {
  const checkedAt = new Date().toISOString()
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    let url = new URL(rawUrl)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      // A redirect must not reach what the person hid.
      if (isBlocked(url)) return { checkedAt, linkStatus: 'unknown' }
      await checkHost(url)
      const response = await fetchImpl(url, {
        redirect: 'manual',
        signal,
        headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; link-preview)' },
      })
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel()
        url = new URL(location, url)
        continue
      }
      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel()
        return { checkedAt, linkStatus: 'dead' }
      }
      const isHtml = /html/i.test(response.headers.get('content-type') ?? '')
      if (!response.ok || !isHtml || (hop > 0 && SIGN_IN_PATH.test(url.pathname))) {
        await response.body?.cancel()
        return { checkedAt, linkStatus: response.ok && !(hop > 0 && isHtml) ? 'ok' : 'unknown' }
      }
      const html = await readLimited(response)
      const passages = parsePassages(html)
      const description = extractDescription(html)
      const excerpt = passages[0] ? cleanText(passages[0].text, 200) : ''
      return {
        checkedAt,
        linkStatus: 'ok',
        passages,
        ...(description && { description, descriptionSource: 'page' }),
        ...(!description && excerpt && { description: excerpt, descriptionSource: 'excerpt' }),
      }
    }
    return { checkedAt, linkStatus: 'unknown' }
  } catch {
    return { checkedAt, linkStatus: 'unknown' }
  }
}

/** Never fetch hidden or intranet records, or links that carry a secret. */
export function enrichmentCandidates(bookmarks, library, isHidden, { retry = false, hasPage = () => false } = {}) {
  return bookmarks.filter(
    (bookmark) =>
      bookmark.status === 'active' &&
      (retry ? !hasPage(bookmark.id) : !library.annotations[bookmark.id]?.checkedAt) &&
      !isHidden(bookmark) &&
      // The fragment is never sent to the site.
      !redactUrl(bookmark.url.split('#')[0]).redacted,
  )
}

/** Keep the person's accepted wording; everything else may be refreshed. */
export function annotate(previous = {}, { passages, ...result }) {
  const next = { ...previous, ...result }
  if (previous.descriptionSource === 'accepted-proposal') {
    next.description = previous.description
    next.descriptionSource = previous.descriptionSource
  }
  return next
}

/** One request at a time per site, so a pile of links to one host is not rate-limited. */
export async function enrich(candidates, onResult, { concurrency = 12, describe = describePage } = {}) {
  const byHost = new Map()
  for (const bookmark of candidates) {
    byHost.set(bookmark.domain, [...(byHost.get(bookmark.domain) ?? []), bookmark])
  }
  // Longest first, so one large site does not start last and run alone.
  const queue = [...byHost.values()].sort((left, right) => right.length - left.length)
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      for (let group = queue.shift(); group; group = queue.shift()) {
        for (const bookmark of group) onResult(bookmark, await describe(bookmark.url))
      }
    }),
  )
}
