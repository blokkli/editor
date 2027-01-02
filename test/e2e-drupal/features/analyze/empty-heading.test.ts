import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { runAgentTool } from '../../support/agent'
import { addBlock } from '../../support/blocks'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

/** axe's words for its rule `empty-heading`. */
const EMPTY_HEADING = 'Ensure headings have discernible text'

/**
 * A heading without a text is a finding where a visitor gets it. The editor
 * shows an empty title so that it can be filled, and what a visitor gets for
 * it is the component's decision, which the component says
 * (docs/define-blokkli/editable.md, "A Field That Is Empty"):
 *
 * - the title block and the accordion render the heading whatever its text;
 * - the section and the story render it only while editing (the class
 *   `bk-skip-analyze` while it's empty);
 * - the teaser list shows a visitor its source's default (the heading's
 *   `aria-label` while it's empty).
 *
 * On the page "Blank" (content/nodes/blank.yml), which gets one new block of
 * each. The findings are read with the agent's tool, which names each one's
 * paragraph.
 */
describe('Analyze — a heading without a text', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/blank', 'blank'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('is reported where a visitor gets it, not where only the editor has it', async () => {
    const added: Record<string, string | null> = {}
    for (const bundle of [
      'title',
      'accordion',
      'section',
      'story',
      'teaser_list',
    ]) {
      added[bundle] = await addBlock(page, {
        bundle,
        fieldName: 'field_paragraphs',
      })
      expect(added[bundle], bundle).toBeTruthy()
    }

    const result = await runAgentTool(page, 'get_page_issues', {})

    const flagged = result.issues
      .filter((issue) => issue.title === EMPTY_HEADING)
      .flatMap((issue) => issue.findings)
      .map((finding) => finding.paragraph)
    expect(flagged.sort()).toEqual([added.title, added.accordion].sort())
  })
})
