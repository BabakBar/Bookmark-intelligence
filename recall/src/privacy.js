import { isIP } from 'node:net'

// Over-matching only costs a parameter value; under-matching leaks a credential.
const SECRET_SUFFIX =
  /(token|secret|signature|password|passwd|pwd|credential|jwt|key|session|sessid|sessionid|otp|hmac|samlresponse|samlrequest)s?$|(^|[_.-]|auth|access|login|security|verification)code$/i
const SECRET_WORDS = new Set(
  `token secret signature password passwd pwd pass passcode credential jwt key session sid sig auth
  authorization otp hmac ticket invite invitation nonce saml assertion bearer magic`.split(/\s+/),
)
// Credentials that are recognizable by their format, wherever they appear.
const SECRET_VALUE =
  /eyJ[\w-]{8,}\.[\w-]{8,}|\b(?:gh[oprsu]_|github_pat_|glpat-|xox[abprs]-|AKIA|AIza)[\w-]{12,}|\bsk-(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{20,}/

function isSecretName(name) {
  const plain = name.replace(/\d+$/, '')
  if (SECRET_SUFFIX.test(plain)) return true
  return plain
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((word) => SECRET_WORDS.has(word))
}

function decoded(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** True for a credential, or for text such as a nested URL that carries one. */
function holdsSecret(value) {
  const text = decoded(value)
  if (SECRET_VALUE.test(text)) return true
  return [...text.matchAll(/(?<![\w.[\]-])([\w.[\]-]+)=/g)].some(([, name]) => isSecretName(name))
}

/** File-sharing and whiteboard links put the decryption key in the fragment. */
function isFragmentKey(fragment) {
  if (/^(room|json)=[^,]+,./.test(fragment)) return true
  const last = fragment.split(/[=,/#!]/).pop()
  return /^[\w~+-]{20,}$/.test(last) &&
    (/^[\da-f]{32,}$/i.test(last) || [/[a-z]/, /[A-Z]/, /\d/].every((kind) => kind.test(last)))
}

const PRIVATE_SUFFIXES = [
  '.local', '.localhost', '.localdomain', '.internal', '.intranet', '.corp', '.lan', '.home', '.home.arpa',
  '.private', '.test', '.onion', '.fritz.box', '.ts.net',
]
// Company names such as wiki.corp.example.com are public DNS syntax for private hosts.
const PRIVATE_LABEL = /(^|\.)(corp|internal|intranet)\.[^.]+\./

function isPrivateIpv4(address) {
  const [a, b, c] = address.split('.').map(Number)
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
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
  return !host.includes('.') || PRIVATE_LABEL.test(host) || PRIVATE_SUFFIXES.some((suffix) => `.${host}`.endsWith(suffix))
}

export function redactUrl(rawUrl) {
  const url = new URL(rawUrl)
  let redacted = false
  for (const [key, value] of [...url.searchParams]) {
    if (!isSecretName(key) && !holdsSecret(value)) continue
    url.searchParams.set(key, 'REDACTED')
    redacted = true
  }
  const pathname = url.pathname
    .replace(/;([\w.-]+)=[^;/]*/g, (match, name) => (isSecretName(name) ? `;${name}=REDACTED` : match))
    .split('/')
    .map((segment) => (SECRET_VALUE.test(segment) ? 'REDACTED' : segment))
    .join('/')
  if (pathname !== url.pathname) {
    url.pathname = pathname
    redacted = true
  }
  const fragment = url.hash.slice(1)
  if (holdsSecret(fragment) || isFragmentKey(fragment)) {
    url.hash = ''
    redacted = true
  }
  return redacted ? { url: url.toString(), redacted } : { url: rawUrl, redacted }
}

/** Browsers use the address as the title when a page has none. */
function redactText(text) {
  return text.replace(/[^\s<>"]+/g, (word) => {
    if (SECRET_VALUE.test(word)) return 'REDACTED'
    const hasScheme = /^https?:\/\//i.test(word)
    // Browsers often drop the scheme when they show an address.
    const address = hasScheme ? word : `https://${word}`
    if (!hasScheme && !/^[\w-]+(\.[\w-]+)+(:\d+)?[/?#;]/.test(word)) return word
    if (!URL.canParse(address) || !redactUrl(address).redacted) return word
    return redactUrl(address).url.slice(hasScheme ? 0 : 'https://'.length)
  })
}

const normalizeFolder = (value) => value.normalize('NFC').trim().toLowerCase()

/** A rule is one folder name or a path; it hides everything below it. */
export function matchesFolderRule(folder, rule) {
  return ` > ${normalizeFolder(folder)} > `.includes(` > ${normalizeFolder(rule)} > `)
}

/** Accepts what people paste: a host, "*.host" or a full URL. */
export function normalizeDomainRule(rule) {
  const value = rule.trim().toLowerCase()
  const host = value.includes('://') && URL.canParse(value) ? new URL(value).hostname : value.split(/[/:?#]/)[0]
  return host.replace(/^\*?\./, '').replace(/^www\./, '')
}

export function matchesDomainRule(hostname, rule) {
  const domain = normalizeDomainRule(rule)
  return Boolean(domain) && `.${hostname.toLowerCase()}`.endsWith(`.${domain}`)
}

export function isHiddenHost(hostname, config) {
  return isPrivateHost(hostname) || config.hiddenDomains.some((rule) => matchesDomainRule(hostname, rule))
}

export function isHidden(bookmark, config) {
  if (isHiddenHost(bookmark.domain, config)) return true
  return bookmark.folders.some((folder) => config.hiddenFolders.some((rule) => matchesFolderRule(folder, rule)))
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
      const shared = {
        ...bookmark, url, urlRedacted: redacted,
        title: redactText(bookmark.title), description: redactText(bookmark.description),
      }
      if (redacted) shared.canonicalUrl = redactUrl(bookmark.canonicalUrl).url
      if (!config.shareNotes) {
        Object.assign(shared, { note: '', keepReason: '' })
        // Pinboard and Raindrop export the person's own note as the description.
        if (bookmark.descriptionSource === 'export') Object.assign(shared, { description: '', descriptionSource: null })
      }
      return shared
    })
}
