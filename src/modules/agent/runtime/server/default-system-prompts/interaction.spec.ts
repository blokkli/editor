import { describe, expect, it } from 'vitest'
import type { SystemPromptContext } from '../system-prompts/types'
import interaction from './interaction'

/** The section for an editor whose interface has this language. */
function section(interfaceLanguage: string): string {
  return (
    interaction.getPrompt({
      pageContext: { interfaceLanguage },
    } as unknown as SystemPromptContext) ?? ''
  )
}

describe('the system prompt on the interaction with the user', () => {
  it('says to talk in the language that a note names', () => {
    expect(section('de')).toContain(
      'Talk to the user in their language. The editor names it in a note: "The user\'s language is …".',
    )
    expect(section('de')).not.toContain('initial message')
  })

  // The system prompt is the same for every conversation: the language is
  // in the conversation, with the user's first message.
  it('is the same whatever the interface, and names no language to talk in', () => {
    expect(section('de')).toBe(section('en'))
    expect(section('fr')).toBe(section('gsw_CH'))
  })

  it("keeps the page's content language apart from the one to talk in", () => {
    expect(section('en')).toContain(
      "Only the texts you write into the page are in the page's content language.",
    )
  })

  // The user can write German in an interface of any language.
  it('says how to address the user in German, whatever the interface', () => {
    for (const language of ['de', 'en', 'fr']) {
      expect(section(language)).toContain('"informal you"')
    }
  })
})
