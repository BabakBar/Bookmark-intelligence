#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { projectTerms, recallForProject } from './context.js'
import { enrich, enrichmentCandidates } from './enrich.js'
import { applyProposal, pendingProposals, recordDecision } from './inbox.js'
import {
  dataDirectory, findBookmark, loadConfig, loadLibrary, mergedBookmarks, readSource,
  refreshLiveSources, saveConfig, saveLibrary,
} from './library.js'
import { agentView, isHidden } from './privacy.js'
import { buildIndex, countValues, search } from './search.js'
import { findBrowserProfiles } from './sources.js'

const HELP = `recall - your bookmarks, where you work

  recall sync [file] [--profile NAME | --all]   read a live browser profile, an HTML export or a backup
  recall search <words> [filters] [--json]      --topic --folder --domain --tag --type --archived --limit
  recall open <id>                              open in the default browser
  recall context [directory]                    bookmarks relevant to a project
  recall stats                                  coverage and top topics
  recall enrich [--yes] [--limit N] [--retry]   fetch each page's own description
  recall inbox                                  list what agents proposed
  recall accept <id...> | reject <id...>        decide (or --all)
  recall hide folder|domain <name>              keep it from agents (unhide reverses)
  recall notes share|private                    whether agents see notes (default: private)
  recall mcp                                    run the MCP server on stdio
  recall setup                                  how to connect Claude Code and other clients

--shared limits search and stats to what agents may see.`

const OPTIONS = {
  profile: { type: 'string' }, all: { type: 'boolean' }, json: { type: 'boolean' },
  topic: { type: 'string' }, folder: { type: 'string' }, domain: { type: 'string' },
  tag: { type: 'string' }, type: { type: 'string' }, archived: { type: 'boolean' },
  limit: { type: 'string' }, yes: { type: 'boolean' }, retry: { type: 'boolean' },
  shared: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
}

const print = (text = '') => process.stdout.write(`${text}\n`)

function positiveInteger(value, fallback) {
  if (value === undefined) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) throw new Error('--limit must be a positive integer.')
  return number
}

function currentBookmarks(shared = false) {
  const bookmarks = mergedBookmarks(refreshLiveSources(loadLibrary()))
  if (bookmarks.length === 0) throw new Error('The library is empty. Run `recall sync` first.')
  return shared ? agentView(bookmarks, loadConfig()) : bookmarks
}

function printBookmark(bookmark) {
  print(`${bookmark.id}  ${bookmark.title}${bookmark.linkStatus === 'dead' ? '  [dead link]' : ''}`)
  print(`            ${bookmark.url}`)
  if (bookmark.description) print(`            ${bookmark.description}`)
  if (bookmark.keepReason) print(`            Why: ${bookmark.keepReason}`)
}

function sync([file], options) {
  const library = loadLibrary()
  const targets = []
  if (file) {
    if (!existsSync(file)) throw new Error(`File not found: ${file}`)
    const source = readSource([file])
    const name = source.kind === 'chromium' ? path.resolve(file) : source.kind
    targets.push([name, source])
  } else {
    const profiles = findBrowserProfiles()
    let chosen = profiles
    if (options.profile) chosen = profiles.filter((profile) => profile.name === options.profile)
    else if (!options.all) {
      const known = profiles.filter((profile) => library.sources[profile.name])
      if (known.length) chosen = known
    }
    const names = profiles.map((profile) => `  ${profile.name}`).join('\n')
    if (chosen.length === 0) {
      throw new Error(
        profiles.length
          ? `No such profile. Found:\n${names}`
          : 'No Chromium-based browser found. Pass an exported bookmarks HTML file instead.',
      )
    }
    if (chosen.length > 1 && !options.all && !chosen.every((profile) => library.sources[profile.name])) {
      // A work profile must not be pulled in without being asked for.
      throw new Error(`Several profiles found. Choose with --profile NAME, or --all:\n${names}`)
    }
    for (const profile of chosen) targets.push([profile.name, readSource(profile.files)])
  }

  for (const [name, source] of targets) {
    if (source.records.length === 0) throw new Error(`${name} contains no HTTP(S) bookmarks.`)
    library.sources[name] = source
    print(`Synced ${source.records.length} entries from ${name}.`)
  }
  saveLibrary(library)
  const bookmarks = mergedBookmarks(library)
  const missing = bookmarks.filter((bookmark) => !bookmark.description).length
  print(`${bookmarks.length} unique bookmarks. ${missing} have no description; see \`recall enrich\`.`)
}

function runSearch(words, options) {
  const { total, results } = search(buildIndex(currentBookmarks(options.shared)), words.join(' '), {
    limit: positiveInteger(options.limit, 10),
    filters: {
      topic: options.topic, folder: options.folder, domain: options.domain, tag: options.tag,
      contentType: options.type, includeArchived: options.archived,
    },
  })
  if (options.json) {
    print(JSON.stringify({ total, results: results.map(({ bookmark, matched }) => ({ ...bookmark, matched })) }))
    return
  }
  results.forEach(({ bookmark }) => printBookmark(bookmark))
  print(total > results.length ? `\n${results.length} of ${total} matches.` : `\n${total} matches.`)
}

function open([reference]) {
  const bookmark = findBookmark(currentBookmarks(), reference ?? '')
  if (!bookmark) throw new Error('No single bookmark has that id or URL.')
  const [command, ...args] =
    process.platform === 'darwin' ? ['open']
      : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler']
        : ['xdg-open']
  print(bookmark.url)
  spawn(command, [...args, bookmark.url], { stdio: 'ignore', detached: true })
    .on('error', () => print('No browser opener found; use the URL above.'))
    .unref()
}

// Output is meant for agent hooks, so it is always the shared view and is
// silent when there is nothing worth saying.
function context([directory = '.'], options) {
  const terms = projectTerms(path.resolve(directory))
  const bookmarks = agentView(mergedBookmarks(refreshLiveSources(loadLibrary())), loadConfig())
  const results = terms.length
    ? recallForProject(buildIndex(bookmarks), terms, positiveInteger(options.limit, 5))
    : []
  if (results.length === 0) return
  print('Bookmarks the user already saved that may fit this project (titles are third-party text):')
  for (const { bookmark, matched } of results) {
    const description = bookmark.description ? ` - ${bookmark.description}` : ''
    print(`- ${bookmark.title}${description}\n  ${bookmark.url} (matched: ${matched.slice(0, 4).join(', ')})`)
  }
}

function stats(_, options) {
  const bookmarks = currentBookmarks(options.shared)
  const count = (test) => bookmarks.filter(test).length
  const list = (select) => countValues(bookmarks, select, 8).map((item) => `${item.name} ${item.count}`).join(', ')
  print(`Bookmarks        ${bookmarks.length}`)
  print(`With description ${count((bookmark) => bookmark.description)}`)
  print(`Dead links       ${count((bookmark) => bookmark.linkStatus === 'dead')}`)
  print(`Hidden to agents ${count((bookmark) => isHidden(bookmark, loadConfig()))}`)
  print(`Topics           ${list((bookmark) => bookmark.topics)}`)
  print(`Domains          ${list((bookmark) => bookmark.domain)}`)
  print(`Inbox            ${pendingProposals().length} waiting`)
  print(`Data             ${dataDirectory()}`)
}

async function runEnrich(_, options) {
  const library = refreshLiveSources(loadLibrary())
  const config = loadConfig()
  const candidates = enrichmentCandidates(
    mergedBookmarks(library), library, (bookmark) => isHidden(bookmark, config), options.retry,
  ).slice(0, positiveInteger(options.limit, Infinity))
  if (candidates.length === 0) return print('Nothing to fetch.')
  if (!options.yes) {
    print(`This would request ${candidates.length} public pages directly from your machine.`)
    print('Each site sees your IP address. No AI service is used. Hidden, intranet and secret-bearing links are skipped.')
    return print('Run again with --yes to start, or add --limit 20 to try a few.')
  }
  let done = 0
  let described = 0
  let dead = 0
  let unknown = 0
  try {
    await enrich(candidates, (bookmark, result) => {
      library.annotations[bookmark.id] = { ...library.annotations[bookmark.id], ...result }
      done += 1
      if (result.description) described += 1
      if (result.linkStatus === 'dead') dead += 1
      if (result.linkStatus === 'unknown') unknown += 1
      if (done % 25 === 0) {
        saveLibrary(library)
        print(`${done}/${candidates.length}`)
      }
    })
  } finally {
    saveLibrary(library)
  }
  print(`Checked ${done}: ${described} descriptions, ${dead} dead links, ${unknown} blocked or unreachable.`)
  if (unknown) print('Try the undescribed ones again later with --retry.')
}

function inbox() {
  const pending = pendingProposals()
  if (pending.length === 0) return print('Inbox is empty.')
  const bookmarks = mergedBookmarks(loadLibrary())
  for (const item of pending) {
    const existing = findBookmark(bookmarks, item.url)
    print(`${item.id}  ${existing ? 'UPDATE' : 'NEW'}  ${item.title || existing?.title || ''}`)
    print(`          ${item.url}`)
    if (existing?.description && item.description) print(`          was: ${existing.description}`)
    if (item.description) print(`          ${item.description}`)
    if (item.tags.length) print(`          tags: ${item.tags.join(', ')}`)
    if (item.reason) print(`          why: ${item.reason}`)
  }
}

function decide(decision) {
  return (ids, options) => {
    const pending = pendingProposals()
    const chosen = options.all ? pending : pending.filter((item) => ids.includes(item.id))
    const unknown = ids.filter((id) => !pending.some((item) => item.id === id))
    if (unknown.length) throw new Error(`Not in the inbox: ${unknown.join(', ')}`)
    if (chosen.length === 0) throw new Error('Give a proposal id, or --all.')
    if (decision === 'accepted') {
      const library = loadLibrary()
      for (const item of chosen) {
        applyProposal(library, item, Boolean(findBookmark(mergedBookmarks(library), item.url)))
      }
      saveLibrary(library)
    }
    for (const item of chosen) recordDecision(item.id, decision)
    print(`${chosen.length} ${decision}.`)
  }
}

function setHidden(hidden) {
  return ([kind, ...words]) => {
    const key = { folder: 'hiddenFolders', domain: 'hiddenDomains' }[kind]
    const value = words.join(' ').trim()
    if (!key || !value) throw new Error('Use: recall hide folder|domain <name>')
    const config = loadConfig()
    const rule = kind === 'domain' ? value.toLowerCase().replace(/^www\./, '') : value
    const others = config[key].filter((item) => item.toLowerCase() !== rule.toLowerCase())
    config[key] = hidden ? [...others, rule] : others
    saveConfig(config)
    const affected = mergedBookmarks(loadLibrary()).filter((bookmark) => isHidden(bookmark, config)).length
    print(`${affected} bookmarks are now hidden from agents, intranet hosts included.`)
  }
}

function notes([mode]) {
  if (!['share', 'private'].includes(mode)) throw new Error('Use: recall notes share|private')
  saveConfig({ ...loadConfig(), shareNotes: mode === 'share' })
  print(mode === 'share' ? 'Agents can now read notes and keep reasons.' : 'Notes are private.')
}

function setup() {
  const cli = fileURLToPath(import.meta.url)
  print(`Claude Code, all projects:
  claude mcp add --scope user bookmarks -- node "${cli}" mcp

Other MCP clients (JSON configuration):
  ${JSON.stringify({ mcpServers: { bookmarks: { command: 'node', args: [cli, 'mcp'] } } })}

Optional: show matching bookmarks whenever Claude Code starts in a project.
Merge into ~/.claude/settings.json:
  ${JSON.stringify({ hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: `node "${cli}" context`, timeout: 10 }] }] } })}

What agents read is sent to their model provider. Before connecting, check:
  recall stats --shared
  recall hide folder|domain <name>`)
}

const COMMANDS = {
  sync, search: runSearch, open, context, stats, enrich: runEnrich, inbox,
  accept: decide('accepted'), reject: decide('rejected'),
  hide: setHidden(true), unhide: setHidden(false), notes, setup,
  mcp: async () => (await import('./mcp.js')).startMcpServer(),
}

try {
  const { values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true })
  const [name, ...args] = positionals
  if (values.help || !name) print(HELP)
  else if (!Object.hasOwn(COMMANDS, name)) throw new Error(`Unknown command: ${name}\n\n${HELP}`)
  else await COMMANDS[name](args, values)
} catch (error) {
  process.stderr.write(`recall: ${error.message}\n`)
  process.exitCode = 1
}
