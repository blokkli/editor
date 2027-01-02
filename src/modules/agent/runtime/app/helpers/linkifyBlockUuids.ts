import { escapeHtml } from '#blokkli/editor/helpers/string'

const UUID_PATTERN =
  /(?<![\w#-])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\w-])/gi

const CODE_REGION_PATTERN = /```[\s\S]*?```|`[^`\n]*`/g

const LONE_UUID_SPAN_PATTERN =
  /^`\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*`$/i

/**
 * Replace bare block UUIDs in markdown text with clickable chips. Known UUIDs
 * become `<a class="bk-agent-block-ref" href="#uuid">label</a>`; UUIDs whose
 * block is no longer on the page become a non-clickable
 * `<span class="bk-agent-block-ref-deleted">[<deletedLabel>]</span>`.
 *
 * UUIDs inside fenced or inline code regions and UUIDs already used as a link
 * target (preceded by `#`) are left alone, so existing `[text](#uuid)` links
 * from older conversations pass through unchanged.
 *
 * One code region isn't left alone: an inline code span that holds the UUID of
 * a block of the page and nothing else. A model writes an identifier as code
 * and means the reference all the same; without the chip, the user would read
 * a UUID. A UUID in code that is no block of the page stays code: it may be
 * the page's own or a media's, not a block that was deleted.
 */
export function linkifyBlockUuids(
  content: string,
  resolve: (uuid: string) => string | null,
  deletedLabel: string,
): string {
  if (!content) return content

  const parts: string[] = []
  let cursor = 0
  CODE_REGION_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = CODE_REGION_PATTERN.exec(content)) !== null) {
    parts.push(
      replaceOutsideCode(
        content.slice(cursor, match.index),
        resolve,
        deletedLabel,
      ),
    )
    parts.push(codeRegion(match[0], resolve))
    cursor = match.index + match[0].length
  }
  parts.push(replaceOutsideCode(content.slice(cursor), resolve, deletedLabel))
  return parts.join('')
}

function chip(uuid: string, label: string): string {
  return `<a class="bk-agent-block-ref" href="#${uuid}">${escapeHtml(label)}</a>`
}

function codeRegion(
  code: string,
  resolve: (uuid: string) => string | null,
): string {
  const uuid = code.match(LONE_UUID_SPAN_PATTERN)?.[1]
  const label = uuid ? resolve(uuid) : null
  return uuid && label !== null ? chip(uuid, label) : code
}

function replaceOutsideCode(
  segment: string,
  resolve: (uuid: string) => string | null,
  deletedLabel: string,
): string {
  return segment.replace(UUID_PATTERN, (uuid) => {
    const label = resolve(uuid)
    if (label === null) {
      return `<span class="bk-agent-block-ref-deleted">[${escapeHtml(deletedLabel)}]</span>`
    }
    return chip(uuid, label)
  })
}
