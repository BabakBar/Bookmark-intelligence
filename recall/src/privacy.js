import { isIP } from 'node:net'

// Over-matching only costs a parameter value; under-matching leaks a credential.
const SECRET_PARAMETER =
  /(token|secret|signature|password|passwd|pwd|credential|jwt|key|session)s?$|(^|[_.-])(sig|sid|auth|authorization|code)$/i

const PRIVATE_SUFFIXES = ['.local', '.localhost', '.internal', '.intranet', '.corp', '.lan', '.home', '.home.arpa', '.fritz.box']

function isPrivateIpv4(address) {
  const [a, b] = address.split('.').map(Number)
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  )
}

export function isPrivateAddress(address) {
  if (isIP(address) === 4) return isPrivateIpv4(address)
  // Only 2000::/3 is globally routable; 2002::/16 and 64:ff9b::/96 embed IPv4.
  return !/^[23]/.test(address) || /^2002:/i.test(address)
}

/** Names that only resolve on your machine, home network, or company network. */
export function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (isIP(host)) return isPrivateAddress(host)
  return !host.includes('.') || PRIVATE_SUFFIXES.some((suffix) => `.${host}`.endsWith(suffix))
}

export function redactUrl(rawUrl) {
  const url = new URL(rawUrl)
  let redacted = false
  for (const key of new Set(url.searchParams.keys())) {
    if (!SECRET_PARAMETER.test(key)) continue
    url.searchParams.set(key, 'REDACTED')
    redacted = true
  }
  if (/(^|[#&?])[\w.-]*(token|key|secret|password|code)=/i.test(url.hash)) {
    url.hash = ''
    redacted = true
  }
  return redacted ? { url: url.toString(), redacted } : { url: rawUrl, redacted }
}

function isHiddenFolder(folder, hiddenFolders) {
  const path = folder.toLowerCase()
  const segments = path.split(' > ')
  return hiddenFolders.some((hidden) => {
    const rule = hidden.toLowerCase()
    return segments.includes(rule) || path === rule || path.startsWith(`${rule} > `)
  })
}

export function isHidden(bookmark, config) {
  if (isPrivateHost(bookmark.domain)) return true
  if (bookmark.folders.some((folder) => isHiddenFolder(folder, config.hiddenFolders))) return true
  return config.hiddenDomains.some(
    (domain) => bookmark.domain === domain || bookmark.domain.endsWith(`.${domain}`),
  )
}

/**
 * What an agent, and so its model provider, may see. Filtering happens before
 * indexing: a hidden record or note cannot be inferred from a search match.
 */
export function agentView(bookmarks, config) {
  return bookmarks
    .filter((bookmark) => !isHidden(bookmark, config))
    .map((bookmark) => {
      const { url, redacted } = redactUrl(bookmark.url)
      const shared = { ...bookmark, url, urlRedacted: redacted }
      if (redacted) shared.canonicalUrl = redactUrl(bookmark.canonicalUrl).url
      if (!config.shareNotes) Object.assign(shared, { note: '', keepReason: '' })
      return shared
    })
}
