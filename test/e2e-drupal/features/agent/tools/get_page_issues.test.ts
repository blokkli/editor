import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { addBlock } from '../../../support/blocks'
import { addImageBlock } from '../../../support/media'
import { HARD_TEXT, setPageFieldValue } from '../../../support/readability'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../../support/session'

// The page "Pager" (content/nodes/pager.yml): a gallery as a slider, which
// shows its first image while editing. Its second image's media has no alt
// text.
const GALLERY = seedUuid('paragraph', 'pager-gallery')
const OTHER_IMAGE = seedUuid('paragraph', 'pager-image-2')

/** The sandbox's analyzers, by the labels of the "Analyze" panel. */
const CHECKS = [
  'Validations',
  'Readability',
  'Image Alt Texts',
  'Heading Structure',
  'Axe (accessibility check)',
  'Language of the texts',
]

/**
 * The `get_page_issues` tool: what the editor's analyzers flag, for the model.
 * It runs every analyzer, the ones that the "Analyze" panel runs on demand
 * too (axe, on the page without the editor's interface), and resolves what an
 * analyzer points at (an element, a selector) to the paragraph and the field.
 *
 * Two pages, opened once: "Faulty" (content/nodes/faulty.yml), whose gallery
 * holds a title and a text that Drupal refuses, and "Blank"
 * (content/nodes/blank.yml), which gets two images of a media without an alt
 * text ("The hills", content/media.yml). The tool changes nothing. A third
 * one, "Pager", has a gallery that shows one of its images.
 */
describe('agent: get_page_issues', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let faulty: Page
  let blank: Page
  let pager: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[faulty, blank, pager] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/faulty', 'faulty')),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/blank', 'blank')),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/pager', 'pager')),
    ])
    await Promise.all([
      openSidebar(faulty, 'test-cases'),
      openSidebar(blank, 'test-cases'),
      openSidebar(pager, 'test-cases'),
    ])
  })

  afterAll(async () => {
    await Promise.all([faulty.close(), blank.close(), pager.close()])
  })

  test('says which checks ran, the ones on demand too', async () => {
    const result = await runAgentTool(faulty, 'get_page_issues', {})

    expect(result.checks.failed).toBeUndefined()
    expect(
      [...result.checks.flagged, ...result.checks.nothingFlagged].sort(),
    ).toEqual([...CHECKS].sort())
    // axe ran on the page without the editor's interface, which is back.
    expect(await withApp(faulty, (app) => app.ui.isAnalyzing.value)).toBe(false)
  })

  test('reports what the backend refuses, with the paragraphs', async () => {
    const result = await runAgentTool(faulty, 'get_page_issues', {})

    expect(result.checks.flagged).toContain('Validations')
    const validations = result.issues.find(
      (issue) => issue.check === 'Validations',
    )
    expect(validations).toMatchObject({ status: 'violation' })
    expect(validations!.findings).toHaveLength(2)
    const uuids = await withApp(faulty, (app) => app.state.getAllUuids())
    for (const finding of validations!.findings) {
      expect(uuids).toContain(finding.paragraph)
    }
    // What Drupal says of each is the finding's own, or said once for both.
    expect(
      validations!.note ?? validations!.findings[0]!.description,
    ).toBeTruthy()
  })

  test('finds an image without an alt text in its paragraph and field', async () => {
    const first = await addImageBlock(blank, 'The hills')
    const second = await addImageBlock(blank, 'The hills')

    const altTexts = (issues: { check: string }[]) =>
      issues.find((issue) => issue.check === 'Image Alt Texts')

    const page = await runAgentTool(blank, 'get_page_issues', {})
    expect(page.checks.flagged).toContain('Image Alt Texts')
    expect(altTexts(page.issues)).toMatchObject({
      status: 'violation',
      impact: 'serious',
      // What the analyzer says of each image, said once.
      note: 'Image without alt text',
    })
    expect(
      page.issues
        .find((issue) => issue.check === 'Image Alt Texts')!
        .findings.map((finding) => finding.paragraph)
        .sort(),
    ).toEqual([first, second].sort())

    // Only what is in the given paragraph.
    const one = await runAgentTool(blank, 'get_page_issues', { uuids: [first] })
    expect(
      one.issues.find((issue) => issue.check === 'Image Alt Texts')!.findings,
    ).toEqual([
      {
        paragraph: first,
        field: 'field_media',
        text: expect.stringMatching(/^image hills.*\.jpg/),
        description: 'Image without alt text',
      },
    ])
    for (const issue of one.issues) {
      for (const finding of issue.findings) {
        expect(finding.paragraph).toBe(first)
      }
    }
  })

  // A gallery as a slider renders the image it shows, and the other ones out
  // of sight. The check only saw the shown one: whether it reported an image
  // depended on the slide the gallery was on.
  test('finds an image without an alt text in a slide the gallery does not show', async () => {
    const result = await runAgentTool(pager, 'get_page_issues', {
      uuids: [GALLERY],
    })

    expect(
      result.issues.find((issue) => issue.check === 'Image Alt Texts')!
        .findings,
    ).toEqual([
      {
        // Its own paragraph, not the gallery. Without a field: what the
        // editor renders out of sight is tied to none.
        paragraph: OTHER_IMAGE,
        text: expect.stringMatching(/^image hills.*\.jpg/),
        description: 'Image without alt text',
      },
    ])
  })

  // A table's cells have no space between them in its text content.
  test('says which element a finding is about, with its words apart', async () => {
    const { entityType, entityUuid } = await withApp(blank, (app) => ({
      entityType: app.context.value.entityType,
      entityUuid: app.context.value.entityUuid,
    }))
    const rows = [
      ['Admission', 'Single', 'Season'],
      ['Adults', 'Fr. 7', 'Fr. 90'],
      ['Children', 'Fr. 3', 'Fr. 40'],
      ['Families', 'None', 'Fr. 190'],
    ]
    // Without a header cell, which axe reports (analyze/axe-scope.test.ts).
    await runAgentTool(blank, 'add_paragraphs', {
      paragraphs: [
        {
          bundle: 'table',
          contentFields: {
            field_table:
              '<table><tbody>' +
              rows
                .map(
                  (row) =>
                    '<tr>' +
                    row.map((cell) => `<td>${cell}</td>`).join('') +
                    '</tr>',
                )
                .join('') +
              '</tbody></table>',
          },
        },
      ],
      parent: { type: entityType, uuid: entityUuid, field: 'field_paragraphs' },
      position: 'end',
    })

    const result = await runAgentTool(blank, 'get_page_issues', {})

    const finding = result.issues
      .flatMap((issue) => issue.findings)
      .find((v) => v.field === 'field_table')
    expect(finding?.text).toBe(rows.flat().join(' '))
  })

  // The heading structure and axe's rule `heading-order` flag the same
  // heading. The editor's check says which levels, and the user can ignore its
  // finding: axe leaves its rule out on a page that has it.
  test('reports a heading that skips a level once', async () => {
    // An accordion's title is an H3, right below the page's H1.
    const accordion = await addBlock(blank, {
      bundle: 'accordion',
      fieldName: 'field_paragraphs',
    })

    const result = await runAgentTool(blank, 'get_page_issues', {})

    const skipped = result.issues.filter(
      (issue) => issue.title === 'Skipped heading levels',
    )
    expect(skipped).toHaveLength(1)
    expect(skipped[0]).toMatchObject({ check: 'Heading Structure' })
    expect(skipped[0]!.findings).toHaveLength(1)
    expect(skipped[0]!.findings[0]).toMatchObject({
      paragraph: accordion,
      description: expect.stringMatching(/^H1 → H3/),
    })
    // axe's words for its rule.
    expect(result.issues.map((issue) => issue.title)).not.toContain(
      'Ensure the order of headings is semantically correct',
    )
    // The check still ran.
    expect([
      ...result.checks.flagged,
      ...result.checks.nothingFlagged,
    ]).toContain('Axe (accessibility check)')
  })

  // A page's title and lead are fields of the page, not of a paragraph: a
  // finding in one names the field and has its first words.
  test('finds a hard text of the page itself by its field', async () => {
    await setPageFieldValue(blank, 'field_lead', HARD_TEXT)

    const result = await runAgentTool(blank, 'get_page_issues', {})

    const findings = result.issues
      .filter((issue) => issue.check === 'Readability')
      .flatMap((issue) => issue.findings)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      field: 'field_lead',
      text: HARD_TEXT.slice(0, 120).trimEnd() + '…',
    })
    expect(findings[0]!.paragraph).toBeUndefined()
  })
})
