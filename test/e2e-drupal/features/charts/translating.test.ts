import { setup } from '@nuxt/test-utils/e2e'
import { describe, expect, test } from 'vitest'
import { chartEditorOverlay, requestChartEditor } from '../../support/charts'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'

const CHART = seedUuid('paragraph', 'option-groups-chart')

/**
 * A chart's data is an option, the same in every language: its editor doesn't
 * open while a translation is edited, not even from the Edit command, which
 * the command palette offers in every mode. The German page of
 * `nodes/option-groups.yml` is a translation.
 */
describe('Charts in translating mode', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  test("the chart editor doesn't open in a translation", async () => {
    resetSandbox(sandbox)
    const page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/de/optionsgruppen', 'option-groups'),
    )
    expect(await withApp(page, (app) => app.state.editMode.value)).toBe(
      'translating',
    )

    await requestChartEditor(page, CHART)
    // The overlay is there in the next frame when it opens.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    expect(await chartEditorOverlay(page).count()).toBe(0)
    await page.close()
  })
})
