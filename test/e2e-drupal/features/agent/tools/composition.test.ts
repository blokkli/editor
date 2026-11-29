import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { nextFrames, pointAt, selectBlock } from '../../../support/blocks'
import { runAgentTool } from '../../../support/agent'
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
 *
 * Skipped on GitHub: its runners have no key to sign compositions yet, so the
 * compile route answers 503 there (phase 6 of plans/composition).
 */
describe.skipIf(process.env.GITHUB_ACTIONS === 'true')(
  'agent: compositions',
  async () => {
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
  <ParagraphImage key="hero" class="photo" media="${mediaId}" :image-style="{ ratio: '4/3' }" />
  <p class="lead">Swim in the lake: <ParagraphLink key="cta" class="cta" link="internal:/en">Find a spot</ParagraphLink></p>
</section>
<style>
.intro { display: grid; gap: var(--space-md); }
.cta { font-weight: 700; }
</style>`,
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

    test('reads the source with the values, and edits it keeping the paragraphs', async () => {
      const composition = page.locator('[data-bkc]').first()
      const uuid = await composition.evaluate(
        (el) => el.closest('[data-bk-uuid]')!.getAttribute('data-bk-uuid')!,
      )
      const childUuid = (key: string) =>
        composition
          .locator(`[data-bkc-child="${key}"]`)
          .getAttribute('data-bk-uuid')
      const before = [await childUuid('hero'), await childUuid('cta')]

      // The values come with the edit state: the stored source has none.
      const read = await runAgentTool(page, 'get_composition', { uuid })
      expect(read.source).toContain(`media="${mediaId}"`)
      expect(read.source).toContain(
        'link="internal:/en">Find a spot</ParagraphLink>',
      )

      const result = await runAgentTool(page, 'edit_composition', {
        uuid,
        old_string: 'class="cta"',
        new_string: 'class="cta big"',
      })
      expect(result).toMatchObject({ success: true })
      await expect
        .poll(() =>
          composition.locator('[data-bkc-child="cta"]').getAttribute('class'),
        )
        .toContain('big')
      expect([await childUuid('hero'), await childUuid('cta')]).toEqual(before)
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
      const mitmachen = fixture('mitmachen')
        .replace(/media="32\d"/g, `media="${mediaId}"`)
        .replace(/link="entity:node\/5\d"/g, 'link="internal:/en"')
      for (const source of [mitmachen, fixture('chronik')]) {
        const result = await runAgentTool(page, 'create_composition', {
          parent,
          position: 'end',
          source,
        })
        expect(result).toMatchObject({ success: true })
      }
      await expect
        .poll(() => page.locator('[data-bkc]').count())
        .toBe(before + 2)
      await expect
        .poll(() =>
          page.locator('[data-bkc] [data-bkc-child][data-bk-uuid]').count(),
        )
        // The first test's two, and "Mitmachen"'s three images and links.
        .toBe(2 + 6)
    })

    test('writes the hero and the programme, whose mechanics work while editing', async () => {
      const hero = fixture('hero').replace(
        /media="31\d"/g,
        `media="${mediaId}"`,
      )
      // Seeded media have no fixed ids.
      const programme = fixture('programme').replace(
        'link="entity:media/405"',
        'link="internal:/en"',
      )
      for (const source of [hero, programme]) {
        const result = await runAgentTool(page, 'create_composition', {
          parent,
          position: 'end',
          source,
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
    test('writes a dialog and a popover: inline while editing, over the page in the preview', async () => {
      const result = await runAgentTool(page, 'create_composition', {
        parent,
        position: 'start',
        source: `<section class="overlays">
  <Dialog class="lightbox" label="Bild zeigen">
    <ParagraphImage key="big" media="${mediaId}" />
    <p>Der See im Sommer.</p>
  </Dialog>
  <p class="note">Das <Popover class="tip" label="Sechseläuten">Frühlingsfest im April.</Popover> beginnt.</p>
</section>
<style>
.lightbox [data-part='dialog'] { display: grid; gap: 1rem; }
.tip [data-part='popover'] { display: block; }
</style>`,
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
      await click(dialogTrigger)
      await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
      expect(
        await dialog.evaluate(
          (el) => (el as HTMLDialogElement).open && !el.matches(':modal'),
        ),
      ).toBe(true)

      // Inline, its placed image is a block with a box.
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

      await click(popoverTrigger)
      await expect.poll(() => popover.isVisible()).toBe(true)
      expect(await popover.getAttribute('popover')).toBeNull()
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
</style>`,
      })
      expect(result).toMatchObject({ success: true })

      const composition = page
        .locator('[data-bkc]')
        .filter({ has: page.locator('[data-part="step"]') })
      await expect.poll(() => composition.count()).toBe(1)
      const property = (target: typeof composition, name: string) =>
        target.evaluate(
          (el, n) => getComputedStyle(el).getPropertyValue(n),
          name,
        )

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
      expect(
        await property(composition.locator("[class^='card-']"), '--x'),
      ).toBe('0.5')
      const years = composition.locator("[class^='years-']")
      expect(await years.locator('input').inputValue()).toBe('1950')
      expect(await property(years, '--value')).toBe('0.5714')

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
        expect(
          await property(live.locator("[class^='years-']"), '--value'),
        ).toBe('0.7143')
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
    <template #before><ParagraphImage key="then" media="${mediaId}" /></template>
    <template #after><ParagraphImage key="now" media="${mediaId}" /></template>
    <p class="tag">Damals</p>
  </Compare>
</section>
<style>
.seefeld { aspect-ratio: 3 / 2; max-width: 40rem; overflow: hidden; }
.seefeld img { display: block; width: 100%; object-fit: cover; }
</style>`,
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

      // The sandbox's look, after the module's rules.
      const order = await page.evaluate(() => {
        const styles = [...document.head.querySelectorAll('style')].map(
          (s) => s.textContent ?? '',
        )
        return {
          module: styles.findIndex((t) => t.includes('contain: layout paint')),
          controls: styles.findIndex((t) =>
            t.includes("[data-bkc-control='prev']"),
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
      const lineBox = (await seefeld
        .locator('[data-part="line"]')
        .boundingBox())!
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
      const inAnHour = new Date(Date.now() + 3_600_000)
        .toISOString()
        .slice(0, 16)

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
        await fest
          .locator('[data-part="days"] [data-part="unit"]')
          .textContent(),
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
      const seconds = clock.locator(
        '[data-part="seconds"] [data-part="number"]',
      )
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
  },
)
