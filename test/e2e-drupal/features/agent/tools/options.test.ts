import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor } from '../../../support/session'

/**
 * What the model reads of a paragraph's options. The sandbox's definitions
 * have a label per language (`{ en, de, fr }`), for an option and for each of
 * its choices: the model gets the one of the user's interface language, as
 * the options form shows it.
 *
 * On the widget, which has an option of every type (content/nodes/widgets.yml).
 */
describe('agent: the options of a paragraph', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const WIDGET = seedUuid('paragraph', 'widgets-first')

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/widgets', 'widgets'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('get_paragraph_options has the labels as texts', async () => {
    const result = await runAgentTool(page, 'get_paragraph_options', {
      uuids: [WIDGET],
    })
    const options = result[WIDGET]!

    // A label and a description.
    expect(options.showAllOptions).toMatchObject({
      type: 'checkbox',
      label: 'Show all options',
      description: 'When selected, all other options are shown',
    })
    // Choices that are objects with a label (icons), and plain ones.
    expect(options.columns).toMatchObject({
      label: 'Columns',
      options: { two: 'Two', three: 'Three', four: 'Four' },
    })
    expect(options.buttonType?.options).toEqual({
      primary: 'Primary',
      secondary: 'Secondary',
    })
    // Choices that are their label.
    expect(options.countries).toMatchObject({
      label: 'Countries',
      options: {
        ch: 'Switzerland',
        de: 'Germany',
        at: 'Austria',
        it: 'Italy',
        fr: 'France',
      },
    })

    // Nothing of it is an object, or what a text makes of one.
    for (const option of Object.values(options)) {
      expect(typeof option.label).toBe('string')
      expect(Object.values(option.options ?? {})).not.toContain(
        '[object Object]',
      )
    }
  })

  test('get_bundle_info has the same', async () => {
    const result = await runAgentTool(page, 'get_bundle_info', {
      parentUuid: seedUuid('node', 'widgets'),
      parentField: 'field_paragraphs',
      bundles: ['widget'],
    })
    const widget = result.bundles.find((bundle) => bundle.bundle === 'widget')

    expect(widget?.options?.columns).toMatchObject({
      label: 'Columns',
      options: { two: 'Two', three: 'Three', four: 'Four' },
    })
    expect(widget?.options?.countries?.options).toMatchObject({
      ch: 'Switzerland',
    })
  })
})
