import { describe, expect, it } from 'vitest'
import type { SystemPromptContext } from '../system-prompts/types'
import architecture from './architecture'

const section =
  architecture.getPrompt({} as unknown as SystemPromptContext) ?? ''

describe('the system prompt on the architecture', () => {
  // The panel turns a paragraph's UUID into a link (linkifyBlockUuids). The
  // model has to know what the user sees in its place, or it writes the UUID
  // as a name to read: as code, shortened, or with a remark about it.
  it('says how to point the user to a paragraph, and what they see', () => {
    expect(section).toContain(
      'To point the user to a paragraph, write its UUID in your answer as plain text.',
    )
    expect(section).toContain(
      'The user never sees the UUID: the editor shows a link in its place, labelled with the paragraph\'s type ("You should rewrite [Text]."), that takes them to the paragraph.',
    )
    expect(section).toContain(
      'without backticks, quotes, brackets or markdown link syntax, and only the UUID of a paragraph that is on the page.',
    )
  })
})
