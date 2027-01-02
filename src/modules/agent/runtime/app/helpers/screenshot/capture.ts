import {
  paragraphPlace,
  partInScreen,
  screenCount,
  screenLeft,
  sheetSize,
} from './sheet'
import type { Device, Screen, Sheet } from './sheet'

// Screenshots of the page as visitors see it.
//
// A frame with the page's preview is a child of a canvas ("HTML in canvas",
// Chromium 157 and later), and the canvas draws the frame's window. The
// frame is loaded for each call: the preview loads the edit state, so it
// shows what is saved in it, published or not.
//
// What the browser asks of such a canvas:
// - It has to be where the browser paints: in the window (here at its top
//   left corner, invisible and behind everything), in a tab that is shown.
// - It's never removed in its paint event, nor in a promise that the event
//   resolves: Chrome 158 then hangs the tab.
// - What comes from another origin isn't drawn: an image without CORS, a
//   frame. Their place stays blank.

/** A sheet with its picture. */
export type TakenSheet = Sheet & { canvas: HTMLCanvasElement }

export type ScreenshotOptions = {
  /** The preview's address. */
  src: string
  devices: Device[]
  /** Start at this paragraph. Without one: at the top of the page. */
  paragraph?: string
  /** How many screens. Without it: as many as show the paragraph, or one. */
  screens?: number
  /** Start this many screens further down. */
  skip: number
}

export type Screenshots = {
  /** At least one. */
  sheets: TakenSheet[]
  /**
   * The devices without a picture, each with the reason, for the model.
   * Without one: the time ran out.
   */
  notTaken: { device: Device; reason?: string }[]
}

type DrawingContext = CanvasRenderingContext2D & {
  drawElementImage: (
    element: Element,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ) => void
}

type DrawableCanvas = HTMLCanvasElement & { requestPaint: () => void }

/**
 * How long a call may take, in ms. The server waits 30 seconds for a call's
 * result after the user stopped the response.
 */
const DEADLINE = 20_000

/**
 * How long the preview may take to render a paragraph once it has loaded
 * its state, in ms: a paragraph's component can come in a chunk of its own.
 */
const PARAGRAPH_GRACE = 3000

/** What separates two screens of a sheet. */
const GUTTER_COLOR = '#7a7a7a'

/** The attribute of a paragraph's element in the preview. */
const paragraphSelector = (uuid: string) =>
  `[data-bk-uuid="${CSS.escape(uuid)}"]`

/** The call took longer than {@link DEADLINE}. */
class TooLate extends Error {}

/**
 * There is no picture of what was asked for at this device's width, and
 * there may be one at another: a paragraph that the page only shows on a
 * desktop, a page that is shorter there.
 */
class NotOnDevice extends Error {}

/** Waits for a promise, but not past the call's deadline. */
type Within = <T>(promise: Promise<T>) => Promise<T>

type Stage = {
  box: HTMLElement
  canvas: DrawableCanvas
  frame: HTMLIFrameElement
  within: Within
  /**
   * Until when the preview may still render the paragraph asked for. Set
   * with the first device: the page has rendered by the next ones.
   */
  graceEnd?: number
}

/** Whether this browser can draw a frame into a canvas. */
export function canTakeScreenshots(): boolean {
  return (
    typeof CanvasRenderingContext2D !== 'undefined' &&
    'drawElementImage' in CanvasRenderingContext2D.prototype &&
    'requestPaint' in HTMLCanvasElement.prototype
  )
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

function frames(win: Window, count = 2): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number) =>
      left ? win.requestAnimationFrame(() => step(left - 1)) : resolve()
    step(count)
  })
}

/**
 * Where an element is in the frame's window. One without a box of its own
 * (`display: contents`) is where its content is.
 */
function boxOf(element: Element): DOMRect {
  const rect = element.getBoundingClientRect()
  if (rect.height > 0) return rect
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  return range.getBoundingClientRect()
}

/**
 * Whether the page draws an element. One that keeps its place and isn't
 * drawn: a hidden tab's, an image under the one that a slider shows.
 */
function isDrawn(element: Element, win: Window): boolean {
  if (win.getComputedStyle(element).visibility === 'hidden') return false
  // An element's opacity isn't inherited, and applies to all that is in it.
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (win.getComputedStyle(at).opacity === '0') return false
  }
  return true
}

function pastEnd(pageHeight: number, device: Device): Error {
  const screens = Math.ceil(pageHeight / device.height)
  return new NotOnDevice(
    `The page ends before that: at this width it is ${pageHeight} px tall, ${screens === 1 ? '1 screen' : `${screens} screens`}.`,
  )
}

/**
 * Resolves once the preview has loaded the edit state and rendered the page.
 * Throws when the frame shows something else: a login, another site.
 */
async function previewReady(
  frame: HTMLIFrameElement,
  within: Within,
): Promise<void> {
  for (;;) {
    const win = frame.contentWindow
    // Null for a page of another origin.
    const doc = frame.contentDocument
    if (!win || !doc) {
      throw new Error(
        "The page's preview didn't open: the browser was sent to another site.",
      )
    }
    if (!new URL(win.location.href).searchParams.has('blokkliPreview')) {
      throw new Error(
        `The page's preview didn't open: the browser was sent to ${win.location.pathname}.`,
      )
    }
    if (doc.querySelector('[data-bk-preview-ready]')) return
    await within(wait(100))
  }
}

/** The page's height once it stays as it is: it grows while it renders. */
async function stableHeight(doc: Document, within: Within): Promise<number> {
  let height = doc.documentElement.scrollHeight
  for (let same = 0, tries = 0; same < 2 && tries < 30; tries++) {
    await within(wait(150))
    const now = doc.documentElement.scrollHeight
    same = now === height ? same + 1 : 0
    height = now
  }
  return height
}

/** The paragraph's element, once the preview has rendered it. */
async function renderedParagraph(
  doc: Document,
  uuid: string,
  within: Within,
  end: number,
): Promise<Element> {
  for (;;) {
    const element = doc.querySelector(paragraphSelector(uuid))
    if (element) return element
    if (Date.now() > end) {
      throw new NotOnDevice(
        "The page as visitors see it doesn't have this paragraph: it's hidden or unpublished, or in a part of the page that is only rendered once it's opened.",
      )
    }
    await within(wait(100))
  }
}

/** Whether an element is in the frame's window. */
function inWindow(element: Element, win: Window): boolean {
  const rect = element.getBoundingClientRect()
  return (
    rect.bottom > 0 &&
    rect.top < win.innerHeight &&
    rect.width > 0 &&
    rect.height > 0
  )
}

/**
 * Everything that changes the picture after the markup is there: the images
 * in the window, the fonts, animations (shown at their end) and what counts
 * in JavaScript (a number that counts up).
 */
async function settle(frame: HTMLIFrameElement, within: Within): Promise<void> {
  const win = frame.contentWindow!
  const doc = frame.contentDocument!
  const images = [...doc.images].filter((image) => inWindow(image, win))
  for (const image of images) image.loading = 'eager'
  await within(
    Promise.all(images.map((image) => image.decode().catch(() => undefined))),
  )
  await within(doc.fonts.ready)
  await within(frames(win))
  for (const animation of doc.getAnimations()) {
    try {
      animation.finish()
    } catch {
      // An endless one, or one that follows the scroll position.
    }
  }
  await within(frames(win))
  // Until the text stays as it is.
  let text = doc.body.innerText
  for (let same = 0, tries = 0; same < 2 && tries < 20; tries++) {
    await within(wait(150))
    const now = doc.body.innerText
    same = now === text ? same + 1 : 0
    text = now
  }
}

/** What is in the frame's window and comes from another origin. */
function fromElsewhere(
  doc: Document,
  win: Window,
): { images: Element[]; frames: Element[] } {
  const isForeign = (address: string) => {
    try {
      const { origin, protocol } = new URL(address, doc.baseURI)
      return /^https?:$/.test(protocol) && origin !== win.location.origin
    } catch {
      return false
    }
  }
  return {
    // With `crossorigin` and the server's permission, the browser draws it.
    images: [...doc.images].filter(
      (image) =>
        inWindow(image, win) &&
        !!image.currentSrc &&
        !image.crossOrigin &&
        isForeign(image.currentSrc),
    ),
    frames: [...doc.querySelectorAll('iframe')].filter(
      (element) =>
        inWindow(element, win) && !!element.src && isForeign(element.src),
    ),
  }
}

/** Draws in the canvas's next paint event. */
function paint(canvas: DrawableCanvas, draw: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            "The browser painted nothing: the editor's tab is in the background.",
          ),
        ),
      5000,
    )
    canvas.addEventListener(
      'paint',
      () => {
        clearTimeout(timer)
        try {
          draw()
          resolve()
        } catch (error) {
          reject(error)
        }
      },
      { once: true },
    )
    canvas.requestPaint()
  })
}

/**
 * The sheet of one device. Throws {@link NotOnDevice} when this device has
 * none and another may.
 */
async function takeAt(
  stage: Stage,
  device: Device,
  options: ScreenshotOptions,
): Promise<TakenSheet> {
  const { box, canvas, frame, within } = stage
  const win = frame.contentWindow!
  const doc = frame.contentDocument!
  const { width, height } = device
  for (const sized of [box, canvas, frame]) {
    sized.style.width = `${width}px`
    sized.style.height = `${height}px`
  }
  canvas.width = width
  canvas.height = height
  // A scrollbar would take its width from the window and be in the picture.
  doc.documentElement.style.scrollbarWidth = 'none'
  await within(frames(win))
  // Scrolling a page that still grows would stop too early.
  await stableHeight(doc, within)

  // Where the first screen starts, and how many there are.
  let start = 0
  let paragraphScreens: number | undefined
  if (options.paragraph) {
    stage.graceEnd ??= Date.now() + PARAGRAPH_GRACE
    const element = await renderedParagraph(
      doc,
      options.paragraph,
      within,
      stage.graceEnd,
    )
    win.scrollTo(0, 0)
    await within(frames(win))
    if (boxOf(element).height < 1) {
      throw new NotOnDevice(
        'This paragraph takes no space on the page: nothing of it is drawn.',
      )
    }
    const place = () => {
      const rect = boxOf(element)
      return paragraphPlace(device, rect.top + win.scrollY, rect.height)
    }
    // What loads above the paragraph (images) moves it: until it stays.
    let found = place()
    for (let tries = 0; tries < 5; tries++) {
      win.scrollTo(0, found.start)
      await within(frames(win))
      await settle(frame, within)
      const now = place()
      const moved = Math.abs(now.start - found.start) >= 2
      found = now
      if (!moved) break
    }
    start = found.start
    paragraphScreens = found.screens
  }
  const count = screenCount(device, {
    screens: options.screens,
    skip: options.skip,
    paragraphScreens,
  })
  start += options.skip * height
  if (options.skip && start >= doc.documentElement.scrollHeight) {
    throw pastEnd(doc.documentElement.scrollHeight, device)
  }

  const context = canvas.getContext('2d') as DrawingContext
  const screens: Screen[] = []
  const parts: HTMLCanvasElement[] = []
  const undrawn = { images: new Set<Element>(), frames: new Set<Element>() }
  for (let index = 0; index < count; index++) {
    const wanted = start + index * height
    win.scrollTo(0, wanted)
    await within(frames(win))
    const scrollY = Math.round(win.scrollY)
    // The page ends before this screen: it would repeat the one before.
    const last = screens.at(-1)
    if (last && scrollY <= last.scrollY) break
    await settle(frame, within)
    const elsewhere = fromElsewhere(doc, win)
    for (const image of elsewhere.images) undrawn.images.add(image)
    for (const element of elsewhere.frames) undrawn.frames.add(element)

    await within(
      paint(canvas, () => {
        context.fillStyle = '#fff'
        context.fillRect(0, 0, width, height)
        context.drawElementImage(
          frame,
          0,
          0,
          width,
          height,
          0,
          0,
          width,
          height,
        )
      }),
    )
    const part = document.createElement('canvas')
    part.width = width
    part.height = height
    part.getContext('2d')!.drawImage(canvas, 0, 0)
    parts.push(part)

    // The browser doesn't scroll past the page's end: the screen then has
    // what the one before it ends with. Screen 1 has none before it.
    const repeated = index + options.skip > 0 ? wanted - scrollY : 0
    screens.push({
      scrollY,
      ...(repeated > 0 ? { repeated } : {}),
      paragraphs: [...doc.querySelectorAll('[data-bk-uuid]')].flatMap(
        (element) => {
          const uuid = element.getAttribute('data-bk-uuid')!
          // The one asked for is listed either way: the screenshot is of
          // its place.
          const hidden = !isDrawn(element, win)
          if (hidden && uuid !== options.paragraph) return []
          const part = partInScreen(device, boxOf(element))
          if (!part) return []
          return [
            { uuid, ...part, ...(hidden ? { hidden: true as const } : {}) },
          ]
        },
      ),
    })
  }
  if (!screens.length) throw pastEnd(doc.documentElement.scrollHeight, device)

  const sheet = document.createElement('canvas')
  const size = sheetSize(device, screens.length)
  sheet.width = size.width
  sheet.height = size.height
  const sheetContext = sheet.getContext('2d')!
  sheetContext.fillStyle = GUTTER_COLOR
  sheetContext.fillRect(0, 0, sheet.width, sheet.height)
  parts.forEach((part, index) =>
    sheetContext.drawImage(part, screenLeft(device, index), 0),
  )

  const contentWidth = doc.documentElement.scrollWidth
  return {
    device,
    first: options.skip + 1,
    screens,
    pageHeight: doc.documentElement.scrollHeight,
    ...(contentWidth > width + 1 ? { overflowWidth: contentWidth } : {}),
    undrawn: { images: undrawn.images.size, frames: undrawn.frames.size },
    ...(paragraphScreens ? { paragraphScreens } : {}),
    canvas: sheet,
  }
}

/** Why no device has a picture: the one reason, or each device's. */
function noPicture(notTaken: Screenshots['notTaken']): string {
  const reasons = notTaken.map(({ reason }) => reason ?? '')
  if (new Set(reasons).size === 1) return reasons[0]!
  return notTaken
    .map(({ device, reason }) => `On a ${device.name}: ${reason}`)
    .join(' ')
}

/**
 * A sheet of screens for each of the devices that has one, and why the
 * others have none. Throws an error that says, for the model, why there is
 * no sheet at all.
 */
export async function takeScreenshots(
  options: ScreenshotOptions,
): Promise<Screenshots> {
  if (document.visibilityState !== 'visible') {
    throw new Error(
      "The editor's tab is in the background: the browser draws nothing there. Tell the user, and don't call this tool again until they are back.",
    )
  }
  const box = document.createElement('div')
  box.setAttribute('inert', '')
  box.style.cssText =
    'position:fixed;left:0;top:0;opacity:0;z-index:-1;overflow:hidden;pointer-events:none'
  const canvas = document.createElement('canvas') as DrawableCanvas
  canvas.setAttribute('content', 'drawable')
  canvas.setAttribute('layoutsubtree', '')
  canvas.style.display = 'block'
  const frame = document.createElement('iframe')
  frame.setAttribute('drawable', '')
  frame.style.cssText = 'border:0;display:block'
  canvas.append(frame)
  box.append(canvas)

  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new TooLate()), DEADLINE)
  })
  // Nobody may be waiting when the time runs out.
  tooLate.catch(() => undefined)
  const within: Within = (promise) => Promise.race([promise, tooLate])

  const first = options.devices[0]!
  for (const sized of [box, canvas, frame]) {
    sized.style.width = `${first.width}px`
    sized.style.height = `${first.height}px`
  }
  document.body.append(box)
  try {
    const loaded = new Promise<void>((resolve, reject) => {
      frame.addEventListener('load', () => resolve(), { once: true })
      frame.addEventListener(
        'error',
        () => reject(new Error("The page's preview didn't load.")),
        { once: true },
      )
    })
    frame.src = options.src
    await within(loaded)
    await previewReady(frame, within)

    const stage: Stage = { box, canvas, frame, within }
    const sheets: TakenSheet[] = []
    const notTaken: Screenshots['notTaken'] = []
    for (const [index, device] of options.devices.entries()) {
      try {
        sheets.push(await takeAt(stage, device, options))
      } catch (error) {
        // The other devices may have a picture of it.
        if (error instanceof NotOnDevice) {
          notTaken.push({ device, reason: error.message })
          continue
        }
        // What was taken in time is worth having.
        if (error instanceof TooLate && sheets.length) {
          const late = options.devices.slice(index)
          return {
            sheets,
            notTaken: [...notTaken, ...late.map((device) => ({ device }))],
          }
        }
        throw error
      }
    }
    if (!sheets.length) throw new Error(noPicture(notTaken))
    return { sheets, notTaken }
  } catch (error) {
    if (error instanceof TooLate) {
      throw new Error(
        `The page took more than ${DEADLINE / 1000} seconds to load and draw. Try again with one device and fewer screens.`,
        { cause: error },
      )
    }
    throw error
  } finally {
    clearTimeout(timer)
    // Not in the paint event, nor in a promise that it resolved.
    setTimeout(() => box.remove(), 50)
  }
}
