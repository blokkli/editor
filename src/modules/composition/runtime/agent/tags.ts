// The placed paragraphs' tags in a stored source, and their values written
// back into them: the agent reads a source with the values its paragraphs have
// now. Pure: no imports from the app.

/** A placed paragraph's tag (`<ParagraphImage key="hero" />`). */
export type ParagraphTag = {
  tag: string
  key: string
  /** Where an attribute goes: after the last one. */
  attributesEnd: number
  /** The start of `/>` for a self-closing tag. */
  selfClosingAt: number | null
  /** What's between the start and the end tag, for one that isn't. */
  content: { start: number; end: number } | null
}

/** What a tag gets: its fields as attributes, and its text between the tags. */
export type ParagraphTagValues = {
  attributes: [name: string, value: string][]
  text?: string
}

const TAG_START = /<(Paragraph[A-Z]\w*)(?=[\s/>])/y
const RAW_BLOCK = /<(script|style)(?=[\s>])/iy

function skipWhitespace(source: string, i: number): number {
  while (i < source.length && /\s/.test(source[i]!)) i++
  return i
}

/**
 * Reads a start tag's attributes from `i` (after its name) to its end: the
 * value of `key`, the end of the last attribute, and where it closes.
 */
function readStartTag(source: string, i: number) {
  let key: string | null = null
  let attributesEnd = i
  for (;;) {
    i = skipWhitespace(source, i)
    if (i >= source.length) return null
    if (source.startsWith('/>', i)) {
      return { key, attributesEnd, selfClosingAt: i, end: i + 2 }
    }
    if (source[i] === '>') {
      return { key, attributesEnd, selfClosingAt: null, end: i + 1 }
    }
    const name = /[^\s=/>]+/y
    name.lastIndex = i
    const nameMatch = name.exec(source)
    if (!nameMatch) return null
    i = name.lastIndex
    let value: string | null = null
    const afterName = skipWhitespace(source, i)
    if (source[afterName] === '=') {
      i = skipWhitespace(source, afterName + 1)
      const quote = source[i]
      if (quote === '"' || quote === "'") {
        const close = source.indexOf(quote, i + 1)
        if (close === -1) return null
        value = source.slice(i + 1, close)
        i = close + 1
      } else {
        const unquoted = /[^\s>]+/y
        unquoted.lastIndex = i
        value = unquoted.exec(source)?.[0] ?? ''
        i = unquoted.lastIndex || i
      }
    }
    if (nameMatch[0] === 'key' && value !== null) key = value
    attributesEnd = i
  }
}

/**
 * The placed paragraphs' tags of a source, in their order. Comments and the
 * `<script>` and `<style>` blocks are skipped. The source passed the compiler:
 * a tag of a placed paragraph holds text only, so its end tag is the next one
 * with its name.
 */
export function findParagraphTags(source: string): ParagraphTag[] {
  const tags: ParagraphTag[] = []
  let i = 0
  while (i < source.length) {
    const next = source.indexOf('<', i)
    if (next === -1) break
    i = next
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4)
      i = end === -1 ? source.length : end + 3
      continue
    }
    RAW_BLOCK.lastIndex = i
    const raw = RAW_BLOCK.exec(source)
    if (raw) {
      const end = source.toLowerCase().indexOf(`</${raw[1]!.toLowerCase()}`, i)
      i = end === -1 ? source.length : end + 2
      continue
    }
    TAG_START.lastIndex = i
    const start = TAG_START.exec(source)
    if (!start) {
      i++
      continue
    }
    const tag = start[1]!
    const read = readStartTag(source, TAG_START.lastIndex)
    if (!read) break
    let content: ParagraphTag['content'] = null
    i = read.end
    if (read.selfClosingAt === null) {
      const close = source.indexOf(`</${tag}`, read.end)
      if (close === -1) break
      content = { start: read.end, end: close }
      i = source.indexOf('>', close) + 1 || source.length
    }
    if (read.key !== null) {
      tags.push({
        tag,
        key: read.key,
        attributesEnd: read.attributesEnd,
        selfClosingAt: read.selfClosingAt,
        content,
      })
    }
  }
  return tags
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

/** Text as the template parser reads it back: `{{` would be a binding. */
function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\{\{/g, '{&#123;')
}

/**
 * The source with each tag's values: its attributes after its last one, its
 * text between the tags (a self-closing tag gets an end tag).
 */
export function writeParagraphValues(
  source: string,
  values: Record<string, ParagraphTagValues>,
): string {
  let result = source
  // From the end, so that the offsets before stay as they are.
  for (const tag of findParagraphTags(source).reverse()) {
    const own = values[tag.key]
    if (!own) continue
    if (own.text) {
      const text = escapeText(own.text)
      if (tag.content) {
        result =
          result.slice(0, tag.content.start) +
          text +
          result.slice(tag.content.end)
      } else if (tag.selfClosingAt !== null) {
        result =
          result.slice(0, tag.selfClosingAt) +
          `>${text}</${tag.tag}>` +
          result.slice(tag.selfClosingAt + 2)
      }
    }
    const attributes = own.attributes
      .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
      .join('')
    result =
      result.slice(0, tag.attributesEnd) +
      attributes +
      result.slice(tag.attributesEnd)
  }
  return result
}
