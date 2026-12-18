import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Locator, Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import {
  blockViewportRect,
  nextFrames,
  pointAt,
  selectBlock,
} from '../../../support/blocks'
import { runAgentTool } from '../../../support/agent'
import { placedImages, placedLink } from '../../../support/composition'
import { nextMutation } from '../../../support/mutations'
import {
  answerDropLanguages,
  dropLanguages,
  mediaLibraryItem,
  pointerToCenter,
  startDrag,
} from '../../../support/dropAreas'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import {
  editorPath,
  openEditor,
  openPage,
  withApp,
} from '../../../support/session'

const fixture = (name: string) =>
  readFileSync(
    new URL(
      `../../../../../src/modules/composition/runtime/server/compiler/__fixtures__/${name}.composition`,
      import.meta.url,
    ),
    'utf8',
  )

/**
 * E2E for the composition tools, called directly (no model): what they write
 * is compiled and signed by Nuxt's server, stored by Drupal's
 * update_composition and add_multiple, and rendered by the renderer, with the
 * placed paragraphs as blocks of the editor.
 *
 * On the page "Blank" (content/nodes/blank.yml): an editorial page, whose
 * field takes compositions (the empty page is a detail page, whose field
 * doesn't).
 */
describe('agent: compositions', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let parent: { type: string; uuid: string; field: string }
  let mediaId: string

  beforeAll(async () => {
    resetSandbox(sandbox)
    // Not Zurich, the site's time zone (the sandbox's composition adapter):
    // a countdown read in the browser's zone would be hours off.
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/blank', 'blank'),
      { timezoneId: 'America/New_York' },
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

  test('creates a composition whose image and link are placed blocks', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<section class="intro">
  <ParagraphImage key="hero" class="photo" />
  <p class="lead">Swim in the lake: <ParagraphLink key="cta" class="cta" /></p>
</section>
<style>
.intro { display: grid; gap: var(--space-md); }
.cta { font-weight: 700; }
</style>`,
      paragraphs: {
        ...placedImages(mediaId, 'hero'),
        ...placedLink('cta', 'internal:/en', 'Find a spot'),
      },
    })
    expect(result).toMatchObject({ success: true })

    const composition = page.locator('[data-bkc]').first()
    await expect
      .poll(() =>
        composition
          .locator('[data-bkc-child="hero"][data-bk-uuid] img')
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        composition
          .locator('[data-bkc-child="cta"][data-bk-uuid]')
          .textContent(),
      )
      .toContain('Find a spot')
  })

  test('sets its frame in the same mutation, and refuses an option it lacks', async () => {
    const added = nextMutation(page, 'pbAddComposition')
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      options: { width: 'full' },
      source: '<p class="note">Edge to edge</p>',
    })
    expect(result).toMatchObject({ success: true })
    const variables = await added
    expect(JSON.parse(variables.options ?? '{}')).toEqual({ width: 'full' })
    expect(JSON.parse(variables.value)).toHaveProperty('signature')

    await expect
      .poll(async () => {
        const read = await runAgentTool(page, 'get_composition', {
          uuid: variables.uuid,
        })
        return (read as { frame?: Record<string, string> }).frame
      })
      .toEqual({ width: 'full' })

    const refused = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      options: { width: 'huge' },
      source: '<p>Too wide</p>',
    })
    expect((refused as unknown as { error: string }).error).toBe(
      'Option "width" value must be one of: content, wide, full',
    )
  })

  test('shows what sticks out of the composition, over what is around it', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<div class="lift"><p>Out of the box</p></div>
<style>
.lift { margin-top: -3rem; padding: var(--space-md); }
</style>`,
    })
    expect(result).toMatchObject({ success: true })

    const composition = page.locator('[data-bkc]').last()
    const lift = composition.locator("[class^='lift-']")
    await expect.poll(() => lift.count()).toBe(1)
    await pointAt(page, composition)

    // 16 px above the composition, where the negative margin puts its
    // content: the browser shows that content, as the editor's hit testing
    // asks it (the page takes no pointer while editing).
    const shown = await composition.evaluate((root) => {
      const box = root.getBoundingClientRect()
      const lift = root.querySelector("[class^='lift-']")!
      root.style.pointerEvents = 'auto'
      const hits = document.elementsFromPoint(box.left + 20, box.top - 16)
      root.style.pointerEvents = ''
      return hits.some((el) => lift.contains(el))
    })
    expect(shown).toBe(true)
  })

  test("reads the paragraphs' values beside the source, and edits either keeping the paragraphs", async () => {
    const composition = page.locator('[data-bkc]').first()
    const uuid = await composition.evaluate(
      (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
    )
    const childUuid = (key: string) =>
      composition
        .locator(`[data-bkc-child="${key}"]`)
        .getAttribute('data-bk-uuid')
    const before = [await childUuid('hero'), await childUuid('cta')]

    // The values come with the edit state, beside the source.
    const read = await runAgentTool(page, 'get_composition', { uuid })
    expect(read.source).toContain('<ParagraphLink key="cta" class="cta" />')
    expect(read.paragraphs).toEqual({
      ...placedImages(mediaId, 'hero'),
      ...placedLink('cta', 'internal:/en', 'Find a spot'),
    })

    const result = await runAgentTool(page, 'edit_composition', {
      uuid,
      edits: [{ old_string: 'class="cta"', new_string: 'class="cta big"' }],
    })
    expect(result).toMatchObject({ success: true })
    await expect
      .poll(() =>
        composition.locator('[data-bkc-child="cta"]').getAttribute('class'),
      )
      .toContain('big')
    expect([await childUuid('hero'), await childUuid('cta')]).toEqual(before)

    // Only a value: no snippet of the source to replace.
    const updated = nextMutation(page, 'pbUpdateComposition')
    const relabelled = await runAgentTool(page, 'edit_composition', {
      uuid,
      paragraphs: placedLink('cta', 'internal:/en', 'Find a bathing spot'),
    })
    expect(relabelled).toMatchObject({ success: true })
    expect((await updated).children).toContain('Find a bathing spot')
    await expect
      .poll(() => composition.locator('[data-bkc-child="cta"]').textContent())
      .toContain('Find a bathing spot')
    expect([await childUuid('hero'), await childUuid('cta')]).toEqual(before)
  })

  test("gives the model the shape of the placed paragraphs' values", async () => {
    // A record's value schema is all the model knows of its values.
    const definition = await page.evaluate(() =>
      window.__BLOKKLI__!.test!.getAgentToolDefinition('create_composition'),
    )
    const paragraphs = (
      definition.input_schema as {
        properties: Record<string, { additionalProperties?: unknown }>
      }
    ).properties.paragraphs!
    expect(paragraphs.additionalProperties).toMatchObject({
      properties: {
        contentFields: {
          additionalProperties: {
            anyOf: expect.arrayContaining([
              expect.objectContaining({ required: ['entityType', 'entityId'] }),
            ]),
          },
        },
      },
    })
  })

  test("refuses a placed paragraph's value in the source, pointing to paragraphs", async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<ParagraphImage key="hero" media="${mediaId}" />`,
    })
    expect((result as unknown as { error: string }).error).toContain(
      'its values go in paragraphs, by its key',
    )
  })

  test("lists the page's options in get_page_structure, the header's too", async () => {
    // The guide's rule on headings depends on it.
    const result = await runAgentTool(page, 'get_page_structure', {})
    expect(result.structure).toMatch(
      /<PageOption name="header" label="[^"]+" value="image" values="image: [^;"]+; plain: [^;"]+; none: [^;"]+" \/>/,
    )
  })

  test('refuses a link that is not an anchor, pointing to the link paragraph', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: '<p><a href="https://example.com">Example</a></p>',
    })
    expect(result).toHaveProperty('error')
    expect((result as unknown as { error: string }).error).toContain(
      '<ParagraphLink>',
    )
  })

  test('writes the model tests\' "Mitmachen" and Chronik as they are', async () => {
    const before = await page.locator('[data-bkc]').count()
    // Seeded media and pages have no fixed ids.
    const mitmachen = {
      ...placedImages(mediaId, 'card-1-image', 'card-2-image', 'card-3-image'),
      ...placedLink('card-1-link', 'internal:/en', 'Helfen am Festwochenende'),
      ...placedLink(
        'card-2-link',
        'internal:/en',
        'Einen Stand am Jubiläumsmarkt',
      ),
      ...placedLink('card-3-link', 'internal:/en', 'Fotos für die Dorfchronik'),
    }
    for (const [source, paragraphs] of [
      [fixture('mitmachen'), mitmachen],
      [fixture('chronik'), {}],
    ] as const) {
      const result = await runAgentTool(page, 'create_composition', {
        parent,
        position: 'end',
        source,
        paragraphs,
      })
      expect(result).toMatchObject({ success: true })
    }
    await expect.poll(() => page.locator('[data-bkc]').count()).toBe(before + 2)
    await expect
      .poll(() =>
        page.locator('[data-bkc] [data-bkc-child][data-bk-uuid]').count(),
      )
      // The first test's two, and "Mitmachen"'s three images and links.
      .toBe(2 + 6)
  })

  test('writes the hero and the programme, whose mechanics work while editing', async () => {
    // Seeded media have no fixed ids.
    for (const [source, paragraphs] of [
      [fixture('hero'), placedImages(mediaId, 'photo-village', 'photo-square')],
      [
        fixture('programme'),
        placedLink(
          'programme-pdf',
          'internal:/en',
          'Programm als PDF · 1.2 MB',
        ),
      ],
    ] as const) {
      const result = await runAgentTool(page, 'create_composition', {
        parent,
        position: 'end',
        source,
        paragraphs,
      })
      expect(result).toMatchObject({ success: true })
    }

    // The programme's tabs: Friday first. A click from the page (the
    // editor's canvas takes the pointer, and at its width the list is
    // hidden): the second trigger shows its panel.
    const panels = page.locator('[data-bkc] [data-part="panel"]')
    await expect.poll(() => panels.count()).toBe(3)
    await expect
      .poll(() => panels.nth(0).getAttribute('data-state'))
      .toBe('active')
    await page
      .locator('[data-bkc] [data-part="trigger"]')
      .nth(1)
      .evaluate((el) => (el as HTMLElement).click())
    await expect
      .poll(() => panels.nth(1).getAttribute('data-state'))
      .toBe('active')
    expect(await panels.nth(0).getAttribute('data-state')).toBe('inactive')

    // The hero's number: shown at once while editing.
    // Its class carries the composition's scope: years-number-<scope>.
    const number = page.locator("[data-bkc] [class^='years-number-'] > span")
    await expect.poll(() => number.textContent()).toBe('850')
    await expect
      .poll(() => number.getAttribute('style'))
      .not.toContain('hidden')
  })

  test('writes slides and a choice, whose buttons work through the canvas', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      // At the top: the real clicks need its buttons on screen.
      position: 'start',
      source: `<section class="demo">
  <Slides class="gallery">
    <Slide label="Eins">Erste Folie</Slide>
    <Slide label="Zwei">Zweite Folie</Slide>
    <Slide label="Drei">Dritte Folie</Slide>
  </Slides>
  <Choice label="Ansicht" default="map" class="views">
    <Option value="map" label="Karte">Kartenansicht</Option>
    <Option value="list" label="Liste">Listenansicht</Option>
  </Choice>
</section>`,
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator('[data-part="track"]') })
    await expect.poll(() => composition.count()).toBe(1)
    const pointAtPart = (selector: string) =>
      pointAt(page, composition.locator(selector))
    // A real click, through the editor's canvas.
    const click = async (selector: string) => {
      const { x, y } = await pointAtPart(selector)
      await page.mouse.click(x, y)
    }
    const isSelected = () =>
      composition.evaluate((el) =>
        window.__BLOKKLI__!.app!.selection.uuids.value.includes(
          el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
        ),
      )

    // While editing, the slides are a pager: one shown at a time.
    const slides = composition.locator('[data-part="slide"]')
    await expect
      .poll(() => slides.nth(0).getAttribute('data-state'))
      .toBe('active')

    // Not selected: the first click selects the composition, as for any
    // block, and the slide stays.
    await page.evaluate(() => {
      window.__BLOKKLI__!.app!.eventBus.emit('select:host')
    })
    await expect.poll(isSelected).toBe(false)
    await click('[data-part="next"]')
    await expect.poll(isSelected).toBe(true)
    expect(await slides.nth(0).getAttribute('data-state')).toBe('active')

    // Selected: the click is the button's.
    await click('[data-part="next"]')
    await expect
      .poll(() => slides.nth(1).getAttribute('data-state'))
      .toBe('active')
    expect(await slides.nth(0).isVisible()).toBe(false)

    // Clicks in quick succession are clicks on the button, never a double
    // click on the block, which would open the composition's source.
    await page.evaluate(() => {
      window.__BLOKKLI__!.app!.eventBus.on('option:edit-complex', () => {
        document.body.dataset.testSourceOpened = 'true'
      })
    })
    const prev = await pointAtPart('[data-part="prev"]')
    await page.mouse.dblclick(prev.x, prev.y)
    await expect
      .poll(() => slides.nth(0).getAttribute('data-state'))
      .toBe('active')
    expect(
      await page.evaluate(() => document.body.dataset.testSourceOpened),
    ).toBeUndefined()

    const radios = composition.locator('[role="radio"]')
    const panels = composition.locator('[data-part="panel"]')
    await click('[role="radio"] >> nth=1')
    await expect
      .poll(() => radios.nth(1).getAttribute('aria-checked'))
      .toBe('true')
    await expect
      .poll(() => panels.nth(1).getAttribute('data-state'))
      .toBe('active')
  })

  // Last: it adds triggers at the top, before the programme's.
  test('writes a dialog and a popover: over the composition while editing, over the page in the preview', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<section class="overlays">
  <Dialog class="lightbox" label="Bild zeigen">
    <ParagraphImage key="big" />
    <p>Der See im Sommer.</p>
  </Dialog>
  <p class="note">Das <Popover class="tip" label="Sechseläuten">Frühlingsfest im April.</Popover> beginnt.</p>
</section>
<style>
.lightbox [data-part='dialog'] { display: grid; gap: 1rem; }
.tip [data-part='popover'] { display: block; }
</style>`,
      paragraphs: placedImages(mediaId, 'big'),
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator('[data-part="dialog"]') })
    await expect.poll(() => composition.count()).toBe(1)
    // The classes carry the composition's scope: lightbox-<scope>.
    const dialogTrigger = composition.locator(
      "[class^='lightbox-'] > [data-part='trigger']",
    )
    const popoverTrigger = composition.locator(
      "[class^='tip-'] > [data-part='trigger']",
    )
    const dialog = composition.locator('[data-part="dialog"]')
    const popover = composition.locator('[data-part="popover"]')
    const click = async (target: typeof dialog) => {
      const { x, y } = await pointAt(page, target)
      await page.mouse.click(x, y)
    }
    const isSelected = () =>
      composition.evaluate((el) =>
        window.__BLOKKLI__!.app!.selection.uuids.value.includes(
          el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
        ),
      )

    // Closed, though the agent's CSS gives both a display.
    expect(await dialog.isVisible()).toBe(false)
    expect(await popover.isVisible()).toBe(false)

    // Selected (the first click selecting is the slides' test), a click on
    // the trigger shows the dialog.
    await selectBlock(
      page,
      await composition.evaluate(
        (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
      ),
    )
    await expect.poll(isSelected).toBe(true)
    const height = (await composition.boundingBox())!.height
    // Where the content is in the composition: the artboard may move both.
    const content = composition.locator("[class^='overlays-']")
    const contentPlace = async () => {
      const frame = (await composition.boundingBox())!
      const box = (await content.boundingBox())!
      return {
        x: Math.round(box.x - frame.x),
        y: Math.round(box.y - frame.y),
        width: Math.round(box.width),
        height: Math.round(box.height),
      }
    }
    const place = await contentPlace()
    await click(dialogTrigger)
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    expect(
      await dialog.evaluate(
        (el) => (el as HTMLDialogElement).open && !el.matches(':modal'),
      ),
    ).toBe(true)

    // Out of the flow, framed by the composition, which grows to hold it:
    // its content stays where it was.
    expect(await dialog.evaluate((el) => getComputedStyle(el).position)).toBe(
      'fixed',
    )
    await expect
      .poll(async () => {
        const frame = (await composition.boundingBox())!
        const box = (await dialog.boundingBox())!
        return box.y >= frame.y && box.y + box.height <= frame.y + frame.height
      })
      .toBe(true)
    expect(await contentPlace()).toEqual(place)

    // Its placed image is a block with a box.
    const image = dialog.locator('[data-bkc-child="big"][data-bk-uuid]')
    await expect
      .poll(async () => (await image.boundingBox())?.height ?? 0)
      .toBeGreaterThan(0)
    expect(
      await image.evaluate(
        (el) =>
          window.__BLOKKLI__!.app!.dom.registeredBlocks.value[
            el.getAttribute('data-bk-uuid')!
          ] === el,
      ),
    ).toBe(true)

    await click(dialog.locator('[data-part="close"]'))
    await expect.poll(() => dialog.isVisible()).toBe(false)
    // Closed, the composition is as tall as before.
    await expect
      .poll(async () => (await composition.boundingBox())!.height)
      .toBe(height)

    // Opened again (by its trigger, which the selected block's toolbar may
    // cover now): a click on its text keeps it, one on the backdrop closes
    // it, as on the page.
    await dialogTrigger.evaluate((el) => (el as HTMLElement).click())
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    await click(dialog.locator('p'))
    await nextFrames(page)
    expect(await dialog.getAttribute('data-state')).toBe('open')
    expect(await isSelected()).toBe(true)
    // With a block in it selected too: the selection stays, and so does
    // the dialog.
    const big = (await image.getAttribute('data-bk-uuid'))!
    await selectBlock(page, big)
    await click(dialog.locator('p'))
    await nextFrames(page)
    expect(await dialog.getAttribute('data-state')).toBe('open')
    expect(
      await page.evaluate(() => window.__BLOKKLI__!.app!.selection.uuids.value),
    ).toEqual([big])
    // Below the dialog: the composition grows to hold it, with some room.
    const box = (await dialog.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height + 8)
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('closed')

    await click(popoverTrigger)
    await expect.poll(() => popover.isVisible()).toBe(true)
    expect(await popover.getAttribute('popover')).toBeNull()
    // At its trigger, out of the flow: below it, or above where the
    // composition has no room below, as on the page. Inside the composition.
    expect(await popover.evaluate((el) => getComputedStyle(el).position)).toBe(
      'fixed',
    )
    expect((await composition.boundingBox())!.height).toBe(height)
    const anchor = (await popoverTrigger.boundingBox())!
    const tip = (await popover.boundingBox())!
    const frame = (await composition.boundingBox())!
    expect(
      tip.y >= anchor.y + anchor.height - 1 ||
        tip.y + tip.height <= anchor.y + 1,
    ).toBe(true)
    expect(tip.y).toBeGreaterThanOrEqual(frame.y - 1)
    expect(tip.y + tip.height).toBeLessThanOrEqual(frame.y + frame.height + 1)
    await click(popoverTrigger)
    await expect.poll(() => popover.isVisible()).toBe(false)

    // The preview renders the edit state as the page does.
    const preview = await openPage(
      sandbox,
      'Anna Keller',
      `/en/blank?blokkliPreview=${seedUuid('node', 'blank')}`,
    )
    try {
      const overlays = preview
        .locator('[data-bkc]')
        .filter({ has: preview.locator('[data-part="dialog"]') })
      // The signature is checked before it renders.
      await overlays.waitFor()
      const trigger = overlays.locator(
        "[class^='lightbox-'] > [data-part='trigger']",
      )
      const modal = overlays.locator('[data-part="dialog"]')
      const isOpen = () =>
        modal.evaluate((el) => (el as HTMLDialogElement).open)
      expect(await modal.isVisible()).toBe(false)

      // The keyboard: Enter opens it, with the focus on the close button;
      // Esc closes it, and gives the focus back.
      await trigger.focus()
      await preview.keyboard.press('Enter')
      await expect
        .poll(() => modal.evaluate((el) => el.matches(':modal')))
        .toBe(true)
      expect(await modal.getAttribute('data-state')).toBe('open')
      expect(
        await preview.evaluate(() =>
          document.activeElement?.getAttribute('data-part'),
        ),
      ).toBe('close')
      await preview.keyboard.press('Escape')
      await expect.poll(isOpen).toBe(false)
      // The close event comes in a task of its own.
      await expect.poll(() => modal.getAttribute('data-state')).toBe('closed')
      expect(
        await trigger.evaluate((el) => el === document.activeElement),
      ).toBe(true)

      // A click inside its box keeps it, one on the backdrop closes it.
      // Once its image is there: the dialog grows with it.
      await trigger.click()
      await expect.poll(isOpen).toBe(true)
      await expect
        .poll(() =>
          modal
            .locator('img')
            .evaluate((img) => (img as HTMLImageElement).naturalWidth > 0),
        )
        .toBe(true)
      // Centred, despite the site's reset.
      const box = (await modal.boundingBox())!
      expect(box.x).toBeGreaterThan(8)
      expect(box.y).toBeGreaterThan(8)
      await modal.locator('p').click()
      expect(await isOpen()).toBe(true)
      await preview.mouse.click(2, 2)
      await expect.poll(isOpen).toBe(false)

      // The popover opens below its trigger, and closes on a click
      // elsewhere.
      const tip = overlays.locator("[class^='tip-'] > [data-part='trigger']")
      const tipPopover = overlays.locator('[data-part="popover"]')
      await tip.click()
      await expect
        .poll(() => tipPopover.evaluate((el) => el.matches(':popover-open')))
        .toBe(true)
      // The toggle event comes in a task of its own.
      await expect
        .poll(() => tipPopover.getAttribute('data-state'))
        .toBe('open')
      const t = (await tip.boundingBox())!
      const p = (await tipPopover.boundingBox())!
      expect(Math.abs(p.y - (t.y + t.height))).toBeLessThan(2)
      expect(Math.abs(p.x - t.x)).toBeLessThan(2)
      await overlays
        .locator("[class^='note-']")
        .click({ position: { x: 2, y: 2 } })
      await expect
        .poll(() => tipPopover.getAttribute('data-state'))
        .toBe('closed')
      expect(await tipPopover.isVisible()).toBe(false)
    } finally {
      await preview.close()
    }
  })

  test('keeps a popover without room at its trigger while editing, past the composition', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<p class="strip">Mit dem <Popover class="term" label="Festpass">Das Festbändel für alle drei Tage.</Popover> gratis.</p>
<style>
.term [data-part='popover'] { min-height: 16rem; }
</style>`,
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator("[class^='strip-']") })
    await expect.poll(() => composition.count()).toBe(1)
    const trigger = composition.locator(
      "[class^='term-'] > [data-part='trigger']",
    )
    const popover = composition.locator('[data-part="popover"]')

    // Selected first: the first click on a composition selects it.
    await selectBlock(
      page,
      await composition.evaluate(
        (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
      ),
    )
    const { x, y } = await pointAt(page, trigger)
    await page.mouse.click(x, y)
    await expect.poll(() => popover.isVisible()).toBe(true)

    // A line of text: no room above the trigger or below it. The popover
    // stays below, reaching past the composition, and leaves the trigger
    // free.
    const anchor = (await trigger.boundingBox())!
    const tip = (await popover.boundingBox())!
    const frame = (await composition.boundingBox())!
    expect(tip.height).toBeGreaterThan(frame.height)
    expect(Math.abs(tip.y - (anchor.y + anchor.height))).toBeLessThanOrEqual(1)
    expect(tip.y + tip.height).toBeGreaterThan(frame.y + frame.height)

    await page.mouse.click(x, y)
    await expect.poll(() => popover.isVisible()).toBe(false)
  })

  test('writes steps, a pointer and a slider: still while editing, live in the preview', async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<Steps class="story">
  <div class="intro">Blockingen</div>
  <div class="pics">
    <div class="pic" style="--i: 0">1850</div>
    <div class="pic" style="--i: 1">1912</div>
    <div class="pic" style="--i: 2">1987</div>
  </div>
  <ol class="moments">
    <li><Step class="moment"><h3>1850</h3><p>Die Brücke.</p></Step></li>
    <li><Step class="moment"><h3>1912</h3><p>Der Bahnhof.</p></Step></li>
    <li><Step class="moment"><h3>1987</h3><p>Das Fest.</p></Step></li>
  </ol>
</Steps>
<Pointer class="card"><p>Licht</p></Pointer>
<Range class="years" label="Jahre" min="1850" max="2025" step="25"><p>Damals</p></Range>
<style>
.intro { height: 120vh; }
.moment { min-height: 80vh; }
.pics { position: sticky; top: 0; align-self: start; }
.pic { opacity: calc(1 - min(1, max(var(--index) - var(--i), var(--i) - var(--index)))); }
.card { height: 200px; }
@editing { .pics { display: contents; } .pic { opacity: 1; } }
</style>`,
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator('[data-part="step"]') })
    await expect.poll(() => composition.count()).toBe(1)
    const property = (target: typeof composition, name: string) =>
      target.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n), name)

    // While editing, all three keep their first state: the steps too, when
    // the artboard brings the last one to the middle (it moves the page
    // with transforms, so nothing sticks there).
    const story = composition.locator("[class^='story-']")
    const steps = composition.locator('[data-part="step"]')
    expect(await property(story, '--count')).toBe('3')
    expect(await property(story, '--index')).toBe('0')
    expect(await steps.nth(0).getAttribute('data-state')).toBe('active')
    await pointAt(page, steps.nth(2))
    await nextFrames(page)
    expect(await steps.nth(2).getAttribute('data-state')).toBe('inactive')
    expect(await steps.nth(0).getAttribute('data-state')).toBe('active')
    expect(await property(story, '--index')).toBe('0')
    expect(await property(composition.locator("[class^='card-']"), '--x')).toBe(
      '0.5',
    )
    const years = composition.locator("[class^='years-']")
    expect(await years.locator('input').inputValue()).toBe('1950')
    expect(await property(years, '--value')).toBe('0.5714')
    // Its @editing rules apply here only: the visuals each in view.
    expect(
      await property(composition.locator("[class^='pics-']"), 'display'),
    ).toBe('contents')
    expect(
      await property(composition.locator("[class^='pic-']").nth(1), 'opacity'),
    ).toBe('1')

    const preview = await openPage(
      sandbox,
      'Anna Keller',
      `/en/blank?blokkliPreview=${seedUuid('node', 'blank')}`,
    )
    try {
      const live = preview
        .locator('[data-bkc]')
        .filter({ has: preview.locator('[data-part="step"]') })
      await live.waitFor()
      const liveStory = live.locator("[class^='story-']")
      const liveSteps = live.locator('[data-part="step"]')
      // Without the @editing rules: the visuals stacked, one shown.
      expect(await property(live.locator("[class^='pics-']"), 'display')).toBe(
        'block',
      )
      expect(
        await property(live.locator("[class^='pic-']").nth(1), 'opacity'),
      ).toBe('0')
      const scroll = (top: number | 'end') =>
        preview.evaluate((t) => {
          window.scrollTo({
            top: t === 'end' ? document.documentElement.scrollHeight : t,
            behavior: 'instant',
          })
        }, top)

      // The window's scroll: the step at the middle is active.
      await liveSteps.nth(1).evaluate((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
      await expect
        .poll(() => liveSteps.nth(1).getAttribute('data-state'))
        .toBe('active')
      expect(await property(liveStory, '--index')).toBe('1')
      await scroll(0)
      await expect
        .poll(() => liveSteps.nth(0).getAttribute('data-state'))
        .toBe('active')

      // A jump from above the first step to below the last changes no
      // step's intersection with the line: the scroll events catch it.
      await scroll('end')
      await expect
        .poll(() => liveSteps.nth(2).getAttribute('data-state'))
        .toBe('active')
      expect(await property(liveStory, '--index')).toBe('2')

      // The pointer's place inside the card, which stays when it leaves.
      const card = live.locator("[class^='card-']")
      await card.scrollIntoViewIfNeeded()
      const box = (await card.boundingBox())!
      await preview.mouse.move(box.x + box.width / 4, box.y + box.height / 2)
      await preview.mouse.move(
        box.x + box.width / 4,
        box.y + (box.height * 3) / 4,
      )
      await expect
        .poll(async () => Number(await property(card, '--y')))
        .toBeCloseTo(0.75, 1)
      expect(Number(await property(card, '--x'))).toBeCloseTo(0.25, 1)
      await preview.mouse.move(2, 2)
      await expect
        .poll(async () => Number(await property(card, '--y')))
        .toBeCloseTo(0.75, 1)

      // The slider: named, on its scale, one step per arrow key.
      const slider = live.locator("[class^='years-'] input")
      expect(await slider.getAttribute('aria-label')).toBe('Jahre')
      expect(await slider.inputValue()).toBe('1950')
      await slider.focus()
      await preview.keyboard.press('ArrowRight')
      await expect.poll(() => slider.inputValue()).toBe('1975')
      expect(await property(live.locator("[class^='years-']"), '--value')).toBe(
        '0.7143',
      )
    } finally {
      await preview.close()
    }
  })

  test("gives the site's look to the controls, and compares before and after", async () => {
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<section class="controls">
  <Slides class="site">
    <Slide label="Eins">Eins</Slide>
    <Slide label="Zwei">Zwei</Slide>
  </Slides>
  <Slides class="own" unstyled>
    <template #prev><Icon name="arrow-left" /></template>
    <Slide label="Drei">Drei</Slide>
    <Slide label="Vier">Vier</Slide>
  </Slides>
  <Dialog class="box" label="Öffnen"><p>Inhalt</p></Dialog>
  <Compare class="seefeld" label="Seefeld damals und heute" value="30">
    <template #before><ParagraphImage key="then" /></template>
    <template #after><ParagraphImage key="now" /></template>
    <p class="tag">Damals</p>
  </Compare>
</section>
<style>
.seefeld { aspect-ratio: 3 / 2; max-width: 40rem; overflow: hidden; }
.seefeld img { display: block; width: 100%; object-fit: cover; }
</style>`,
      paragraphs: placedImages(mediaId, 'then', 'now'),
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator('[data-part="compare"]') })
    await expect.poll(() => composition.count()).toBe(1)

    // The site's controls: marked, with the sprite's icons. The unstyled
    // carousel's are the composition's, with its slot.
    const site = composition.locator("[class^='site-']")
    const own = composition.locator("[class^='own-']")
    const prev = site.locator('[data-part="prev"]')
    expect(await prev.getAttribute('data-bkc-control')).toBe('prev')
    expect(await prev.getAttribute('aria-label')).toBe('Previous slide')
    expect(await prev.locator('svg').count()).toBe(1)
    expect(
      await site
        .locator('[data-part="dot"]')
        .first()
        .getAttribute('data-bkc-control'),
    ).toBe('dot')
    const ownPrev = own.locator('[data-part="prev"]')
    expect(await ownPrev.getAttribute('data-bkc-control')).toBeNull()
    expect(await ownPrev.locator('svg').count()).toBe(1)
    expect(await own.locator('[data-part="next"]').textContent()).toContain(
      'Next slide',
    )
    const close = composition.locator('[data-part="close"]')
    expect(await close.getAttribute('data-bkc-control')).toBe('close')
    expect(await close.locator('svg').count()).toBe(1)
    expect(
      await composition
        .locator('[data-part="dialog"]')
        .getAttribute('data-bkc-control'),
    ).toBe('dialog')

    // The sandbox's look, after the module's rules. A build minifies the
    // sandbox's CSS: `[data-bkc-control=prev]`, without the quotes.
    const order = await page.evaluate(() => {
      const styles = [...document.head.querySelectorAll('style')].map(
        (s) => s.textContent ?? '',
      )
      return {
        module: styles.findIndex((t) => t.includes('contain: layout;')),
        controls: styles.findIndex((t) =>
          /\[data-bkc-control=['"]?prev['"]?\]/.test(t),
        ),
      }
    })
    expect(order.controls).toBeGreaterThan(order.module)
    expect(order.module).toBeGreaterThan(-1)

    // While editing: as on the page, at its start. The pictures lie on top
    // of each other in the root's frame, the handle at the value.
    const seefeld = composition.locator("[class^='seefeld-']")
    expect(
      await seefeld.evaluate((el) =>
        getComputedStyle(el).getPropertyValue('--value'),
      ),
    ).toBe('0.3')
    const seefeldBox = (await seefeld.boundingBox())!
    expect(
      Math.abs(seefeldBox.height - (seefeldBox.width * 2) / 3),
    ).toBeLessThan(2)
    for (const side of ['before', 'after']) {
      const box = (await seefeld
        .locator(`[data-part="${side}"]`)
        .boundingBox())!
      expect(Math.abs(box.x - seefeldBox.x)).toBeLessThan(2)
      expect(Math.abs(box.width - seefeldBox.width)).toBeLessThan(2)
    }
    const lineBox = (await seefeld.locator('[data-part="line"]').boundingBox())!
    expect(
      Math.abs(
        lineBox.x + lineBox.width / 2 - seefeldBox.x - seefeldBox.width * 0.3,
      ),
    ).toBeLessThan(2)
    // The caption, without CSS of its own: on the pictures, at the start, as
    // wide as its text.
    const tagBox = (await seefeld.locator("[class^='tag-']").boundingBox())!
    expect(Math.abs(tagBox.x - seefeldBox.x)).toBeLessThan(2)
    expect(tagBox.y).toBeLessThan(seefeldBox.y + seefeldBox.height / 4)
    expect(tagBox.width).toBeLessThan(seefeldBox.width / 2)

    const preview = await openPage(
      sandbox,
      'Anna Keller',
      `/en/blank?blokkliPreview=${seedUuid('node', 'blank')}`,
    )
    try {
      const live = preview
        .locator('[data-bkc]')
        .filter({ has: preview.locator('[data-part="compare"]') })
      await live.waitFor()
      const root = live.locator("[class^='seefeld-']")
      const input = root.locator('[data-part="input"]')
      const knob = root.locator('[data-part="knob"]')
      const line = root.locator('[data-part="line"]')
      const value = async () =>
        Number(
          await root.evaluate((el) =>
            getComputedStyle(el).getPropertyValue('--value'),
          ),
        )
      await root.scrollIntoViewIfNeeded()
      expect(await value()).toBeCloseTo(0.3, 2)
      expect(await input.getAttribute('aria-valuetext')).toBe('30%')
      expect(await knob.locator('svg').count()).toBe(1)

      const press = async (fraction: number) => {
        const box = (await root.boundingBox())!
        await preview.mouse.move(
          box.x + box.width * fraction,
          box.y + box.height / 2,
        )
        await preview.mouse.down()
        await preview.mouse.up()
      }
      const inside = async () => {
        const r = (await root.boundingBox())!
        const k = (await knob.boundingBox())!
        return k.x >= r.x - 0.5 && k.x + k.width <= r.x + r.width + 0.5
      }

      // At the edges the value reaches its end, and the knob stays inside.
      await press(0.002)
      await expect.poll(value).toBeLessThan(0.02)
      expect(await inside()).toBe(true)
      // The after picture now covers the caption's place: the caption lies
      // above it.
      expect(
        await root.locator("[class^='tag-']").evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        }),
      ).toBe(true)
      await press(0.998)
      await expect.poll(value).toBeGreaterThan(0.98)
      expect(await inside()).toBe(true)

      // The line's centre is at the value.
      await press(0.5)
      await expect.poll(value).toBeCloseTo(0.5, 1)
      const r = (await root.boundingBox())!
      const l = (await line.boundingBox())!
      expect(
        Math.abs(l.x + l.width / 2 - (r.x + r.width * (await value()))),
      ).toBeLessThan(1.5)

      // The keyboard, through the native slider, with the knob's focus ring.
      await input.focus()
      await preview.keyboard.press('Home')
      await preview.keyboard.press('ArrowRight')
      await expect.poll(value).toBeCloseTo(0.01, 3)
      expect(await input.getAttribute('aria-valuetext')).toBe('1%')
      expect(
        await knob.evaluate((el) => getComputedStyle(el).outlineStyle),
      ).toBe('solid')

      // Right to left, the start is on the right.
      await root.evaluate((el) => el.setAttribute('dir', 'rtl'))
      await press(0.998)
      await expect.poll(value).toBeLessThan(0.02)
    } finally {
      await preview.close()
    }
  })

  test("counts down in the site's time zone, and shows its end", async () => {
    // Three days ahead, to the minute, as Zurich's clocks read it.
    const target = Math.floor((Date.now() + 3 * 86_400_000) / 60_000) * 60_000
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Zurich',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(target)
        .map((p) => [p.type, p.value]),
    )
    const local = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
    const inAnHour = new Date(Date.now() + 3_600_000).toISOString().slice(0, 16)

    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<section>
  <p>Noch <Countdown class="fest" to="${local}" smallest="minutes" /> bis zum Fest</p>
  <Countdown class="clock" to="${inAnHour}Z" labels="none" />
  <Countdown class="done" to="2020-01-01"><template #ended>Das Fest läuft!</template></Countdown>
</section>`,
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator('[data-part="countdown"]') })
    await expect.poll(() => composition.count()).toBe(1)

    // Read in Zurich: three days left, give or take the write.
    const fest = composition.locator("[class^='fest-']")
    await expect.poll(() => fest.getAttribute('data-state')).toBe('running')
    expect(await fest.getAttribute('role')).toBe('timer')
    expect(await fest.evaluate((el) => getComputedStyle(el).visibility)).toBe(
      'visible',
    )
    const minutes = await fest.evaluate((el) => {
      const style = getComputedStyle(el)
      const n = (name: string) => Number(style.getPropertyValue(name))
      return n('--days') * 1440 + n('--hours') * 60 + n('--minutes')
    })
    expect(Math.abs(minutes - 3 * 1440)).toBeLessThanOrEqual(3)
    expect(
      await fest.locator('[data-part="days"] [data-part="unit"]').textContent(),
    ).toBe('days')
    expect(await fest.locator('[data-part="seconds"]').count()).toBe(0)

    // A clock: two digits to see, the units to hear; leading zeros marked.
    const clock = composition.locator("[class^='clock-']")
    await expect.poll(() => clock.getAttribute('data-state')).toBe('running')
    const number = clock.locator('[data-part="number"]')
    const numbers = await number.allTextContents()
    expect(numbers).toHaveLength(4)
    for (const n of numbers) expect(n).toMatch(/^\d{2}$/)
    expect(await number.first().getAttribute('aria-hidden')).toBe('true')
    expect(
      await clock.locator('[data-part="days"]').getAttribute('data-state'),
    ).toBe('zero')
    const spoken = clock.locator('[data-part="minutes"] [data-bkc-spoken]')
    expect(await spoken.textContent()).toMatch(/^\d+ minutes?$/)
    expect((await spoken.boundingBox())!.width).toBeLessThanOrEqual(1)
    const seconds = clock.locator('[data-part="seconds"] [data-part="number"]')
    const first = await seconds.textContent()
    await expect
      .poll(() => seconds.textContent(), { timeout: 2500 })
      .not.toBe(first)

    // Its moment has passed: the end, instead of the units.
    const done = composition.locator("[class^='done-']")
    await expect.poll(() => done.getAttribute('data-state')).toBe('ended')
    expect(await done.textContent()).toContain('Das Fest läuft!')
    expect(await done.locator('[data-part="days"]').count()).toBe(0)
  })

  test('shows a hidden placed paragraph selected elsewhere: its tab, slide, dialog, step, covered side or value', async () => {
    const image = (key: string) => `<ParagraphImage key="${key}" />`
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<section class="hidden-blocks">
  <Tabs default="a" class="tabs">
    <Tab value="a" label="A"><p>Erster Tab</p></Tab>
    <Tab value="b" label="B">${image('in-tab')}</Tab>
  </Tabs>
  <Slides class="slides">
    <Slide label="Eins">Erste Folie</Slide>
    <Slide label="Zwei">${image('in-slide')}</Slide>
  </Slides>
  <Dialog class="box" label="Öffnen">${image('in-dialog')}</Dialog>
  <Steps class="steps">
    <div class="pic" style="--i: 0">${image('visual-0')}</div>
    <div class="pic" style="--i: 1">${image('visual-1')}</div>
    <Step class="step">Eins</Step>
    <Step class="step">Zwei</Step>
  </Steps>
  <Compare class="shore" label="Damals und heute" value="0">
    <template #before>${image('then')}</template>
    <template #after>${image('now')}</template>
  </Compare>
  <Range class="eras" label="Jahr" min="1850" max="2025" step="25" value="1850">
    <div class="era" style="--v: 0">${image('era-1850')}</div>
    <div class="era" style="--v: 0.5714">${image('era-1950')}</div>
  </Range>
</section>
<style>
.era { opacity: calc(1 - min(1, max(var(--value) - var(--v), var(--v) - var(--value)) * 4)); }
</style>`,
      paragraphs: placedImages(
        mediaId,
        'in-tab',
        'in-slide',
        'in-dialog',
        'visual-0',
        'visual-1',
        'then',
        'now',
        'era-1850',
        'era-1950',
      ),
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator("[class^='hidden-blocks-']") })
    await expect.poll(() => composition.count()).toBe(1)
    const uuidOf = async (key: string) => {
      const child = composition.locator(`[data-bkc-child="${key}"]`)
      await expect.poll(() => child.getAttribute('data-bk-uuid')).toBeTruthy()
      return (await child.getAttribute('data-bk-uuid'))!
    }
    // As the structure panel does: select, then scroll it into view.
    const selectElsewhere = async (key: string) => {
      const uuid = await uuidOf(key)
      await selectBlock(page, uuid)
      await page.evaluate((uuid) => {
        window.__BLOKKLI__!.app!.eventBus.emit('scrollIntoView', { uuid })
      }, uuid)
      return uuid
    }

    const panels = composition.locator('[data-part="panel"]')
    const tabImage = composition.locator('[data-bkc-child="in-tab"]')
    expect(await panels.nth(1).getAttribute('data-state')).toBe('inactive')
    expect(await tabImage.isVisible()).toBe(false)
    await selectElsewhere('in-tab')
    await expect
      .poll(() => panels.nth(1).getAttribute('data-state'))
      .toBe('active')
    // Its own box: the editor's has a minimum size, hidden or not.
    await expect.poll(() => tabImage.isVisible()).toBe(true)

    const slides = composition.locator('[data-part="slide"]')
    await selectElsewhere('in-slide')
    await expect
      .poll(() => slides.nth(1).getAttribute('data-state'))
      .toBe('active')

    const dialog = composition.locator('[data-part="dialog"]')
    expect(await dialog.getAttribute('data-state')).toBe('closed')
    await selectElsewhere('in-dialog')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    // Open while a block in it is selected: selecting the composition, which
    // holds it but is outside it, closes it.
    await selectBlock(
      page,
      await composition.evaluate(
        (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
      ),
    )
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('closed')

    // A visual outside the steps: the step its --i names.
    const steps = composition.locator("[class^='steps-']")
    const index = () =>
      steps.evaluate((el) =>
        (el as HTMLElement).style.getPropertyValue('--index'),
      )
    expect(await index()).toBe('0')
    await selectElsewhere('visual-1')
    await expect.poll(index).toBe('1')
    expect(
      await composition
        .locator("[class^='step-']")
        .nth(1)
        .getAttribute('data-state'),
    ).toBe('active')

    // It starts with the after whole: the before, covered, brings back a
    // split, and a picture in view keeps the handle where it is.
    const shore = composition.locator("[class^='shore-']")
    const value = () =>
      shore.evaluate((el) =>
        (el as HTMLElement).style.getPropertyValue('--value'),
      )
    expect(await value()).toBe('0')
    await selectElsewhere('now')
    await nextFrames(page)
    expect(await value()).toBe('0')
    await selectElsewhere('then')
    await expect.poll(value).toBe('0.5')
    await selectElsewhere('now')
    await nextFrames(page)
    expect(await value()).toBe('0.5')

    // A picture faded out at the slider's start: the value its --v names.
    const eras = composition.locator("[class^='eras-']")
    const later = composition.locator("[class^='era-']").nth(1)
    const opacity = () =>
      later.evaluate((el) => Number(getComputedStyle(el).opacity))
    expect(await opacity()).toBe(0)
    await selectElsewhere('era-1950')
    await expect
      .poll(() =>
        eras.evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue('--value'),
        ),
      )
      .toBe('0.5714')
    expect(
      await eras
        .locator('[data-part="input"]')
        .evaluate((el) => (el as HTMLInputElement).value),
    ).toBe('1950')
    expect(await opacity()).toBe(1)

    // The tab stays when the selection moves on, and its trigger still
    // switches it: only a new selection shows a block.
    expect(await panels.nth(1).getAttribute('data-state')).toBe('active')
    await composition
      .locator('[data-part="trigger"]')
      .nth(0)
      .evaluate((el) => (el as HTMLElement).click())
    await expect
      .poll(() => panels.nth(0).getAttribute('data-state'))
      .toBe('active')
  })

  test('picks the block that is seen: either side of Compare, for a click and a drop, not the one under an open dialog', async () => {
    const image = (key: string) => `<ParagraphImage key="${key}" />`
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'start',
      source: `<section class="seen">
  <Compare class="shore" label="Damals und heute">
    <template #before>${image('then')}</template>
    <template #after>${image('now')}</template>
  </Compare>
  <Dialog class="box" label="Öffnen"><p class="note">Nur Text</p></Dialog>
  <ParagraphImage key="under" class="under" />
</section>
<style>
.under { display: block; height: 600px; }
.shore { width: 300px; }
</style>`,
      paragraphs: placedImages(mediaId, 'then', 'now', 'under'),
    })
    expect(result).toMatchObject({ success: true })

    const composition = page
      .locator('[data-bkc]')
      .filter({ has: page.locator("[class^='seen-']") })
    await expect.poll(() => composition.count()).toBe(1)
    const compositionUuid = await composition.evaluate(
      (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
    )
    const uuidOf = async (key: string) => {
      const child = composition.locator(`[data-bkc-child="${key}"]`)
      await expect.poll(() => child.getAttribute('data-bk-uuid')).toBeTruthy()
      return (await child.getAttribute('data-bk-uuid'))!
    }
    const selected = () =>
      page.evaluate(() => window.__BLOKKLI__!.app!.selection.uuids.value[0])
    const clickAt = async (target: Locator) => {
      const { x, y } = await pointAt(page, target)
      await page.mouse.click(x, y)
    }

    // Compare: both pictures fill its box, the after clipped at the handle,
    // in the middle. A click picks the side in view, and the split stays, so
    // the other side can be clicked next.
    const shore = composition.locator("[class^='shore-']")
    const now = await uuidOf('now')
    const then = await uuidOf('then')
    await pointAt(page, shore)
    for (const [f, side] of [
      [0.25, then],
      [0.75, now],
      [0.25, then],
    ] as const) {
      const box = (await shore.boundingBox())!
      await page.mouse.click(box.x + box.width * f, box.y + box.height / 2)
      await expect.poll(selected).toBe(side)
    }
    expect(
      await shore.evaluate((el) =>
        (el as HTMLElement).style.getPropertyValue('--value'),
      ),
    ).toBe('0.5')

    // A media dragged onto a side replaces the picture in view there, not
    // the one under it.
    const hills = await mediaLibraryItem(page, 'The hills')
    const src = (key: string) =>
      composition.locator(`[data-bkc-child="${key}"] img`).getAttribute('src')
    for (const [f, key, other] of [
      [0.25, 'then', 'now'],
      [0.75, 'now', 'then'],
    ] as const) {
      const before = await src(key)
      const untouched = await src(other)
      await pointerToCenter(page)
      // The drop's distance is measured from a press on the canvas.
      await page.mouse.down()
      try {
        await startDrag(page, hills)
        // Read with the drag's copy in the overlay: the box is the page's.
        await page
          .locator('[data-test="dragging-overlay-copy"]')
          .waitFor({ state: 'attached' })
        const box = (await shore.boundingBox())!
        await page.mouse.move(box.x + box.width * f, box.y + box.height / 2, {
          steps: 12,
        })
        // The editor ignores a drop in the first 200ms of a drag.
        await page.waitForTimeout(250)
      } finally {
        await page.mouse.up()
      }
      await expect
        .poll(async () =>
          (await dropLanguages(page).isVisible())
            ? 'asked'
            : (await src(key)) !== before,
        )
        .not.toBe(false)
      if (await dropLanguages(page).isVisible()) {
        await answerDropLanguages(page, 'all')
      }
      await expect.poll(() => src(key)).not.toBe(before)
      expect(await src(other)).toBe(untouched)
    }

    // An open dialog over the image: a click on its text keeps the
    // selection, and doesn't pick the image under it.
    const dialog = composition.locator('[data-part="dialog"]')
    await selectBlock(page, compositionUuid)
    await clickAt(
      composition.locator("[class^='box-'] > [data-part='trigger']"),
    )
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    const note = dialog.locator("[class^='note-']")
    const point = await pointAt(page, note)
    const under = await uuidOf('under')
    const underRect = (await blockViewportRect(page, under))!
    expect(
      point.x > underRect.x &&
        point.x < underRect.x + underRect.width &&
        point.y > underRect.y &&
        point.y < underRect.y + underRect.height,
    ).toBe(true)
    await page.mouse.click(point.x, point.y)
    await expect.poll(selected).toBe(compositionUuid)
    expect(await selected()).not.toBe(under)
  })

  test("keeps the site's classes as written, so the site's CSS styles them", async () => {
    // The sandbox's tokens list `button` and its modifier `is-secondary`.
    const result = await runAgentTool(page, 'create_composition', {
      parent,
      position: 'end',
      source: `<div class="actions">
  <ParagraphLink key="site-button" class="button" />
</div>
<style>
.actions .button { margin-top: var(--space-sm); }
</style>`,
      paragraphs: placedLink('site-button', 'internal:/en', 'Find a spot'),
    })
    expect(result).toMatchObject({ success: true })

    const link = page.locator('[data-bkc-child="site-button"][data-bk-uuid]')
    await expect.poll(() => link.count()).toBe(1)
    const style = (property: 'minHeight' | 'marginTop' | 'backgroundColor') =>
      link.evaluate((el, p) => getComputedStyle(el)[p], property)
    // While editing, the editor adds a class of its own beside it.
    expect(await link.evaluate((el) => [...el.classList])).toContain('button')
    // The site's rule (at least 48px high) and the composition's.
    expect(await style('minHeight')).toBe('48px')
    expect(await style('marginTop')).not.toBe('0px')

    const uuid = await link.evaluate(
      (el) =>
        el
          .closest('[data-bkc]')!
          .closest('[data-bk-uuid]')!
          .getAttribute('data-bk-uuid')!,
    )
    const html = await runAgentTool(page, 'get_composition_html', { uuid })
    expect(html.children[0]!.html).toContain('class="button"')

    const solid = await style('backgroundColor')
    const edited = await runAgentTool(page, 'edit_composition', {
      uuid,
      edits: [
        {
          old_string: 'class="button"',
          new_string: 'class="button is-secondary"',
        },
      ],
    })
    expect(edited).toMatchObject({ success: true })
    await expect
      .poll(() => link.evaluate((el) => [...el.classList]))
      .toContain('is-secondary')
    // Outlined: transparent, where the solid one was red.
    expect(await style('backgroundColor')).toBe('rgba(0, 0, 0, 0)')
    expect(solid).not.toBe('rgba(0, 0, 0, 0)')
  })
})
