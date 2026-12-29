import { describe, expect, it } from 'vitest'
import type { StablePageContext } from '../../shared/types'
import skill from './rewriteAndTranslate'

const text = skill.getContents({} as StablePageContext)!

describe('the skill for rewriting and translating', () => {
  // A rewrite for a lighter tone made "a jetty into the lake" into "jump
  // from the jetty into the lake", on a page that forbids it in another
  // paragraph. The model had read only the selected text, and a style
  // guide's "Don't add facts" was loaded. The rule comes with its reason.
  // The words the model was checked with: a change needs a new check.
  it('says that a rewrite keeps to what the text says, and why', () => {
    expect(text).toContain(
      "A rewrite changes how a text says something, not what it says. You have usually read only this text: an activity, an offer or a permission that it doesn't state may be wrong, or ruled out elsewhere on the page.",
    )
  })
})
