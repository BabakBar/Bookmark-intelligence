const STOP_WORDS = new Set(
  `a an and are as at be but by can do for from get have how i if in into is it its me my need
  of on or our set should so that the their them then there these this to up use using want was
  we what when where which who why will with you your`.split(/\s+/),
)

// Deliberately small: only spellings that never co-occur in one title.
const SYNONYMS = {
  k8s: 'kubernetes',
  tf: 'terraform',
  postgres: 'postgresql',
  golang: 'go',
  js: 'javascript',
  ts: 'typescript',
  gcp: 'google-cloud',
  auth: 'authentication',
  observability: 'monitoring',
}

function stem(token) {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1)
  return token
}

const NORMALIZED_SYNONYMS = new Map(
  Object.entries(SYNONYMS).map(([from, to]) => [stem(from), to.split('-').map(stem)]),
)

export function tokenize(value) {
  const words = String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
  if (!words) return []
  return words
    .filter((word) => !STOP_WORDS.has(word))
    .map(stem)
    .flatMap((word) => NORMALIZED_SYNONYMS.get(word) ?? [word])
}

/** Collapse whitespace and strip control characters from untrusted page text. */
export function cleanText(value, maxLength = 300) {
  const text = String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
  const characters = [...text]
  if (characters.length <= maxLength) return text
  return `${characters.slice(0, maxLength - 1).join('').trimEnd()}…`
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', middot: '·', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', copy: '©', reg: '®',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é',
}

export function decodeEntities(value) {
  return value.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (match, decimal, hex, name) => {
    if (name) return NAMED_ENTITIES[name] ?? match
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

export function parseAttributes(tag) {
  const attributes = {}
  for (const [, name, double, single, bare] of tag.matchAll(
    /(?<![\w:.-])([a-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi,
  )) {
    attributes[name.toLowerCase()] ??= decodeEntities(double ?? single ?? bare ?? '')
  }
  return attributes
}
