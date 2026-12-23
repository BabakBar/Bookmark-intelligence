import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import { cleanText } from './text.js'

const PASSAGE_CHARACTERS = 900
const MAX_PAGE_CHARACTERS = 200_000
const MIN_PAGE_CHARACTERS = 200
// Real pages nest a few dozen deep. The parsers slow down quadratically, so a
// hostile page could otherwise block a whole run.
const MAX_DEPTH = 1000
const UNNESTED = new Set(
  'area base br col embed hr img input link meta param source track wbr p li dt dd tr td th option'.split(' '),
)
const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td,th,dt,dd,figcaption'

function isTooDeep(html) {
  let depth = 0
  for (const [, closing, name] of html.matchAll(/<(\/?)([a-z][a-z\d-]*)/gi)) {
    if (UNNESTED.has(name.toLowerCase())) continue
    depth = Math.max(0, depth + (closing ? -1 : 1))
    if (depth > MAX_DEPTH) return true
  }
  return false
}

/** Split an article into passages of about one paragraph, each under its heading. */
export function readPassages(html) {
  if (isTooDeep(html)) return []
  const { document } = parseHTML(html)
  const article = new Readability(document).parse()
  if (!article?.content) return []
  const { document: content } = parseHTML(`<html><body>${article.content}</body></html>`)

  const passages = []
  let heading = ''
  let buffer = ''
  let total = 0
  const flush = () => {
    if (buffer) passages.push({ heading, text: buffer })
    buffer = ''
  }
  for (const element of content.querySelectorAll(BLOCKS)) {
    if (total >= MAX_PAGE_CHARACTERS) break
    // An outer list item or cell repeats the text of the blocks inside it.
    if (element.querySelector(BLOCKS)) continue
    const text = cleanText(element.textContent, PASSAGE_CHARACTERS * 2)
    if (!text) continue
    if (/^H\d$/.test(element.tagName)) {
      flush()
      heading = cleanText(text, 150)
      continue
    }
    if (buffer && buffer.length + text.length > PASSAGE_CHARACTERS) flush()
    buffer += (buffer && '\n') + text
    total += text.length
  }
  flush()
  return total >= MIN_PAGE_CHARACTERS ? passages : []
}
