import type { CompositionMessage } from '../shared/format'

/** How much of a long line a message shows. */
const EXCERPT = 120

/** A source's lines, as the compiler counts them. */
export function linesOf(source: string): string[] {
  return source.replace(/\r\n?/g, '\n').split('\n')
}

/** A line as a message shows it: all of it, or the part around the column. */
function excerpt(line: string, column?: number): string {
  if (line.length <= EXCERPT) return line.trim()
  const at = Math.max(0, (column ?? 1) - 1)
  const start = Math.max(
    0,
    Math.min(at - Math.floor(EXCERPT / 3), line.length - EXCERPT),
  )
  const end = start + EXCERPT
  return (
    (start > 0 ? '…' : '') +
    line.slice(start, end) +
    (end < line.length ? '…' : '')
  )
}

/**
 * A compiler's message as the model reads it. With the source's lines, the
 * line it names comes under it: after an edit, the model has never seen the
 * source as a whole, and can't count to a line.
 */
export function formatMessage(m: CompositionMessage, lines?: string[]): string {
  if (!m.line) return m.message.charAt(0).toUpperCase() + m.message.slice(1)
  const head = `Line ${m.line}${m.column ? `, column ${m.column}` : ''}: ${m.message}`
  const text = lines?.[m.line - 1]
  return text?.trim()
    ? `${head}\n    ${m.line} | ${excerpt(text, m.column)}`
    : head
}

/** The error of a write that is refused: every message, to fix in one go. */
export function refuse(
  intro: string,
  messages: CompositionMessage[],
  lines?: string[],
): { error: string } {
  return {
    error:
      `${intro} Fix all of these and try again:\n` +
      messages.map((m) => '- ' + formatMessage(m, lines)).join('\n'),
  }
}
