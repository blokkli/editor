import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { addBlock } from '../../support/blocks'
import {
  analyzeResult,
  expandAnalyzeNodes,
  openSidebar,
} from '../../support/sidebar'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

/**
 * What axe reports, by where an element is: every rule in a composition, whose
 * markup and styles are content; the rules that the content decides in a
 * paragraph; nothing of the site's template
 * (src/runtime/editor/features/analyze/analyzers/helpers/axeScope.ts).
 *
 * On content/nodes/seeded-composition.yml: a composition with a link placed in
 * it, and a text paragraph that the spec adds. Four places each get a
 * button without a name (`button-name`, a rule of the content's), a text of
 * too little contrast (`color-contrast`, a rule of the design's) and a table
 * without header cells (`td-has-header`, a rule of the content's that axe
 * leaves out unless asked), and axe runs once. axe names an element with an id
 * by it. The composition and the paragraph also get a heading without a text,
 * and the paragraph a second one in an element with the class
 * `bk-skip-analyze`.
 */
describe('Analyze — what axe reports, by place', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  /** Waits for a result's row to list these elements, by their ids. */
  async function expectStaged(id: string, expected: string[]) {
    const row = analyzeResult(page, id, 'violation')
    await expect.poll(() => row.count(), { timeout: 10000 }).toBe(1)
    await expandAnalyzeNodes(row)
    const targets = row.locator('[data-test="analyze-target-button"]')
    await expect
      .poll(async () =>
        (await targets.allTextContents()).map((label) => label.trim()).sort(),
      )
      .toEqual(expected)
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/seeded-composition', 'seeded-composition'),
    )
    const text = await addBlock(page, { bundle: 'text' })

    await page.evaluate(
      ({ text, link }) => {
        const places: Record<string, Element> = {
          template: document.body,
          paragraph: document.querySelector(`[data-bk-uuid="${text}"]`)!,
          composition: document.querySelector('[data-bkc]')!,
          placed: document.querySelector(
            `[data-bkc] [data-bk-uuid="${link}"]`,
          )!,
        }
        for (const [name, parent] of Object.entries(places)) {
          const button = document.createElement('button')
          button.id = 'button-' + name
          const faint = document.createElement('p')
          faint.id = 'faint-' + name
          faint.textContent = 'A text of too little contrast'
          faint.style.color = 'rgb(210, 210, 210)'
          faint.style.backgroundColor = 'rgb(255, 255, 255)'
          // Twelve cells and none a header: axe takes fewer than ten for a
          // table that lays something out.
          const table = document.createElement('table')
          table.id = 'table-' + name
          for (let row = 0; row < 4; row++) {
            const tr = table.insertRow()
            for (let cell = 0; cell < 3; cell++) {
              tr.insertCell().textContent = `Cell ${row} ${cell}`
            }
          }
          parent.append(button, faint, table)
        }
        // Headings without a text: one in the composition, two in the
        // paragraph, one of these in an element that the site takes out of
        // the analysis.
        const heading = (id: string) => {
          const element = document.createElement('h4')
          element.id = id
          return element
        }
        const skipped = document.createElement('div')
        skipped.className = 'bk-skip-analyze'
        skipped.append(heading('heading-skipped'))
        places.composition!.append(heading('heading-composition'))
        places.paragraph!.append(heading('heading-paragraph'), skipped)
      },
      { text, link: seedUuid('paragraph', 'seeded-more') },
    )

    await openSidebar(page, 'analyze')
    await page.locator('[data-test="analyze-run"]').click()
  })

  afterAll(async () => {
    await page.close()
  })

  test("reports a rule of the content's in a paragraph and in a composition, not in the template", async () => {
    await expectStaged('button-name', [
      '#button-composition',
      '#button-paragraph',
      '#button-placed',
    ])
  })

  // The link placed in the composition is a paragraph of the site's, but its
  // colours are often the composition's.
  test("reports a rule of the design's in a composition only", async () => {
    await expectStaged('color-contrast', [
      '#faint-composition',
      '#faint-placed',
    ])
  })

  // axe marks the rule as experimental and leaves it out; the editor asks for
  // it, since an editor sets a table's header row.
  test('reports a table without header cells', async () => {
    await expectStaged('td-has-header', [
      '#table-composition',
      '#table-paragraph',
      '#table-placed',
    ])
  })

  // The class `bk-skip-analyze` excludes an element from the analysis, axe's
  // too: an element that only the editor has.
  test('leaves out what the site excludes from the analysis', async () => {
    await expectStaged('empty-heading', [
      '#heading-composition',
      '#heading-paragraph',
    ])
  })
})
