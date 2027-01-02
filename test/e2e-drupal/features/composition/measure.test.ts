import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { MeasureRequest } from '#blokkli/types/measure'
import { openSidebar } from '../../support/sidebar'
import { runAgentTool } from '../../support/agent'
import { nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'

/**
 * The measuring mode: an entity's page with `?blokkliMeasure=<uuid>`, in a
 * frame of the editor's page, off-screen as the editor opens it. Its layout
 * renders, its fields render nothing, and the field the editor asks for
 * renders the measuring box of a composition.
 *
 * The composition comes from the agent on the page "Blank"; it's measured on
 * the page "Widgets" (content/nodes/widgets.yml), whose widgets show what the
 * mode leaves out.
 */
describe('composition: measuring', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let value: string

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/blank', 'blank'),
    )
    await openSidebar(page, 'test-cases')
    const parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
    const added = nextMutation(page, 'pbAddComposition')
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<div class="box"><p>Measured</p></div>
<style>
.box { padding-inline: 37px; }
</style>`,
    })
    expect(result).toMatchObject({ success: true })
    value = (await added).value
  })

  afterAll(async () => {
    await page.close()
  })

  test('renders the page without its fields, then the box it is asked for', async () => {
    const request: MeasureRequest = {
      host: seedUuid('node', 'widgets'),
      field: 'field_paragraphs',
      type: 'composition',
      props: { value, texts: [] },
    }
    const result = await page.evaluate(
      async ({ src, request }) => {
        const frame = document.createElement('iframe')
        frame.setAttribute('aria-hidden', 'true')
        frame.tabIndex = -1
        frame.inert = true
        Object.assign(frame.style, {
          position: 'absolute',
          left: '-10000px',
          top: '0',
          width: '1280px',
          height: '800px',
        })
        frame.src = src
        document.body.append(frame)

        const started = Date.now()
        while (!frame.contentWindow?.__blokkliMeasure) {
          if (Date.now() - started > 20_000) throw new Error('No measuring')
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        const api = frame.contentWindow.__blokkliMeasure
        const doc = frame.contentDocument!
        const count = (selector: string) =>
          doc.querySelectorAll(selector).length
        const before = {
          header: count('[data-test="site-header"]'),
          widgets: count('[data-test="widget-lead"]'),
        }

        const unknown = await api
          .render({ ...request, type: 'unknown' })
          .catch((error: Error) => error.message)
        const first = api.render(request).then(
          () => 'resolved',
          (error: Error) => error.message,
        )
        const asked = Date.now()
        const box = await api.render(request)
        const readyAfter = Date.now() - asked
        const root = box.querySelector('[data-bkc]')?.firstElementChild
        const after = {
          boxes: count('[data-test="composition-measure-box"]'),
          header: count('[data-test="site-header"]'),
          widgets: count('[data-test="widget-lead"]'),
          compositions: count('[data-bkc]'),
          padding: root
            ? frame.contentWindow.getComputedStyle(root).paddingLeft
            : null,
          isBox: box.dataset.test,
        }
        frame.remove()
        return { before, after, unknown, replaced: await first, readyAfter }
      },
      {
        src: `/en/widgets?blokkliMeasure=${request.host}&language=en`,
        request,
      },
    )

    expect(result.before).toEqual({ header: 1, widgets: 0 })
    expect(result.unknown).toBe(
      'The option type "unknown" has no measuring component.',
    )
    expect(result.replaced).toBe('A later request replaced it.')
    expect(result.after).toEqual({
      boxes: 1,
      header: 1,
      widgets: 0,
      compositions: 1,
      padding: '37px',
      isBox: 'composition-measure-box',
    })
    // The scope's CSS reaches the head of a frame off-screen without delay
    // (65 ms on 2026-12-16).
    expect(result.readyAfter).toBeLessThan(5000)
  })
})
