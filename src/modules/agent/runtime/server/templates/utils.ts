import type { FieldInput } from './types'

/**
 * How the writer answers: the format that `FieldStreamParser` reads. The
 * same for every template and every request.
 */
export const OUTPUT_FORMAT = `## How you answer

A program reads your answer and makes edits of the fields from it. So the answer has only markers and the fields' text: nothing before the first marker, no explanation, no Markdown.

[[[FIELD:N]]] starts the edits of the field with the number N. Leave out a field that needs no change. There are two ways to edit a field.

Write it anew, for a translation, a rewrite of the whole text or an empty field:

[[[FIELD:0]]]
[[[FULL]]]
The whole new text of the field

Or replace parts of it, for changes within a text that otherwise stays as it is. A field can have several:

[[[FIELD:1]]]
[[[SEARCH]]]
a passage as it stands in the field
[[[REPLACE]]]
what takes its place
[[[SEARCH]]]
another passage
[[[REPLACE]]]
what takes its place

A passage to search for has to stand in the field exactly as you write it, with its tags, and only once. Take no more of the text than that needs.

A field of the type "plain text" takes text without tags: a tag would show on the page as it is written. A field of the type "HTML" takes HTML. Keep to the kinds of elements that its text has, and put no element around the whole text.`

/**
 * The fields of a request, as the user's message has them: each with its
 * number (what `[[[FIELD:N]]]` names), its type and its current text.
 */
export function fieldsBlock(fields: FieldInput[]): string {
  const list = fields
    .map((field, index) => {
      const type = field.fieldType === 'plain' ? 'plain text' : 'HTML'
      const value = field.currentValue.trim()
      return `<field number="${index}" type="${type}">\n${value ? value + '\n' : ''}</field>`
    })
    .join('\n')
  return `The fields, each with its number, its type and its current text (none: the field is empty):\n\n${list}`
}

/**
 * The translations that the fields of a request have, each by its field's
 * number, or null when none has one.
 */
export function translationsBlock(fields: FieldInput[]): string | null {
  const list = fields.flatMap((field, index) => {
    const value = field.translation?.trim()
    return value
      ? [`<translation field="${index}">\n${value}\n</translation>`]
      : []
  })
  if (!list.length) return null
  return `The translations that fields have now, each with its field's number (a field without one isn't translated yet):\n\n${list.join('\n')}`
}
