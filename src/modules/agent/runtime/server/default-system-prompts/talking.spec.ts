import { describe, expect, it } from 'vitest'
import { PLACEHOLDER_USER_NAME } from '../../shared/placeholders'
import type { SystemPromptContext } from '../system-prompts/types'
import talking from './talking'

const section = talking.getPrompt({} as unknown as SystemPromptContext) ?? ''

describe('the system prompt on talking to the user', () => {
  // The system prompt is the same for every conversation: the language is
  // in the conversation, with the user's first message.
  it("is one of the site's sections, written from nothing of the page", () => {
    expect(talking.scope).toBe('site')
  })

  // The words the model was checked with: a change needs a new check.
  it('says to talk in the language that a note names', () => {
    expect(section).toContain(
      "Talk to the user in their language. The editor names it in a note: \"The user's language is …\". It's the language of their first message, or else the one of the editor's interface. Keep to it whatever language the page, its texts and the results of your tools are in, until the user asks you for another one.",
    )
  })

  it("keeps the page's content language apart from the one to talk in", () => {
    expect(section).toContain(
      "What you tell the user about the page (a summary, an answer, what you found or changed) is for the user, so it is in their language. Quote the page's words as they are. Only the texts you write into the page are in the page's content language.",
    )
  })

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

  it('says what an attached image is for, and that it can not go on the page', () => {
    expect(section).toContain(
      "The user can attach images to a message, for you to look at (a screenshot, a photo). You can't put such an image on the page: none of your tools takes it. If the user asks for that, tell them so, and that they can drag the file onto the page themselves.",
    )
  })

  // The user can write German in an interface of any language.
  it('says how to address the user in German', () => {
    expect(section).toContain('In German, address the user informally ("du"')
  })

  // A conversation that read nothing of the page had „…“ in its replies:
  // nothing else of the prompt shows the model Switzerland's marks.
  it('says which quotation marks a German reply has', () => {
    expect(section).toContain(
      "and quote with «…», as the editor's interface does.",
    )
  })

  it("names the placeholder that becomes the user's name", () => {
    expect(section).toContain(`"${PLACEHOLDER_USER_NAME}"`)
  })

  it('says why a reply is short, and what it leaves out', () => {
    expect(section).toContain("don't repeat the new text, which is on the page")
  })

  // A reply of one sentence left out that the page now said two things.
  it('says what a short reply still has', () => {
    expect(section).toContain(
      'If the change leaves something on the page that no longer fits it (a caption, a text that now says the opposite), say so in a sentence: the user may not see it.',
    )
  })
})
