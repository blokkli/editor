import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../../support/session'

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
      // Where to click a button for real, through the editor's canvas, once
      // the artboard shows it.
      const pointAt = async (selector: string) => {
        const target = composition.locator(selector)
        // Centre its rectangle, in the artboard's coordinates, in the
        // viewport.
        await target.evaluate((el) => {
          const app = window.__BLOKKLI__!.app!
          const r = el.getBoundingClientRect()
          const scale = app.ui.artboardScale.value
          app.eventBus.emit('scrollIntoView', {
            rect: {
              ...app.ui.toArtboardCoords({ x: r.x, y: r.y }),
              width: r.width / scale,
              height: r.height / scale,
            },
            immediate: true,
          })
        })
        const height = page.viewportSize()!.height
        await expect
          .poll(async () => {
            const box = await target.boundingBox()
            return !!box && box.y > 0 && box.y + box.height < height
          })
          .toBe(true)
        const box = (await target.boundingBox())!
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }
      const click = async (selector: string) => {
        const { x, y } = await pointAt(selector)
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
      const prev = await pointAt('[data-part="prev"]')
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
  },
)
