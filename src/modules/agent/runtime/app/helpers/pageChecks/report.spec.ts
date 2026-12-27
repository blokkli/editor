import { describe, expect, it } from 'vitest'
import { buildReport, findingKeys, MAX_FINDINGS, type CheckRun } from './report'

const altTexts: CheckRun = {
  check: 'Image Alt Texts',
  results: [
    {
      id: 'blokkli:image-alt-text:missing',
      title: 'Images without alt text',
      status: 'violation',
      impact: 'serious',
      description: 'One image is missing alt text.',
      nodes: [
        {
          description: 'Image without alt text',
          impact: 'serious',
          identifier: 'a1',
          targets: [
            { paragraph: 'p-image', field: 'field_media', text: 'image a.jpg' },
          ],
        },
      ],
    },
  ],
}

const headings: CheckRun = { check: 'Heading Structure', results: [] }

function report(runs: CheckRun[], options: Parameters<typeof buildReport>[1]) {
  return buildReport(runs, options)
}

describe('the report of the page’s checks', () => {
  it('lists what a check flags, with the paragraph and the field', () => {
    expect(report([altTexts, headings], {})).toEqual({
      checks: {
        flagged: ['Image Alt Texts'],
        nothingFlagged: ['Heading Structure'],
      },
      issues: [
        {
          check: 'Image Alt Texts',
          title: 'Images without alt text',
          status: 'violation',
          impact: 'serious',
          description: 'One image is missing alt text.',
          findings: [
            {
              paragraph: 'p-image',
              field: 'field_media',
              text: 'image a.jpg',
              description: 'Image without alt text',
            },
          ],
        },
      ],
    })
  })

  it('says which checks ran when nothing is flagged', () => {
    expect(
      report([headings, { check: 'Validations', results: [] }], {}),
    ).toEqual({
      checks: {
        flagged: [],
        nothingFlagged: ['Heading Structure', 'Validations'],
      },
      issues: [],
    })
  })

  it('names a check that failed, apart from the ones that found nothing', () => {
    const result = report(
      [headings, { check: 'Axe', results: [], failed: 'axe is not defined' }],
      {},
    )
    expect(result.checks).toEqual({
      flagged: [],
      nothingFlagged: ['Heading Structure'],
      failed: [{ check: 'Axe', reason: 'axe is not defined' }],
    })
  })

  it('calls an incomplete result one to review', () => {
    const result = report(
      [
        {
          check: 'Axe',
          results: [
            {
              id: 'color-contrast',
              title: 'Contrast',
              status: 'incomplete',
              description: 'Elements must have sufficient contrast.',
              nodes: [{ targets: [{ paragraph: 'p-1', text: 'A link' }] }],
            },
          ],
        },
      ],
      {},
    )
    expect(result.issues[0]!.status).toBe('to_review')
  })

  it('has a finding for each target of a node', () => {
    const result = report(
      [
        {
          check: 'Validations',
          results: [
            {
              id: 'blokkli:validations:failed',
              title: 'Validations',
              status: 'violation',
              description: 'Validation errors.',
              nodes: [
                {
                  description: 'A gallery holds images only.',
                  targets: [{ paragraph: 'p-1' }, { paragraph: 'p-2' }],
                },
                // What the backend reports of no entity.
                { description: 'The page has no title.', targets: [] },
              ],
            },
          ],
        },
      ],
      {},
    )
    expect(result.issues[0]!.findings).toEqual([
      { paragraph: 'p-1', description: 'A gallery holds images only.' },
      { paragraph: 'p-2', description: 'A gallery holds images only.' },
      { description: 'The page has no title.' },
    ])
  })

  // A field that the page doesn't show has no element to point at.
  it('puts a node without a target in the paragraph its analyzer names', () => {
    const hidden: CheckRun = {
      check: 'Readability',
      results: [
        {
          id: 'low-readability',
          title: 'Text readability issues',
          status: 'violation',
          description: 'Avoid texts that are hard to read.',
          nodes: [
            {
              description: 'Hard to read (EN).',
              score: 62,
              paragraph: 'p-hidden',
              targets: [],
            },
          ],
        },
      ],
    }
    const finding = {
      paragraph: 'p-hidden',
      score: 62,
      description: 'Hard to read (EN).',
    }
    expect(report([hidden], {}).issues[0]!.findings).toEqual([finding])
    // It is one of the paragraph's findings.
    expect(
      report([hidden], { within: (paragraph) => paragraph === 'p-hidden' })
        .issues[0]!.findings,
    ).toEqual([finding])
    expect(report([hidden], { within: () => false }).issues).toEqual([])
    expect([...findingKeys([hidden], {})]).toEqual([
      'Readability\nlow-readability\np-hidden\n\n',
    ])
  })

  it('says once what every finding of a result says', () => {
    const result = report(
      [
        {
          check: 'Readability',
          results: [
            {
              id: 'low-readability',
              title: 'Readability issues',
              status: 'violation',
              impact: 'serious',
              description: 'Avoid texts that are hard to read.',
              nodes: [
                {
                  description: 'Hard to read (DE).',
                  impact: 'serious',
                  score: 21.8,
                  targets: [
                    { paragraph: 'p-1', field: 'field_text', text: 'One.' },
                  ],
                },
                {
                  description: 'Hard to read (DE).',
                  impact: 'moderate',
                  score: 18.3,
                  targets: [
                    { paragraph: 'p-2', field: 'field_text', text: 'Two.' },
                  ],
                },
              ],
            },
          ],
        },
      ],
      {},
    )
    expect(result.issues[0]).toEqual({
      check: 'Readability',
      title: 'Readability issues',
      status: 'violation',
      impact: 'serious',
      description: 'Avoid texts that are hard to read.',
      note: 'Hard to read (DE).',
      findings: [
        // The result's impact isn't said again.
        { paragraph: 'p-1', field: 'field_text', text: 'One.', score: 21.8 },
        {
          paragraph: 'p-2',
          field: 'field_text',
          text: 'Two.',
          score: 18.3,
          impact: 'moderate',
        },
      ],
    })
  })

  it('leaves out what the user ignored, and counts it', () => {
    const result = report([altTexts, headings], {
      ignored: new Set(['blokkli:image-alt-text:missing:a1']),
    })
    expect(result).toEqual({
      checks: {
        flagged: [],
        nothingFlagged: ['Image Alt Texts', 'Heading Structure'],
      },
      issues: [],
      ignored: 1,
    })
  })

  it('keeps to the given paragraphs', () => {
    const pageLevel: CheckRun = {
      check: 'Heading Structure',
      results: [
        {
          id: 'blokkli:heading-structure:missing-h1',
          title: 'Missing H1 heading',
          status: 'violation',
          description: 'The page contains no H1 heading.',
          nodes: [{ description: 'No H1 heading found', targets: [{}] }],
        },
      ],
    }
    const within = (paragraph: string) => paragraph === 'p-image'
    expect(report([altTexts, pageLevel], { within })).toMatchObject({
      checks: {
        flagged: ['Image Alt Texts'],
        nothingFlagged: ['Heading Structure'],
      },
      issues: [{ check: 'Image Alt Texts' }],
    })
    expect(
      report([altTexts, pageLevel], { within: () => false }).issues,
    ).toEqual([])
  })

  it('caps the findings of a result, and says how many it left out', () => {
    const nodes = Array.from({ length: MAX_FINDINGS + 7 }, (_, index) => ({
      targets: [{ paragraph: `p-${index}`, text: `Link ${index}` }],
    }))
    const result = report(
      [
        {
          check: 'Axe',
          results: [
            {
              id: 'link-name',
              title: 'Links',
              status: 'violation',
              description: 'Links must have a name.',
              nodes,
            },
          ],
        },
      ],
      {},
    )
    expect(result.issues[0]!.findings).toHaveLength(MAX_FINDINGS)
    expect(result.issues[0]!.more).toBe(7)
  })
})

/** A composition with a pale text and, in a second run, a heading too. */
function contrast(texts: string[]): CheckRun {
  return {
    check: 'Axe',
    results: [
      {
        id: 'color-contrast',
        title: 'Elements must meet minimum color contrast',
        status: 'violation',
        impact: 'serious',
        description: 'Too little contrast.',
        nodes: texts.map((text) => ({
          description: `Contrast of 1.27 for "${text}"`,
          targets: [{ paragraph: 'p-comp', field: 'texts:' + text, text }],
        })),
      },
    ],
  }
}

describe('what a later run brought', () => {
  it('has a key for every finding of a run, also beyond the cap', () => {
    const texts = Array.from({ length: MAX_FINDINGS + 3 }, (_, i) => 'T' + i)
    expect(findingKeys([contrast(texts), altTexts], {}).size).toBe(
      MAX_FINDINGS + 4,
    )
  })

  it('leaves out the findings of the run before', () => {
    const known = findingKeys([contrast(['Pale'])], {})

    const after = report([contrast(['Pale', 'Paler']), headings], { known })

    expect(after.issues).toHaveLength(1)
    expect(after.issues[0]!.findings).toEqual([
      {
        paragraph: 'p-comp',
        field: 'texts:Paler',
        text: 'Paler',
        description: 'Contrast of 1.27 for "Paler"',
      },
    ])
  })

  it('has no issue for a result whose findings were all there before', () => {
    const known = findingKeys([contrast(['Pale'])], {})

    expect(report([contrast(['Pale'])], { known }).issues).toEqual([])
  })

  // axe measures anew with every run: the same element, another number.
  it('takes a finding for the same whatever its description says', () => {
    const before = contrast(['Pale'])
    const again = contrast(['Pale'])
    again.results[0]!.nodes[0]!.description = 'Contrast of 1.31 for "Pale"'

    expect(
      report([again], { known: findingKeys([before], {}) }).issues,
    ).toEqual([])
  })

  it('keeps to the given paragraphs, as the report does', () => {
    expect(
      findingKeys([contrast(['Pale']), altTexts], {
        within: (paragraph) => paragraph === 'p-image',
      }).size,
    ).toBe(1)
  })
})

describe('a report of some of a result’s findings', () => {
  // An analyzer's description is of all it found.
  const two: CheckRun = {
    check: 'Image Alt Texts',
    results: [
      {
        id: 'blokkli:image-alt-text:missing',
        title: 'Images without alt text',
        status: 'violation',
        description: '2 images are missing alt text.',
        nodes: [
          { targets: [{ paragraph: 'p-a', text: 'image a.jpg' }] },
          { targets: [{ paragraph: 'p-b', text: 'image b.jpg' }] },
        ],
      },
    ],
  }

  it('has the description when it has every finding', () => {
    expect(report([two], {}).issues[0]!.description).toBe(
      '2 images are missing alt text.',
    )
  })

  it('leaves the description out when it keeps to some paragraphs', () => {
    const issue = report([two], { within: (p) => p === 'p-a' }).issues[0]!

    expect(issue.findings).toEqual([{ paragraph: 'p-a', text: 'image a.jpg' }])
    expect(issue).not.toHaveProperty('description')
  })

  it('leaves the description out when it leaves out an earlier run’s findings', () => {
    const one: CheckRun = {
      ...two,
      results: [{ ...two.results[0]!, nodes: [two.results[0]!.nodes[0]!] }],
    }

    const issue = report([two], { known: findingKeys([one], {}) }).issues[0]!

    expect(issue.findings).toEqual([{ paragraph: 'p-b', text: 'image b.jpg' }])
    expect(issue).not.toHaveProperty('description')
  })
})
