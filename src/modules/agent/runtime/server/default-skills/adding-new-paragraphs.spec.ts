import { describe, expect, it } from 'vitest'
import type { StablePageContext } from '../../shared/types'
import pageContext from '../default-system-prompts/page-context'
import paragraphBundles from '../default-system-prompts/paragraph-bundles'
import skill from './adding-new-paragraphs'

const text = skill.getContents({} as StablePageContext)!

describe('the skill for adding paragraphs', () => {
  // The system prompt has the parent of a new paragraph. A skill that said
  // to read it first ("NEVER construct parent objects manually") cost a
  // request before every add to the page.
  it('sends the model to no read for a parent', () => {
    expect(text).not.toContain('get_child_paragraphs')
    expect(text).not.toMatch(/\bNEVER\b|\bIMPORTANT\b|\bMUCH\b/)
  })

  it('names the sections that have the parent and the fields', () => {
    expect(text).toContain(`"${pageContext.title}"`)
    expect(text).toContain(`"${paragraphBundles.title}"`)
  })

  // get_bundle_info returns a bundle's options only when it's asked for
  // fewer than three bundles.
  it('says how to get the options of a bundle', () => {
    expect(text).toMatch(/get_bundle_info[^\n]*one or two bundles/)
  })
})
