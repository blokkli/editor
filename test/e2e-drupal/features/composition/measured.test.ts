import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { selectBlock } from '../../support/blocks'
import {
  closeComplexOption,
  complexOptionOverlay,
} from '../../support/complexOptions'
import { clickItemAction } from '../../support/itemActions'
import { openSidebar } from '../../support/sidebar'
import { runAgentTool } from '../../support/agent'
import { countMutations, nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'
import {
  MEASURED_TOP_HIDDEN,
  measuredFor,
  readMeasured,
} from '../../../../src/modules/composition/runtime/shared/measured'
import type { MeasuredRange } from '../../../../src/modules/composition/runtime/shared/measured'

// The sandbox's frames (blokkli/composition/tokens.ts), as `sizes`: the
// container `content`, the default of the option `width`, and `wide`.
const CONTENT_SIZES =
  '(min-width: 1296px) 752px, (min-width: 1280px) calc(100vw - 544px), (min-width: 1024px) calc(100vw - 448px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)'
const WIDE_SIZES =
  '(min-width: 1296px) 1200px, (min-width: 1024px) calc(100vw - 96px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)'

/** The width a range gives at `x`. */
function widthAt(ranges: MeasuredRange[], x: number): number {
  const range = ranges.filter((r) => r.from <= x).at(-1)!
  return range.width[0] * x + range.width[1]
}

/**
 * When the agent writes a composition, the editor measures the boxes of its
 * images on the page in its measuring mode and stores them beside the output,
 * in the same mutation.
 */
describe('composition: measured images', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let parent: { type: string; uuid: string; field: string }
  let mediaId: string
  /** The composition of the first test, and its option. */
  let measuredUuid: string
  let measuredOption: { key: string; value: Record<string, unknown> }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/blank', 'blank'),
    )
    await openSidebar(page, 'test-cases')
    parent = await withApp(page, (app) => ({
      type: app.context.value.entityType,
      uuid: app.context.value.entityUuid,
      field: 'field_paragraphs',
    }))
    const media = await runAgentTool(page, 'search_media', {
      query: 'lake',
      bundle: 'image',
    })
    mediaId = media.items[0]!.mediaId
  })

  afterAll(async () => {
    await page.close()
  })

  /** How the canvas loads a placed image of a composition. */
  function placedImage(uuid: string, key: string) {
    return page
      .locator(`[data-bk-uuid="${uuid}"] [data-bkc-child="${key}"] img`)
      .evaluate((img) => ({
        sizes: img.getAttribute('sizes'),
        loading: img.getAttribute('loading'),
        fetchpriority: img.getAttribute('fetchpriority'),
      }))
  }

  async function create(source: string) {
    const added = nextMutation(page, 'pbAddComposition')
    const started = Date.now()
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source,
    })
    expect(result).toMatchObject({ success: true })
    const variables = await added
    const value = JSON.parse(variables.value)
    return {
      uuid: variables.uuid,
      optionKey: variables.optionKey,
      result: result as unknown as { warnings: string[]; note?: string },
      value,
      seconds: (Date.now() - started) / 1000,
    }
  }

  test('stores the boxes of the images in the flow, in a tab and in a dialog', async () => {
    const { result, value, uuid, optionKey } = await create(`<section class="m">
  <ParagraphImage key="hero" class="hero" media="${mediaId}" />
  <Tabs default="a" class="tabs">
    <Tab value="a" label="A"><p>First</p></Tab>
    <Tab value="b" label="B"><ParagraphImage key="in-tab" class="half" media="${mediaId}" /></Tab>
  </Tabs>
  <Dialog class="box" label="Open"><ParagraphImage key="in-dialog" class="pop" media="${mediaId}" /></Dialog>
  <ParagraphLink key="cta" link="internal:/en">Read more</ParagraphLink>
</section>
<style>
.hero { display: block; aspect-ratio: 4 / 3; }
@container (min-width: 48rem) {
  .hero { aspect-ratio: 16 / 9; }
}
.half { display: block; width: 50%; aspect-ratio: 1; }
.pop { display: block; width: min(80vw, 400px); aspect-ratio: 3 / 2; }
</style>`)
    expect(result.note).toBeUndefined()
    measuredUuid = uuid
    measuredOption = { key: optionKey, value }

    expect(value.measured.for).toBe(measuredFor(value.signature))
    const images = readMeasured(value.measured, value.signature, [
      'hero',
      'in-tab',
      'in-dialog',
      'cta',
    ])
    expect([...(images?.keys() ?? [])].sort()).toEqual([
      'hero',
      'in-dialog',
      'in-tab',
    ])

    // As wide as the composition: 4:3, then 16:9 from 768 px.
    expect(images!.get('hero')).toEqual({
      by: 'composition',
      top: 0,
      ranges: [
        { from: 0, width: [1, 0], ratio: 1.3333 },
        { from: 768, width: [1, 0], ratio: 1.7777 },
      ],
    })

    // Half of it, once its tab is shown: hidden as the page loads.
    expect(images!.get('in-tab')).toEqual({
      by: 'composition',
      top: MEASURED_TOP_HIDDEN,
      ranges: [{ from: 0, width: [0.5, 0], ratio: 1 }],
    })

    // In the top layer: 80 % of the window, 400 px at most.
    const dialog = images!.get('in-dialog')!
    expect(dialog.by).toBe('window')
    expect(dialog.top).toBe(MEASURED_TOP_HIDDEN)
    for (const [window, width] of [
      [320, 256],
      [400, 320],
      [1280, 400],
      [1920, 400],
    ] as const) {
      expect(widthAt(dialog.ranges, window)).toBeGreaterThanOrEqual(width)
      expect(widthAt(dialog.ranges, window)).toBeLessThanOrEqual(width * 1.03)
    }
    expect(dialog.ranges.every((range) => range.ratio === 1.5)).toBe(true)

    // On the page, the first paragraph: the hero is as wide as the frame, in
    // the first screen, loaded with the page and first.
    await expect
      .poll(() => placedImage(uuid, 'hero'))
      .toEqual({
        sizes: CONTENT_SIZES,
        loading: 'eager',
        fetchpriority: 'high',
      })
    // Half of it in a square box, which the 4:3 file covers 4/3 as wide; in
    // a tab hidden as the page loads: lazily.
    await expect
      .poll(() => placedImage(uuid, 'in-tab'))
      .toEqual({
        sizes:
          '(min-width: 1296px) 502px, (min-width: 1280px) calc(66.67vw - 362px), (min-width: 1024px) calc(66.67vw - 298px), (min-width: 768px) calc(66.67vw - 42px), calc(66.67vw - 21px)',
        loading: 'lazy',
        fetchpriority: null,
      })
  })

  test("sizes the images for the frame the block's width picks, without writing again", async () => {
    const compositionWrites = countMutations(page, 'pbUpdateComposition')
    const stored = nextMutation(
      page,
      'pbUpdateParagraphOption',
      (variables) => variables.uuid === measuredUuid,
    )
    await page.evaluate((uuid) => {
      const app = window.__BLOKKLI__!.app!
      return app.state.mutateWithLoadingState(() =>
        app.adapter.updateOptions!([{ uuid, key: 'width', value: 'wide' }]),
      )
    }, measuredUuid)
    expect((await stored).key).toBe('width')

    await expect
      .poll(async () => (await placedImage(measuredUuid, 'hero')).sizes)
      .toBe(WIDE_SIZES)
    expect(compositionWrites()).toBe(0)
  })

  test('warns of a box that takes its width from its content, and of one the window sizes', async () => {
    const { result, value, seconds } = await create(`<section class="w">
  <div class="row"><ParagraphImage key="squeezed" media="${mediaId}" /><p>Next to it</p></div>
  <Dialog class="box" label="Open"><ParagraphImage key="in-dialog" media="${mediaId}" /></Dialog>
  <ParagraphImage key="by-window" class="by-window" media="${mediaId}" />
  <div class="cells"><ParagraphImage key="in-cell" media="${mediaId}" /><p>Beside it</p></div>
  <div class="row"><ParagraphImage key="grows" class="grows" media="${mediaId}" /><p>Next to it</p></div>
</section>
<style>
.row { display: flex; }
.by-window { display: block; width: 40vw; aspect-ratio: 1; }
.cells { display: grid; grid-template-columns: 1fr 1fr; }
.grows { flex: 1; }
</style>`)
    const warnings = result.warnings.join('\n')
    // 0 px wide in the row; in the dialog, as wide as its close button.
    expect(warnings).toContain(
      'The box of "squeezed" takes its width from its content',
    )
    expect(warnings).toContain(
      'The box of "in-dialog" takes its width from its content',
    )
    expect(warnings).toContain('The width of "by-window" depends on the window')
    expect(warnings).not.toContain('"in-cell"')
    expect(warnings).not.toContain('"grows"')
    // Left out: they load at the frame's width.
    expect(Object.keys(value.measured.images).sort()).toEqual([
      'by-window',
      'grows',
      'in-cell',
    ])
    // Its height is its row's, which the text beside it sets: no shape of
    // its own, so no crop.
    expect(value.measured.images['in-cell'].ranges).toEqual([
      { from: 0, width: [0.5, 0] },
    ])
    // The page is open by now: rendering and sampling alone.
    expect(seconds).toBeLessThan(8)
  })

  test('crops to a box with a shape of its own, not to one its neighbours size', async () => {
    const { result, value } = await create(`<section class="s">
  <div class="mosaic">
    <ParagraphImage key="big" class="big" media="${mediaId}" />
    <p class="tile">A tile</p>
    <ParagraphImage key="square" class="square" media="${mediaId}" />
  </div>
</section>
<style>
.mosaic { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.big { grid-column: 1 / span 2; grid-row: 1 / span 2; }
.square { grid-column: 3; grid-row: 2; aspect-ratio: 1; }
</style>`)
    expect(result.note).toBeUndefined()
    const images = value.measured.images
    // As tall as the tile and the square beside it: no shape of its own.
    expect(
      images.big.ranges.every((range: MeasuredRange) => !range.ratio),
    ).toBe(true)
    // An image in the big box moves the columns, and so the square: it keeps
    // its shape.
    expect(
      images.square.ranges.every((range: MeasuredRange) => range.ratio === 1),
    ).toBe(true)
  })

  test('measures again when the source is compiled again', async () => {
    // Its output with a signature no key verifies, without its measurement:
    // "Compile again" signs it anew.
    const { measured, signature, ...rest } = measuredOption.value
    const broken = {
      ...rest,
      signature: `${String(signature).startsWith('A') ? 'B' : 'A'}${String(signature).slice(1)}`,
    }
    expect(measured).toBeDefined()
    await page.evaluate(
      ({ uuid, key, value }) => {
        const app = window.__BLOKKLI__!.app!
        return app.state.mutateWithLoadingState(() =>
          app.adapter.updateOptions!([{ uuid, key, value }]),
        )
      },
      {
        uuid: measuredUuid,
        key: measuredOption.key,
        value: JSON.stringify(broken),
      },
    )

    await selectBlock(page, measuredUuid)
    await clickItemAction(page, 'edit')
    const overlay = complexOptionOverlay(page, 'composition')
    await overlay.locator('[data-test="composition-source"] summary').click()
    const button = overlay.locator('[data-test="composition-compile"]')
    await button.waitFor({ state: 'visible' })

    const stored = nextMutation(
      page,
      'pbUpdateParagraphOption',
      (variables) => variables.uuid === measuredUuid,
    )
    await button.click()
    const value = JSON.parse((await stored).value)
    await closeComplexOption(page, 'composition')

    expect(value.signature).not.toBe(broken.signature)
    expect(value.measured.for).toBe(measuredFor(value.signature))
    expect(Object.keys(value.measured.images).sort()).toEqual([
      'hero',
      'in-dialog',
      'in-tab',
    ])
  })
})
