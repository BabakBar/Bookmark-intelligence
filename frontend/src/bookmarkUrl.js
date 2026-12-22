const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref',
  'spm',
])

export function isSupportedBookmarkUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)
    const supportedProtocol = url.protocol === 'http:' || url.protocol === 'https:'
    return supportedProtocol && !url.username && !url.password
  } catch {
    return false
  }
}

// Single-page consoles keep the actual destination in the fragment, so dropping
// it would merge every bookmarked blade or resource list into one record.
const FRAGMENT_ROUTED_HOSTS = [
  'portal.azure.com',
  'console.aws.amazon.com',
  'entra.microsoft.com',
  'intune.microsoft.com',
]

function isRouteFragment(url) {
  const fragment = url.hash.slice(1)
  if (!fragment || fragment.startsWith(':~:')) return false
  if (/^[/!]/.test(fragment)) return true
  return FRAGMENT_ROUTED_HOSTS.some(
    (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
  )
}

export function canonicalizeUrl(rawUrl) {
  if (!isSupportedBookmarkUrl(rawUrl)) return null

  const url = new URL(rawUrl)
  if (!isRouteFragment(url)) url.hash = ''
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '')

  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('utm_') || TRACKING_PARAMS.has(key)) {
      url.searchParams.delete(key)
    }
  }

  url.searchParams.sort()

  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.slice(0, -1)
  }

  return url.toString()
}
