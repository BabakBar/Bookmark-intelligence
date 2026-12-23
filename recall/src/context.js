import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { search } from './search.js'
import { tokenize } from './text.js'

const MARKER_FILES = [
  [/^(Dockerfile|Containerfile)/, 'docker containers'],
  [/^(docker-)?compose.*\.ya?ml$/, 'docker compose'],
  [/^Chart\.yaml$/, 'helm kubernetes'],
  [/^kustomization\.ya?ml$/, 'kustomize kubernetes'],
  [/\.(tf|tofu)$/, 'terraform'],
  [/^Pulumi\.ya?ml$/, 'pulumi'],
  [/\.bicep$/, 'bicep azure'],
  [/^go\.mod$/, 'golang'],
  [/^Cargo\.toml$/, 'rust'],
  [/^pyproject\.toml$|^requirements.*\.txt$/, 'python'],
  [/^ansible\.cfg$/, 'ansible'],
  [/^\.gitlab-ci\.yml$/, 'gitlab ci'],
]
const SCANNED_DIRECTORIES = ['', 'infra', 'infrastructure', 'terraform', 'deploy', 'k8s', 'frontend', 'backend']
// Present in most projects, so they say nothing about this one.
const COMMON = new Set(
  'types type eslint prettier core cli app server client test testing plugin utils common config dev all standard sdk api js node http web main src package'.split(' '),
)

// The project may be anyone's checkout: a directory, pipe or huge file is no manifest.
function read(file) {
  const found = statSync(file, { throwIfNoEntry: false })
  return found?.isFile() && found.size <= 1_000_000 ? readFileSync(file, 'utf8').slice(0, 200_000) : ''
}

function dependencyNames(directory) {
  const names = []
  try {
    const manifest = JSON.parse(read(path.join(directory, 'package.json')) || '{}')
    names.push(...Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }))
  } catch {
    // An unparsable manifest only means fewer signals.
  }
  const python = read(path.join(directory, 'pyproject.toml'))
  for (const [, name] of python.matchAll(/^[ \t]*["']([a-z][\w.-]+)(?:\[[^\]]*\])?\s*(?:[<>=~!;].*)?["'],?\s*(?:#.*)?$/gim)) names.push(name)
  for (const [, name] of read(path.join(directory, 'requirements.txt')).matchAll(/^([a-z][\w.-]+)/gim)) names.push(name)
  return names
}

/** Terms describing a project, from file names and manifests. Stays local. */
export function projectTerms(root) {
  const terms = new Set()
  const add = (text) => {
    for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      if (word.length > 1 && !COMMON.has(word) && !/^\d+$/.test(word)) terms.add(word)
    }
  }
  for (const name of SCANNED_DIRECTORIES) {
    const directory = path.join(root, name)
    if (!existsSync(directory)) continue
    let entries
    try {
      entries = readdirSync(directory)
    } catch {
      continue
    }
    for (const entry of entries) {
      for (const [pattern, words] of MARKER_FILES) if (pattern.test(entry)) add(words)
      if (/\.(tf|tofu)$/.test(entry)) {
        const source = read(path.join(directory, entry))
        for (const [, provider] of source.matchAll(/^\s*provider\s+"([\w-]+)"/gm)) add(provider)
        for (const [, service] of source.matchAll(/^\s*resource\s+"[a-z]+_([a-z0-9]+)/gm)) add(service)
      }
    }
    dependencyNames(directory).forEach(add)
  }
  if (existsSync(path.join(root, '.github', 'workflows'))) add('github actions')
  return [...terms]
}

// Nearly every repository has these, so neither is enough alone.
const WEAK_ALONE = new Set(['github', 'action'])

/** Bookmarks relevant to a project. Two shared terms, or one in the title or tags. */
export function recallForProject(index, terms, limit = 5) {
  const { results } = search(index, terms.join(' '), { limit: 50, coverage: 0 })
  const perDomain = new Map()
  return results
    .filter(({ bookmark, matched }) => {
      const label = new Set(tokenize(`${bookmark.title} ${bookmark.tags.join(' ')}`))
      if (matched.length < 2 && !matched.some((term) => label.has(term) && !WEAK_ALONE.has(term))) return false
      const seen = perDomain.get(bookmark.domain) ?? 0
      perDomain.set(bookmark.domain, seen + 1)
      return seen < 2 || bookmark.domain === 'github.com'
    })
    .slice(0, limit)
}
