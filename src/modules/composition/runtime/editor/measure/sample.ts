// Reads the boxes of a composition's images on the measuring page: the frame
// takes each sample's window width, the box the composition's width, and each
// image's stand-in is read right away (a synchronous read equals one after the
// next frame). Parts that hide images (an inactive panel, a closed dialog) are
// revealed the way their mechanics show them, by their states. An image put
// into the stand-ins tells which boxes its content sizes: their width can't be
// measured, their height is no shape to crop to.

import type { FitPoint } from './fit'
import type { Sample, SamplePlan } from './plan'

/** The window's height while measuring; the other checks the shapes. */
const WINDOW_HEIGHT = 900
const OTHER_HEIGHT = 1200

/** The checks: this many widths per pass, the window this much wider. */
const CHECKS = 10
const WIDER = 1.25

/** A check more than this off: the window changes the box. */
const CHECK_LIMIT = 0.02

/** The natural width of the images the content checks put into a box. */
const NATURAL_WIDTH = 4096

/** The frame shares the editor's thread: it gets it back this often (ms). */
const SLICE = 40

/** The measuring took longer than its budget. */
export class MeasureTimeout extends Error {}

export type SampledImage = {
  /** What its width follows: the window's for the top layer. */
  by: 'composition' | 'window'
  /** Its box at each sample. */
  points: FitPoint[]
  /** Its smallest top in the composition as the page loads; null: hidden. */
  top: number | null
  /**
   * Its box takes its width from its content: 0 px wide where it's shown, or
   * wider with an image in it (a dialog or a flex item sized by what it
   * holds). The stand-in can't tell its width.
   */
  widthFromContent: boolean
}

export type Sampled = {
  images: Map<string, SampledImage>
  /** The images whose width follows the window, not the composition. */
  windowDependent: string[]
}

export type SampleContext = {
  frame: HTMLIFrameElement
  /** The measuring box: it takes the composition's width. */
  box: HTMLElement
  /** The composition's root, which tops are read against. */
  root: HTMLElement
  /** Each image's stand-in, by key. */
  standIns: Map<string, HTMLElement>
  plan: SamplePlan
  /** `performance.now()` past which the measuring gives up. */
  deadline: number
}

type Box = { width: number; height: number; top: number }

/** Gives the editor's page its thread back: not a timer, which background tabs throttle. */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => resolve()
    channel.port2.postMessage(null)
  })
}

function resize(ctx: SampleContext, sample: Sample, height: number) {
  ctx.frame.style.setProperty('width', `${sample.window}px`)
  ctx.frame.style.setProperty('height', `${height}px`)
  for (const property of ['width', 'min-width', 'max-width']) {
    ctx.box.style.setProperty(property, `${sample.width}px`)
  }
  // The editor's layout first, so that the frame's window has its width.
  void ctx.frame.offsetWidth
}

/** An element's box, fractional; null when it has none (not shown). */
function read(el: HTMLElement): Box | null {
  if (!el.getClientRects().length) return null
  const rect = el.getBoundingClientRect()
  return { width: rect.width, height: rect.height, top: rect.top }
}

/**
 * Whether a stand-in grows with an image in it: an element that, like an image
 * at `width: 100%`, takes any width but would take its natural one. A box with
 * a width of its own (the composition's, a grid cell's, a flex basis) keeps
 * it. The image is a line high, so that what its height would change (a row,
 * a neighbour's `aspect-ratio`) stays as it is.
 */
function growsWithContent(el: HTMLElement, width: number): boolean {
  const image = el.ownerDocument.createElement('canvas')
  image.width = NATURAL_WIDTH
  image.height = 1
  image.style.setProperty('display', 'block')
  // Its height follows from its ratio: a height of its own would size it.
  image.style.setProperty('width', '100%')
  el.appendChild(image)
  const grown = el.getBoundingClientRect().width
  image.remove()
  return Math.abs(grown - width) > 1
}

/**
 * Which stand-ins lose their shape with an image in them, all at once: a
 * square image that fills its box (`width` and `height` 100 %), as the image
 * does, but takes its natural height where the box has none. A box with a
 * shape of its own (`aspect-ratio`, a height) keeps it, even where another's
 * image moves it; one sized by its content, or by its neighbours (a grid row
 * of text), grows taller. False where a stand-in isn't shown.
 */
function loseShape(els: HTMLElement[], boxes: (Box | null)[]): boolean[] {
  const images = els.map((el, i) => {
    if (!boxes[i]) return null
    const image = el.ownerDocument.createElement('canvas')
    image.width = NATURAL_WIDTH
    image.height = NATURAL_WIDTH
    for (const property of ['width', 'height']) {
      image.style.setProperty(property, '100%')
    }
    image.style.setProperty('display', 'block')
    el.appendChild(image)
    return image
  })
  const lost = els.map((el, i) => {
    const box = boxes[i]
    if (!box) return false
    if (!box.width) return true
    const now = el.getBoundingClientRect()
    return Math.abs(now.height - (box.height * now.width) / box.width) > 1
  })
  for (const image of images) image?.remove()
  return lost
}

/**
 * Runs `each` at every sample, within the budget, sharing the thread; at a
 * spread of them (`check`), the content check too.
 */
async function forEachSample(
  ctx: SampleContext,
  samples: Sample[],
  height: number,
  each: (sample: Sample, check: boolean) => void,
) {
  const checks = new Set(spread(samples, CHECKS))
  let sliceStart = performance.now()
  for (const sample of samples) {
    if (performance.now() > ctx.deadline) throw new MeasureTimeout()
    resize(ctx, sample, height)
    each(sample, checks.has(sample))
    if (performance.now() - sliceStart > SLICE) {
      await yieldToPage()
      sliceStart = performance.now()
    }
  }
}

/** A part of a mechanic that one of its group replaces: one is active. */
function isOneOfGroup(el: HTMLElement): boolean {
  const part = el.dataset.part
  return part === 'panel' || part === 'slide' || part === 'step'
}

/** The parts that hide an element, by their states: outermost first. */
function hidingParts(el: HTMLElement, box: HTMLElement): HTMLElement[] {
  const parts: HTMLElement[] = []
  for (
    let node = el.parentElement;
    node && node !== box;
    node = node.parentElement
  ) {
    if (
      (isOneOfGroup(node) && node.dataset.state === 'inactive') ||
      (node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open) ||
      (node.tagName === 'DIALOG' && !(node as HTMLDialogElement).open) ||
      (node.hasAttribute('popover') && !node.matches(':popover-open'))
    ) {
      parts.unshift(node)
    }
  }
  return parts
}

function isTopLayer(el: HTMLElement): boolean {
  return el.tagName === 'DIALOG' || el.hasAttribute('popover')
}

/**
 * Shows the parts as their mechanics do: a panel, slide or step active (the
 * others of its group inactive), a `<details>` open, a dialog open and modal,
 * a popover open. Returns what puts them back.
 */
function reveal(parts: HTMLElement[]): () => void {
  const undo: (() => void)[] = []
  for (const el of parts) {
    if (isOneOfGroup(el)) {
      const group = [...(el.parentElement?.children ?? [])].filter(
        (sibling): sibling is HTMLElement =>
          (sibling as HTMLElement).dataset?.part === el.dataset.part,
      )
      const states = group.map((sibling) => sibling.dataset.state)
      for (const sibling of group) {
        sibling.dataset.state = sibling === el ? 'active' : 'inactive'
      }
      undo.push(() =>
        group.forEach((sibling, i) => {
          if (states[i] === undefined) delete sibling.dataset.state
          else sibling.dataset.state = states[i]
        }),
      )
    } else if (el.tagName === 'DETAILS') {
      const details = el as HTMLDetailsElement
      details.open = true
      undo.push(() => (details.open = false))
    } else if (el.tagName === 'DIALOG') {
      const dialog = el as HTMLDialogElement
      const state = dialog.dataset.state
      dialog.dataset.state = 'open'
      try {
        dialog.showModal()
      } catch {
        dialog.setAttribute('open', '')
      }
      undo.push(() => {
        dialog.close()
        if (state === undefined) delete dialog.dataset.state
        else dialog.dataset.state = state
      })
    } else {
      const state = el.dataset.state
      el.dataset.state = 'open'
      try {
        el.showPopover()
      } catch {
        // Not a popover the browser shows: its state shows it.
      }
      undo.push(() => {
        try {
          el.hidePopover()
        } catch {
          // Not shown by the browser.
        }
        if (state === undefined) delete el.dataset.state
        else el.dataset.state = state
      })
    }
  }
  return () => undo.reverse().forEach((fn) => fn())
}

/** Of two readings at a width: the wider box, at the taller shape. */
function tallerOf(a: FitPoint, b: FitPoint): FitPoint {
  if (!a.width) return b
  if (!b.width) return a
  const width = Math.max(a.width, b.width)
  if (!a.height || !b.height) return { x: a.x, width, height: 0 }
  const shape = Math.min(a.width / a.height, b.width / b.height)
  return { x: a.x, width, height: width / shape }
}

/** `count` samples spread over the list, its ends included. */
function spread(samples: Sample[], count: number): Sample[] {
  if (samples.length <= count) return samples
  return Array.from(
    { length: count },
    (_, i) => samples[Math.round((i * (samples.length - 1)) / (count - 1))]!,
  )
}

/**
 * The boxes of the images: first everything as the page loads, against the
 * composition's width; then, for the images a part hides, each group of parts
 * shown (the top layer against the window's width). Checks at a wider window
 * and at another height tell whether the window changes a box.
 */
export async function sampleImages(ctx: SampleContext): Promise<Sampled> {
  const images = new Map<string, SampledImage>()
  const hiddenBy = new Map<string, HTMLElement[]>()
  for (const [key, el] of ctx.standIns) {
    const parts = hidingParts(el, ctx.box)
    hiddenBy.set(key, parts)
    images.set(key, {
      by: parts.some(isTopLayer) ? 'window' : 'composition',
      points: [],
      top: null,
      widthFromContent: false,
    })
  }

  const inFlow = [...images].filter(([, image]) => image.by === 'composition')

  /**
   * Reads the images at a sample: their boxes, and where they are; with
   * `check`, whether a box grows in width with an image in it. A box whose
   * height follows its content has no shape at that sample (height 0): its
   * image keeps its own.
   */
  const readAt = (
    keys: [string, SampledImage][],
    x: number,
    withTop: boolean,
    check: boolean,
  ) => {
    const rootTop = withTop ? ctx.root.getBoundingClientRect().top : 0
    const els = keys.map(([key]) => ctx.standIns.get(key)!)
    const found = els.map(read)
    const shapeless = loseShape(els, found)
    keys.forEach(([key, image], i) => {
      const box = found[i]
      if (!box) return
      if (box.width === 0) image.widthFromContent = true
      if (check && growsWithContent(ctx.standIns.get(key)!, box.width)) {
        image.widthFromContent = true
      }
    })
    keys.forEach(([, image], i) => {
      const box = found[i]
      image.points.push({
        x,
        width: box?.width ?? 0,
        height: box && !shapeless[i] ? box.height : 0,
      })
      if (withTop && box) {
        const top = Math.max(0, box.top - rootTop)
        image.top = image.top === null ? top : Math.min(image.top, top)
      }
    })
  }

  // As the page loads.
  await forEachSample(
    ctx,
    ctx.plan.byComposition,
    WINDOW_HEIGHT,
    (sample, check) => readAt(inFlow, sample.width, true, check),
  )

  // Each group of parts that hides an image, shown. An image a part hides
  // that is shown at every sample anyway (slides side by side) keeps what was
  // read; the top layer is always read again, against the window.
  const groups = new Map<string, { parts: HTMLElement[]; keys: string[] }>()
  const ids = new Map<HTMLElement, number>()
  for (const [key, parts] of hiddenBy) {
    const image = images.get(key)!
    if (!parts.length) continue
    if (
      image.by === 'composition' &&
      image.points.every((point) => point.width > 0)
    ) {
      continue
    }
    const id = parts
      .map((part) => {
        if (!ids.has(part)) ids.set(part, ids.size)
        return ids.get(part)
      })
      .join(',')
    const group = groups.get(id) ?? { parts, keys: [] }
    group.keys.push(key)
    groups.set(id, group)
  }
  for (const group of groups.values()) {
    const keys = group.keys.map(
      (key) => [key, images.get(key)!] as [string, SampledImage],
    )
    const byWindow = keys[0]![1].by === 'window'
    // Read anew; the top stays what the page showed as it loaded.
    for (const [, image] of keys) {
      image.points = []
      image.widthFromContent = false
    }
    const undo = reveal(group.parts)
    try {
      await forEachSample(
        ctx,
        byWindow ? ctx.plan.byWindow : ctx.plan.byComposition,
        WINDOW_HEIGHT,
        (sample, check) =>
          readAt(keys, byWindow ? sample.window : sample.width, false, check),
      )
    } finally {
      undo()
    }
  }

  // The checks, for the images in the flow as the page loads.
  const checked = inFlow.filter(([key]) => !hiddenBy.get(key)!.length)
  const windowDependent = new Set<string>()
  const shapeChanged = new Set<string>()
  const pointAt = (image: SampledImage, x: number) =>
    image.points.find((point) => point.x === x)
  for (const sample of spread(ctx.plan.byComposition, CHECKS)) {
    if (performance.now() > ctx.deadline) throw new MeasureTimeout()
    const wider = {
      width: sample.width,
      window: Math.round(sample.window * WIDER),
    }
    resize(ctx, wider, WINDOW_HEIGHT)
    for (const [key, image] of checked) {
      const now = read(ctx.standIns.get(key)!)
      const before = pointAt(image, sample.width)
      if (!now || !before || !before.width) continue
      if (Math.abs(now.width - before.width) > before.width * CHECK_LIMIT) {
        windowDependent.add(key)
      }
    }
    resize(ctx, sample, OTHER_HEIGHT)
    for (const [key, image] of checked) {
      const now = read(ctx.standIns.get(key)!)
      const before = pointAt(image, sample.width)
      if (!now?.height || !before?.height) continue
      const shape = before.width / before.height
      if (Math.abs(now.width / now.height - shape) > shape * CHECK_LIMIT) {
        shapeChanged.add(key)
      }
    }
  }

  // A shape the window's height changes: measured again at the other height,
  // the tallest shape of the two kept (and the wider box).
  if (shapeChanged.size) {
    const keys = [...shapeChanged].map(
      (key) => [key, images.get(key)!] as [string, SampledImage],
    )
    const first = new Map(keys.map(([key, image]) => [key, image.points]))
    for (const [, image] of keys) image.points = []
    await forEachSample(
      ctx,
      ctx.plan.byComposition,
      OTHER_HEIGHT,
      (sample, check) => readAt(keys, sample.width, false, check),
    )
    for (const [key, image] of keys) {
      const before = first.get(key)!
      image.points = image.points.map((point, i) =>
        tallerOf(point, before[i] ?? point),
      )
    }
  }

  return { images, windowDependent: [...windowDependent] }
}
