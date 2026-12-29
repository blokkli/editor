import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { agentToolImages, runAgentTool } from '../../../support/agent'
import { blockCount } from '../../../support/blocks'
import { placedLink } from '../../../support/composition'
import { openSidebar } from '../../../support/sidebar'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
  withApp,
} from '../../../support/session'

// The page "Long" (content/nodes/long.yml): a title, ten times the same text
// and a last one. On a phone and on a desktop it's taller than one window
// and shorter than two.
const LONG_TITLE = seedUuid('paragraph', 'long-title')
const LONG_LAST = seedUuid('paragraph', 'long-last-text')

// The page "Seeded composition": a composition that places an image and a
// link.
const COMPOSITION = seedUuid('paragraph', 'seeded-composition')
const PICTURE = seedUuid('paragraph', 'seeded-picture')
const MORE = seedUuid('paragraph', 'seeded-more')

// The page "Blocks".
const FIRST_TITLE = seedUuid('paragraph', 'first-title')

const PHONE = { width: 390, height: 844 }
const TABLET = { width: 768, height: 1024 }
const DESKTOP = { width: 1280, height: 900 }

/** Between two screens of a picture, in px. */
const GUTTER = 12

type Params = {
  devices: ('phone' | 'tablet' | 'desktop')[]
  paragraph?: string
  screens?: number
  skip?: number
}

type Outcome = {
  /** The result's text. Empty when the tool refused. */
  text: string
  error?: string
  denied?: boolean
  images: Awaited<ReturnType<typeof agentToolImages>>
}

async function shoot(page: Page, params: Params): Promise<Outcome> {
  const result = (await runAgentTool(page, 'take_screenshot', params)) as {
    screenshots?: string
    error?: string
    denied?: boolean
  }
  return {
    text: result.screenshots ?? '',
    error: result.error,
    denied: result.denied,
    images: await agentToolImages(page),
  }
}

const sizes = (outcome: Outcome) =>
  outcome.images.map(({ width, height }) => ({ width, height }))

/** The part of a result's text about one of its pictures. */
function part(outcome: Outcome, picture: number): string {
  return outcome.text.split('\n\n')[picture - 1] ?? ''
}

/** How tall the text says the page is, in px. */
function pageHeight(text: string): number {
  return Number(/the page is (\d+) px tall/.exec(text)?.[1])
}

/** Where the text says a paragraph is in a screen: its line's numbers. */
function placeOf(
  text: string,
  uuid: string,
): { top: number; bottom: number; left: number; right: number } | null {
  const match = new RegExp(
    `${uuid}[^:\\n]*: y (\\d+) to (\\d+), x (\\d+) to (\\d+)`,
  ).exec(text)
  if (!match) return null
  const [top, bottom, left, right] = match.slice(1).map(Number)
  return { top: top!, bottom: bottom!, left: left!, right: right! }
}

/** Whether a picture shows something: not one flat colour. */
const showsSomething = (image: Outcome['images'][number]) =>
  new Set(image.cells).size > 1

/**
 * The `take_screenshot` tool: pictures of the page as visitors see it, with a
 * text that says what is where. It loads the page's preview in a frame and
 * draws the frame's window, at the size of a device.
 *
 * The specs check the text and the pictures' sizes, and that a picture isn't
 * blank. What a picture shows is for a person to look at (and for the model).
 */
describe('agent: take_screenshot', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let long: Page
  let composition: Page
  let empty: Page
  let dense: Page
  let reviewer: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    const emptyPath = editorPath('/en/empty', 'empty')
    ;[long, composition, empty, dense, reviewer] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/long', 'long')),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/seeded-composition', 'seeded-composition'),
      ),
      openEditor(sandbox, 'Anna Keller', emptyPath),
      // The same page in a browser of its own, on a screen with two device
      // pixels to a CSS pixel.
      openEditor(sandbox, 'Anna Keller', emptyPath, { deviceScaleFactor: 2 }),
      // He may not edit: his editor only reads.
      openEditor(sandbox, 'Marc Brunner', BLOCKS_EDITOR_PATH),
    ])
    await Promise.all(
      [long, composition, empty, dense, reviewer].map((page) =>
        openSidebar(page, 'test-cases'),
      ),
    )
  })

  afterAll(async () => {
    await Promise.all(
      [long, composition, empty, dense, reviewer].map((page) => page?.close()),
    )
  })

  describe('of a page', () => {
    test('takes the top of the page in the window of a device', async () => {
      const outcome = await shoot(long, { devices: ['phone'] })

      expect(outcome.error).toBeUndefined()
      expect(sizes(outcome)).toEqual([PHONE])
      expect(showsSomething(outcome.images[0]!)).toBe(true)

      const height = pageHeight(outcome.text)
      expect(height).toBeGreaterThan(PHONE.height)
      expect(height).toBeLessThan(2 * PHONE.height)
      expect(outcome.text).toContain(
        `Picture 1: phone, a window of 390 × 844 px. Screen 1. At this width the page is ${height} px tall: 2 screens from its top.`,
      )
      expect(outcome.text).toContain('Screen 1 (page scrolled to 0 px), its')

      // The title, as wide as the window lets it be.
      expect(outcome.text).toContain(`  - title ${LONG_TITLE}: y `)
      const title = placeOf(outcome.text, LONG_TITLE)!
      expect(title.top).toBeGreaterThan(0)
      expect(title.bottom).toBeLessThan(PHONE.height)
      expect(title.left).toBeGreaterThan(0)
      expect(title.right).toBeLessThan(PHONE.width)
      // The last text is below the window.
      expect(placeOf(outcome.text, LONG_LAST)).toBeNull()
    })

    test('takes a picture for each device, in their order', async () => {
      const outcome = await shoot(long, { devices: ['desktop', 'phone'] })

      expect(sizes(outcome)).toEqual([DESKTOP, PHONE])
      expect(part(outcome, 1)).toContain(
        'Picture 1: desktop, a window of 1280 × 900 px. Screen 1.',
      )
      expect(part(outcome, 2)).toContain(
        'Picture 2: phone, a window of 390 × 844 px. Screen 1.',
      )
      // The page's layout at each width: beside the page's aside on the
      // desktop, below it on the phone.
      expect(placeOf(part(outcome, 1), LONG_TITLE)!.left).toBeGreaterThan(
        PHONE.width,
      )
      expect(placeOf(part(outcome, 2), LONG_TITLE)!.left).toBeLessThan(40)
      // Each is named for the user by its window.
      expect(outcome.images.map((image) => image.name)).toEqual([
        'Screenshot (1280 × 900)',
        'Screenshot (390 × 844)',
      ])
    })

    test('puts several screens side by side, as many as the page has', async () => {
      const outcome = await shoot(long, { devices: ['phone'], screens: 3 })

      // Two screens and what separates them: the page ends in the second.
      expect(sizes(outcome)).toEqual([
        { width: 2 * PHONE.width + GUTTER, height: PHONE.height },
      ])
      const height = pageHeight(outcome.text)
      const scrolled = height - PHONE.height
      expect(outcome.text).toContain('Screens 1 to 2, side by side')
      expect(outcome.text).toContain(
        'Screen 1 (page scrolled to 0 px; on the picture from x 0), its',
      )
      expect(outcome.text).toContain(
        `Screen 2 (page scrolled to ${scrolled} px; on the picture from x ${PHONE.width + GUTTER}; the page ends in it, so its upper ${PHONE.height - scrolled} px show again what screen 1 ends with), its`,
      )
      expect(outcome.text).not.toContain('Screen 3')

      // Each screen has its own paragraphs: the title is in the first only,
      // the last text in the second only.
      const [first, second] = outcome.text.split('Screen 2 (')
      expect(placeOf(first!, LONG_TITLE)).not.toBeNull()
      expect(placeOf(first!, LONG_LAST)).toBeNull()
      expect(placeOf(second!, LONG_TITLE)).toBeNull()
      expect(placeOf(second!, LONG_LAST)).not.toBeNull()
    })

    test('starts further down the page with skip', async () => {
      const outcome = await shoot(long, { devices: ['phone'], skip: 1 })

      expect(sizes(outcome)).toEqual([PHONE])
      const height = pageHeight(outcome.text)
      const scrolled = height - PHONE.height
      expect(outcome.text).toContain('Screen 2. At this width')
      expect(outcome.text).toContain(
        `Screen 2 (page scrolled to ${scrolled} px; the page ends in it, so its upper ${PHONE.height - scrolled} px show again what screen 1 ends with), its`,
      )
      expect(placeOf(outcome.text, LONG_LAST)).not.toBeNull()
      expect(placeOf(outcome.text, LONG_TITLE)).toBeNull()
    })

    test('says where the page ends when skip goes past it', async () => {
      const outcome = await shoot(long, { devices: ['phone'], skip: 9 })

      expect(outcome.error).toMatch(
        /^The page ends before that: at this width it is \d+ px tall, 2 screens\.$/,
      )
      expect(outcome.images).toEqual([])
    })

    // The page is one window tall on a phone and more on a desktop.
    test('takes the picture of the device that has one, and says why another has none', async () => {
      const outcome = await shoot(composition, {
        devices: ['phone', 'desktop'],
        skip: 1,
      })

      expect(outcome.error).toBeUndefined()
      expect(sizes(outcome)).toEqual([DESKTOP])
      const parts = outcome.text.split('\n\n')
      expect(parts).toHaveLength(2)
      expect(parts[0]).toContain('Picture 1: desktop, a window of 1280 × 900')
      expect(parts[0]).toContain('Screen 2. At this width')
      expect(parts[1]).toMatch(
        /^No picture on a phone: The page ends before that: at this width it is \d+ px tall, 1 screen\.$/,
      )
    })

    test('says for each device where the page ends when none has a picture', async () => {
      const outcome = await shoot(long, {
        devices: ['phone', 'desktop'],
        skip: 9,
      })

      expect(outcome.error).toMatch(
        /^On a phone: The page ends before that: at this width it is \d+ px tall, 2 screens\. On a desktop: The page ends before that: at this width it is \d+ px tall, 2 screens\.$/,
      )
      expect(outcome.images).toEqual([])
    })
  })

  describe('of a paragraph', () => {
    test('scrolls to it and leaves some of the page above it', async () => {
      // The third text: far enough from the page's end to be scrolled to.
      const third = (await long
        .locator('[data-bk-uuid]')
        .nth(3)
        .getAttribute('data-bk-uuid'))!
      const outcome = await shoot(long, {
        devices: ['phone', 'desktop'],
        paragraph: third,
      })

      expect(sizes(outcome)).toEqual([PHONE, DESKTOP])
      for (const picture of [1, 2]) {
        const text = part(outcome, picture)
        expect(text).toContain(
          `  - text ${third} (the one asked for): y 80 to `,
        )
        expect(text).not.toContain('page scrolled to 0 px')
        // The paragraphs around it are in the picture too, unmarked.
        expect(text.match(/\(the one asked for\)/g)).toHaveLength(1)
        expect(text.match(/ {2}- text /g)!.length).toBeGreaterThan(3)
      }
    })

    test("shows one at the page's end where the page lets it be", async () => {
      const outcome = await shoot(long, {
        devices: ['phone'],
        paragraph: LONG_LAST,
      })

      const height = pageHeight(outcome.text)
      // Screen 1 is where the screenshot starts: nothing is before it.
      expect(outcome.text).toContain(
        `Screen 1 (page scrolled to ${height - PHONE.height} px), its`,
      )
      expect(outcome.text).toContain(`${LONG_LAST} (the one asked for)`)
      expect(placeOf(outcome.text, LONG_LAST)!.top).toBeGreaterThan(80)
    })

    test('shows a composition with the paragraphs that it places', async () => {
      const outcome = await shoot(composition, {
        devices: ['desktop', 'phone'],
        paragraph: COMPOSITION,
      })

      expect(outcome.error).toBeUndefined()
      expect(outcome.images).toHaveLength(2)
      expect(outcome.images.every(showsSomething)).toBe(true)

      // On the desktop it's taller than the window: as many screens as show
      // all of it.
      const desktop = part(outcome, 1)
      const screens = desktop.match(/^Screen \d+ \(/gm)!.length
      expect(screens).toBeGreaterThan(1)
      expect(sizes(outcome)[0]).toEqual({
        width: screens * DESKTOP.width + (screens - 1) * GUTTER,
        height: DESKTOP.height,
      })
      expect(desktop).toContain(
        `  - blokkli_composition ${COMPOSITION} (the one asked for): y 80 to 900, x 0 to 1280`,
      )
      // Its image and its link, inside it.
      for (const [bundle, uuid] of [
        ['image', PICTURE],
        ['link', MORE],
      ]) {
        expect(desktop).toContain(`  - ${bundle} ${uuid}: y `)
        expect(placeOf(desktop, uuid!)!.top).toBeGreaterThanOrEqual(80)
      }

      // On the phone the page is one window: nothing to scroll.
      const phone = part(outcome, 2)
      expect(sizes(outcome)[1]).toEqual(PHONE)
      expect(phone).toContain('Screen 1 (page scrolled to 0 px), its')
      expect(phone).toContain(`${COMPOSITION} (the one asked for)`)
    })

    test('scrolls to a paragraph that a composition places', async () => {
      const outcome = await shoot(composition, {
        devices: ['desktop'],
        paragraph: PICTURE,
      })

      expect(outcome.error).toBeUndefined()
      expect(outcome.text).toContain(
        `  - image ${PICTURE} (the one asked for): y `,
      )
      expect(outcome.text).toContain(
        `  - blokkli_composition ${COMPOSITION}: y `,
      )
    })

    test("refuses one that the page doesn't have", async () => {
      const outcome = await shoot(long, {
        devices: ['phone'],
        paragraph: COMPOSITION,
      })

      expect(outcome.error).toBe(`Paragraph not found: ${COMPOSITION}`)
      expect(outcome.denied).toBeUndefined()
      expect(outcome.images).toEqual([])
    })

    // After the tests above: it adds a composition to their page. Of its four
    // links one is shown. The others keep their place and aren't drawn: one
    // is transparent, one is inside a transparent element, one is hidden.
    test("leaves out the paragraphs that a screen doesn't draw", async () => {
      const parent = await withApp(composition, (app) => ({
        type: app.context.value.entityType,
        uuid: app.context.value.entityUuid,
        field: 'field_paragraphs',
      }))
      const created = await runAgentTool(composition, 'create_composition', {
        parent,
        position: 'end',
        source: `<section class="stack">
  <ParagraphLink key="shown" />
  <ParagraphLink key="faded" class="faded" />
  <div class="veiled"><ParagraphLink key="veiled" /></div>
  <ParagraphLink key="unseen" class="unseen" />
</section>
<style>
.stack { display: grid; gap: var(--space-sm); }
.faded, .veiled { opacity: 0; }
.unseen { visibility: hidden; }
</style>`,
        paragraphs: {
          ...placedLink('shown', 'internal:/en', 'Shown'),
          ...placedLink('faded', 'internal:/en', 'Faded'),
          ...placedLink('veiled', 'internal:/en', 'Veiled'),
          ...placedLink('unseen', 'internal:/en', 'Unseen'),
        },
      })
      expect(created).toMatchObject({ success: true })
      const uuidOf = async (key: string) => {
        const link = composition.locator(
          `[data-bkc-child="${key}"][data-bk-uuid]`,
        )
        await expect.poll(() => link.count()).toBe(1)
        return (await link.getAttribute('data-bk-uuid'))!
      }
      const [shown, faded, veiled, unseen] = await Promise.all(
        ['shown', 'faded', 'veiled', 'unseen'].map(uuidOf),
      )

      const outcome = await shoot(composition, {
        devices: ['desktop'],
        paragraph: shown,
      })

      expect(outcome.error).toBeUndefined()
      expect(outcome.text).toContain(
        `  - link ${shown} (the one asked for): y `,
      )
      for (const uuid of [faded, veiled, unseen]) {
        expect(outcome.text).not.toContain(uuid)
      }

      // One that is asked for is listed, with why the picture doesn't have
      // it: the screenshot was taken at its place.
      const asked = await shoot(composition, {
        devices: ['desktop'],
        paragraph: veiled,
      })

      expect(asked.error).toBeUndefined()
      expect(asked.text).toContain(
        `  - link ${veiled} (the one asked for, not drawn here, as it is hidden or fully transparent): y `,
      )
      expect(asked.text).toContain(`  - link ${shown}: y `)
      for (const uuid of [faded, unseen]) {
        expect(asked.text).not.toContain(uuid)
      }
    })
  })

  describe('of a page without paragraphs', () => {
    // The three tests share the page's edit state, and the last one changes
    // it: it runs last.
    let plain: Outcome

    test('takes a picture and lists none', async () => {
      plain = await shoot(empty, { devices: ['phone'] })

      expect(plain.error).toBeUndefined()
      expect(sizes(plain)).toEqual([PHONE])
      // The site's header is on it.
      expect(showsSomething(plain.images[0]!)).toBe(true)
      expect(plain.text).toBe(
        [
          'Picture 1: phone, a window of 390 × 844 px. Screen 1. At this width the page is 844 px tall: 1 screen.',
          'Screen 1 (page scrolled to 0 px), its paragraphs with where they are in the screen:',
          '  - none',
        ].join('\n'),
      )
    })

    // The picture's pixels are CSS pixels, whatever the screen: the text's
    // numbers are places in it, and its size is what the model is sent.
    test('takes the same picture on a screen of twice the density', async () => {
      expect(await dense.evaluate(() => window.devicePixelRatio)).toBe(2)
      const outcome = await shoot(dense, { devices: ['phone'] })

      expect(sizes(outcome)).toEqual([PHONE])
      expect(outcome.text).toBe(plain.text)
      // The same page at the same scale: no part of it enlarged.
      const cells = outcome.images[0]!.cells
      const differences = cells.map((cell, index) =>
        Math.abs(cell - plain.images[0]!.cells[index]!),
      )
      expect(Math.max(...differences)).toBeLessThan(8)
    })

    test("shows the editor's changes that aren't published", async () => {
      const { entityType, entityUuid } = await withApp(empty, (app) => ({
        entityType: app.context.value.entityType,
        entityUuid: app.context.value.entityUuid,
      }))
      await runAgentTool(empty, 'add_paragraphs', {
        paragraphs: [
          { bundle: 'title', contentFields: { field_title: 'A new title' } },
        ],
        parent: {
          type: entityType,
          uuid: entityUuid,
          field: 'field_paragraphs',
        },
        position: 'end',
      })
      await expect.poll(() => blockCount(empty)).toBe(1)
      const added = (await empty
        .locator('[data-bk-uuid]')
        .first()
        .getAttribute('data-bk-uuid'))!

      const outcome = await shoot(empty, { devices: ['phone'] })

      expect(outcome.text).toContain(`  - title ${added}: y `)
      expect(outcome.images[0]!.cells).not.toEqual(plain.images[0]!.cells)
    })

    // After the test above: the page has a title, and now two long texts.
    test('goes on with what is left of a long paragraph after skip', async () => {
      const uuids = () =>
        empty
          .locator('[data-bk-uuid]')
          .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute('data-bk-uuid')!),
          )
      const before = await uuids()
      const { entityType, entityUuid } = await withApp(empty, (app) => ({
        entityType: app.context.value.entityType,
        entityUuid: app.context.value.entityUuid,
      }))
      // Taller than two windows of a phone, each.
      const lines = Array.from(
        { length: 45 },
        (_, index) => `<p>Line ${index + 1}.</p>`,
      ).join('')
      await runAgentTool(empty, 'add_paragraphs', {
        paragraphs: [
          { bundle: 'text', contentFields: { field_text: lines } },
          { bundle: 'text', contentFields: { field_text: lines } },
        ],
        parent: {
          type: entityType,
          uuid: entityUuid,
          field: 'field_paragraphs',
        },
        position: 'end',
      })
      await expect.poll(() => blockCount(empty)).toBe(before.length + 2)
      const tall = (await uuids()).find((uuid) => !before.includes(uuid))!

      const whole = await shoot(empty, { devices: ['phone'], paragraph: tall })
      const count = (sizes(whole)[0]!.width + GUTTER) / (PHONE.width + GUTTER)
      expect(count).toBeGreaterThanOrEqual(3)
      expect(count).toBeLessThanOrEqual(6)
      expect(whole.text).toContain(`Screens 1 to ${count}, side by side`)

      // Not as many screens once more: those would show the text below it.
      const rest = await shoot(empty, {
        devices: ['phone'],
        paragraph: tall,
        skip: 1,
      })
      expect(sizes(rest)).toEqual([
        {
          width: (count - 1) * PHONE.width + (count - 2) * GUTTER,
          height: PHONE.height,
        },
      ])
      expect(rest.text).toContain(`Screens 2 to ${count}, side by side`)
    })
  })

  describe('who may take one, and where', () => {
    test('takes one for a user who may not edit the page', async () => {
      expect(await withApp(reviewer, (app) => app.state.editMode.value)).toBe(
        'readonly',
      )
      const outcome = await shoot(reviewer, { devices: ['tablet'] })

      expect(outcome.error).toBeUndefined()
      expect(sizes(outcome)).toEqual([TABLET])
      expect(outcome.text).toContain(`  - title ${FIRST_TITLE}: y `)
    })

    // Nothing is painted in a tab that isn't shown: the call would wait for
    // its deadline.
    test('refuses in a tab that is in the background', async () => {
      await reviewer.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          get: () => 'hidden',
          configurable: true,
        })
      })
      try {
        const outcome = await shoot(reviewer, { devices: ['phone'] })

        expect(outcome.error).toContain("The editor's tab is in the background")
        expect(outcome.denied).toBeUndefined()
        expect(outcome.images).toEqual([])
      } finally {
        await reviewer.evaluate(() => {
          // The prototype's own again.
          delete (document as { visibilityState?: string }).visibilityState
        })
      }
      expect(
        (await shoot(reviewer, { devices: ['phone'] })).images,
      ).toHaveLength(1)
    })

    // A browser that can't draw a frame into a canvas has the tool too:
    // every user of a site has the same tools. It's denied, for good.
    test("is denied in a browser that can't draw the page", async () => {
      await reviewer.evaluate(() => {
        const prototype = CanvasRenderingContext2D.prototype as unknown as {
          drawElementImage?: unknown
        }
        Object.assign(window, {
          __drawElementImage: prototype.drawElementImage,
        })
        delete prototype.drawElementImage
      })
      try {
        const outcome = await shoot(reviewer, { devices: ['phone'] })

        expect(outcome.denied).toBe(true)
        expect(outcome.error).toContain("can't take screenshots")
        expect(outcome.images).toEqual([])
      } finally {
        await reviewer.evaluate(() => {
          Object.assign(CanvasRenderingContext2D.prototype, {
            drawElementImage: (
              window as unknown as { __drawElementImage: unknown }
            ).__drawElementImage,
          })
        })
      }
    })
  })
})
