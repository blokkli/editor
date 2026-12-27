import axe from 'axe-core'
import type { ImpactValue, NodeResult, Result } from 'axe-core'
import { describe, expect, it } from 'vitest'
import altTextAnalyzer from '../altText'
import headingStructureAnalyzer from '../headingStructure'
import {
  CONTENT_CATEGORIES,
  CONTENT_RULES_ON,
  COVERED_RULES,
  contentRules,
  coveredRules,
  isContentRule,
  isReported,
  scopeResults,
} from './axeScope'
import type { Place } from './place'

/** Every rule of the installed axe, as a result names it. */
const RULES = axe.getRules().map((rule) => ({
  id: rule.ruleId,
  tags: rule.tags,
}))

function rule(id: string) {
  const found = RULES.find((v) => v.id === id)
  if (!found) {
    throw new Error(`axe has no rule "${id}".`)
  }
  return found
}

/** axe's categories of what the site's design and its components decide. */
const SITE_CATEGORIES = [
  'cat.color',
  'cat.aria',
  'cat.keyboard',
  'cat.forms',
  'cat.parsing',
  'cat.sensory-and-visual-cues',
]

describe('the rules that the content decides', () => {
  it('are those of what an editor enters', () => {
    for (const id of [
      'image-alt',
      'link-name',
      'empty-heading',
      'heading-order',
      'td-has-header',
      'list',
      'valid-lang',
      'video-caption',
    ]) {
      expect(isContentRule(rule(id)), id).toBe(true)
    }
  })

  it("aren't those of the design and the components", () => {
    for (const id of [
      'color-contrast',
      'aria-allowed-attr',
      'aria-roles',
      'region',
      'nested-interactive',
      'label',
      'duplicate-id-aria',
      'meta-viewport',
    ]) {
      expect(isContentRule(rule(id)), id).toBe(false)
    }
  })

  // A tab's label is an editor's text, as a link's is.
  it('include a missing name that axe files under ARIA', () => {
    expect(
      RULES.filter((v) => v.tags.includes('cat.aria') && isContentRule(v))
        .map((v) => v.id)
        .sort(),
    ).toEqual([
      'aria-command-name',
      'aria-dialog-name',
      'aria-input-field-name',
      'aria-meter-name',
      'aria-progressbar-name',
      'aria-tab-name',
      'aria-toggle-field-name',
      'aria-tooltip-name',
      'aria-treeitem-name',
    ])
  })

  // A category that a new version of axe brings has to be put on one side.
  it('have every category of axe on one side', () => {
    const known = [...CONTENT_CATEGORIES, ...SITE_CATEGORIES]
    for (const v of RULES) {
      const categories = v.tags.filter((tag) => tag.startsWith('cat.'))
      expect(categories, v.id).toHaveLength(1)
      expect(known, v.id).toContain(categories[0])
    }
  })
})

describe('the rules that axe leaves out and the editor asks for', () => {
  it('have the rule for a table without header cells', () => {
    expect(CONTENT_RULES_ON).toContain('td-has-header')
  })

  it("are the content's", () => {
    for (const id of CONTENT_RULES_ON) {
      expect(isContentRule(rule(id)), id).toBe(true)
    }
  })

  // One that axe no longer marks as experimental runs by itself: it can go
  // from the list.
  it('are ones that axe marks as experimental', () => {
    for (const id of CONTENT_RULES_ON) {
      expect(rule(id).tags, id).toContain('experimental')
    }
  })
})

// A heading that skips a level was reported twice: by the editor's heading
// structure ("H1 → H3"), and by axe's rule, which says less and can't be
// ignored.
describe('the rules that another check of the page covers', () => {
  it('are the order of headings and a missing alt text', () => {
    expect(coveredRules(['blokkli:heading-structure'])).toEqual([
      'heading-order',
    ])
    expect(coveredRules(['blokkli:image-alt-text'])).toEqual(['image-alt'])
  })

  it('are none on a page without those checks', () => {
    expect(coveredRules(['blokkli:validations', 'axe'])).toEqual([])
  })

  // A rule that axe renames would be reported again, without a word.
  it('are rules of the installed axe', () => {
    for (const id of Object.keys(COVERED_RULES)) {
      expect(rule(id).id).toBe(id)
    }
  })

  it('name the checks by their ids', () => {
    expect(Object.values(COVERED_RULES).sort()).toEqual(
      [altTextAnalyzer().id, headingStructureAnalyzer().id].sort(),
    )
  })
})

describe("the rules of a run in the content's scope", () => {
  it('ask for the rules that axe leaves out', () => {
    expect(contentRules([])).toEqual({ 'td-has-header': { enabled: true } })
  })

  it('turn off what another check of the page covers', () => {
    expect(
      contentRules(['blokkli:heading-structure', 'blokkli:image-alt-text']),
    ).toEqual({
      'td-has-header': { enabled: true },
      'heading-order': { enabled: false },
      'image-alt': { enabled: false },
    })
  })

  it("keep the site's own setting", () => {
    expect(
      contentRules(['blokkli:heading-structure'], {
        'heading-order': { enabled: true },
        'td-has-header': { enabled: false },
      }),
    ).toEqual({
      'td-has-header': { enabled: false },
      'heading-order': { enabled: true },
    })
  })
})

describe('what is reported, by place', () => {
  it('is every rule in markup that is content', () => {
    expect(isReported(rule('color-contrast'), 'markup')).toBe(true)
    expect(isReported(rule('aria-allowed-attr'), 'markup')).toBe(true)
    expect(isReported(rule('image-alt'), 'markup')).toBe(true)
  })

  it("is the content's rules in a paragraph and a field of the page", () => {
    expect(isReported(rule('image-alt'), 'content')).toBe(true)
    expect(isReported(rule('aria-tab-name'), 'content')).toBe(true)
    expect(isReported(rule('color-contrast'), 'content')).toBe(false)
    expect(isReported(rule('aria-allowed-attr'), 'content')).toBe(false)
  })

  it("is nothing of the site's template", () => {
    expect(isReported(rule('image-alt'), 'template')).toBe(false)
    expect(isReported(rule('color-contrast'), 'template')).toBe(false)
  })

  // axe can't look into another site's frame, and nobody can change that.
  it('is never a frame that axe could not test', () => {
    for (const place of ['markup', 'content', 'template'] as const) {
      expect(isReported(rule('frame-tested'), place)).toBe(false)
    }
  })
})

describe("a run's results, by place", () => {
  /** A node that carries its place, in place of an element. */
  function node(place: Place, impact?: ImpactValue): NodeResult {
    return { place, impact, target: ['x'] } as unknown as NodeResult
  }

  function result(id: string, nodes: NodeResult[], impact?: ImpactValue) {
    return { ...rule(id), nodes, impact } as unknown as Result
  }

  const place = (v: NodeResult) => (v as unknown as { place: Place }).place

  const none = { violations: [], incomplete: [], passes: [], inapplicable: [] }

  const summary = (list: Result[]) => list.map((v) => [v.id, v.nodes.length])

  it('keep the elements whose place the rule is reported in', () => {
    const scoped = scopeResults(
      {
        ...none,
        violations: [
          result('color-contrast', [
            node('markup'),
            node('content'),
            node('template'),
          ]),
          result('image-alt', [node('content'), node('template')]),
        ],
        incomplete: [result('video-caption', [node('content')])],
      },
      place,
    )

    expect(summary(scoped.violations)).toEqual([
      ['color-contrast', 1],
      ['image-alt', 1],
    ])
    expect(place(scoped.violations[0]!.nodes[0]!)).toBe('markup')
    expect(summary(scoped.incomplete)).toEqual([['video-caption', 1]])
  })

  it('list a rule with no element left as one that had nothing to check', () => {
    const scoped = scopeResults(
      {
        ...none,
        violations: [result('color-contrast', [node('content')])],
        passes: [
          result('color-contrast', [node('template')]),
          result('region', [node('template')]),
        ],
        inapplicable: [result('marquee', [])],
      },
      place,
    )

    expect(scoped.violations).toEqual([])
    expect(scoped.passes).toEqual([])
    expect(summary(scoped.inapplicable)).toEqual([
      ['marquee', 0],
      ['color-contrast', 0],
      ['region', 0],
    ])
  })

  it("don't list it as that when one of its elements is left", () => {
    const scoped = scopeResults(
      {
        ...none,
        violations: [result('image-alt', [node('template')])],
        passes: [result('image-alt', [node('content')])],
      },
      place,
    )

    expect(scoped.violations).toEqual([])
    expect(summary(scoped.passes)).toEqual([['image-alt', 1]])
    expect(scoped.inapplicable).toEqual([])
  })

  it('leave out a rule that is never reported', () => {
    const scoped = scopeResults(
      {
        ...none,
        incomplete: [result('frame-tested', [node('content')])],
        inapplicable: [result('frame-tested', [])],
      },
      place,
    )

    expect(scoped.incomplete).toEqual([])
    expect(scoped.inapplicable).toEqual([])
  })

  it('give a result the impact of what is left of it', () => {
    const scoped = scopeResults(
      {
        ...none,
        violations: [
          result(
            'aria-allowed-attr',
            [node('template', 'critical'), node('markup', 'serious')],
            'critical',
          ),
        ],
      },
      place,
    )

    expect(scoped.violations[0]!.impact).toBe('serious')
  })
})
