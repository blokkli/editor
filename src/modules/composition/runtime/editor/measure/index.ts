// When the editor writes a composition, it measures the boxes of its images:
// on the entity's own page in the measuring mode, the composition renders
// with a stand-in for each placed paragraph, at every width an editor's frame
// could give it. What it stores beside the output (`measured`) gives each
// image its sizes and crops at render, whatever the frame.

import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { FieldListItem } from '#blokkli/types'
import { tokens } from '#blokkli-build/composition-definitions'
import { sanitizeHtml } from '#blokkli/editor/helpers/html'
import {
  getAvailableOptions,
  getMutatedOptionValue,
} from '#blokkli/editor/helpers/options'
import { nodesInOrder } from '../../shared/format'
import type {
  CompositionPlacedParagraph,
  CompositionCompileResponse,
  CompositionNode,
  CompositionTextRole,
  StoredComposition,
} from '../../shared/format'
import { readCompiled } from '../../shared/convert'
import { CHILD_KEY_OPTION } from '../../shared/markup'
import { MEASURED_TOP_HIDDEN, measuredFor } from '../../shared/measured'
import type { CompositionMeasured } from '../../shared/measured'
import {
  findComposition,
  getChildFields,
  getChildTextField,
  getCurrentChildren,
} from '../../agent/composition'
import { readTexts } from '../../agent/texts'
import type { PlacedParagraphValues } from '../../agent/children'
import { fitRanges } from './fit'
import { planSamples } from './plan'
import { openMeasurePage } from './page'
import { MeasureTimeout, sampleImages } from './sample'
import { measureTexts } from './texts'

/** How long rendering and sampling may take, once the page is there (ms). */
const BUDGET = 8_000

/** The field a composition sits in, on the entity being edited. */
export type MeasurePlace = { host: string; field: string }

export type MeasureInput = {
  /** The signed output, as the compiler returned it. */
  value: StoredComposition
  /** Its tree: the placed paragraphs, by key and type. */
  tree: CompositionNode[]
  /** The texts it refers to, with their role. */
  roles: Record<string, CompositionTextRole>
  /** Its texts in the editor's language, by key. */
  texts: Record<string, string>
  /** The label of each placed paragraph that has one, by key. */
  labels: Record<string, string>
  place: MeasurePlace
  /** The value of the composition paragraph's option that picks its frame. */
  frame: string | undefined
}

export type MeasureOutcome = {
  /** Null when it couldn't measure: the images get the frame's width. */
  measured: CompositionMeasured | null
  /** What the agent should fix in its CSS. */
  warnings: string[]
  /** Why it couldn't measure. */
  note?: string
}

/**
 * Where a composition paragraph sits: measured only in a field of the entity
 * being edited. One nested in another paragraph gets the frame's width.
 */
export function placeOf(app: BlokkliApp, uuid: string): MeasurePlace | null {
  const field = app.state.getFieldListForBlock(uuid)
  return field && field.entityUuid === app.context.value.entityUuid
    ? { host: field.entityUuid, field: field.name }
    : null
}

/** Where a new composition is added: measured only on the entity itself. */
export function placeIn(
  app: BlokkliApp,
  parent: { uuid: string; field: string },
): MeasurePlace | null {
  return parent.uuid === app.context.value.entityUuid
    ? { host: parent.uuid, field: parent.field }
    : null
}

/**
 * The value of the option that picks a composition's frame (`frame.option`
 * in tokens.ts): the one a write sets, else as the edit state has it, else
 * its default. A new one's (no uuid): the default.
 */
export function frameValueOf(
  app: BlokkliApp,
  bundle: string,
  uuid: string | null,
  options?: Record<string, string>,
): string | undefined {
  const config = tokens.frame
  if (!config || !('option' in config)) return undefined
  if (options && Object.hasOwn(options, config.option)) {
    return options[config.option]
  }
  const definition = app.definitions.getDefaultDefinition(bundle)
  const item = getAvailableOptions(
    definition?.options,
    definition?.globalOptions as string[] | undefined,
    app.definitions.globalOptions.value as Parameters<
      typeof getAvailableOptions
    >[2],
  ).find((option) => option.property === config.option)
  const value = uuid
    ? getMutatedOptionValue(
        app.state.mutatedOptions,
        uuid,
        config.option,
        item?.option.default,
      )
    : item?.option.default
  return typeof value === 'string' ? value : undefined
}

/**
 * The keys of the placed images: the paragraphs whose type takes a media
 * item.
 */
export function imageKeysOf(
  app: BlokkliApp,
  tree: CompositionNode[],
): string[] {
  return nodesInOrder(tree).flatMap((node) =>
    node.kind === 'child' &&
    getChildFields(app, node.bundle).some(
      (field) => field.kind === 'reference' && field.targetType === 'media',
    )
      ? [node.key]
      : [],
  )
}

/**
 * The label of each placed paragraph with a text field (a link's): from the
 * values the write gives, else from its paragraph.
 */
export function labelsOf(
  app: BlokkliApp,
  placed: CompositionPlacedParagraph[],
  paragraphs: PlacedParagraphValues,
  current: FieldListItem[],
): Record<string, string> {
  const rows = app.fieldValue.getTextFieldValues()
  const labels: Record<string, string> = {}
  for (const child of placed) {
    const field = getChildTextField(child.bundle)
    if (!field) continue
    const given = paragraphs[child.key]?.contentFields[field]
    if (typeof given === 'string') {
      labels[child.key] = given
      continue
    }
    const item = current.find(
      (c) => c.options?.[CHILD_KEY_OPTION] === child.key,
    )
    const row =
      item && rows.find((r) => r.uuid === item.uuid && r.fieldName === field)
    if (row?.value) labels[child.key] = row.value
  }
  return labels
}

function notMeasured(reason: string): MeasureOutcome {
  return {
    measured: null,
    warnings: [],
    note: `Its images weren't measured (${reason}): they load at the frame's full width. The next write measures them again.`,
  }
}

/** Rejects once `deadline` (`performance.now()`) has passed. */
function before<T>(promise: Promise<T>, deadline: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new MeasureTimeout()),
      Math.max(0, deadline - performance.now()),
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * The stand-ins of the images, by key. The box reports ready once its
 * components have loaded and rendered: one missing by then isn't rendered at
 * all (a slot its component leaves out).
 */
function standInsOf(
  box: HTMLElement,
  keys: string[],
): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>()
  for (const el of box.querySelectorAll<HTMLElement>('[data-bkc-child]')) {
    const key = el.dataset.bkcChild
    if (key && keys.includes(key) && !found.has(key)) found.set(key, el)
  }
  return found
}

async function measure(
  app: BlokkliApp,
  input: MeasureInput,
): Promise<MeasureOutcome> {
  const keys = imageKeysOf(app, input.tree)
  const measured: CompositionMeasured = {
    for: measuredFor(input.value.signature),
    images: {},
  }
  if (!keys.length) return { measured, warnings: [] }

  const page = openMeasurePage(input.place.host)
  let api
  try {
    api = await page.api
  } catch (error) {
    return notMeasured(
      error instanceof Error ? error.message : 'the page did not load',
    )
  }

  const deadline = performance.now() + BUDGET
  const rendered = api.render({
    host: input.place.host,
    field: input.place.field,
    type: 'composition',
    props: {
      value: input.value,
      texts: measureTexts(input.roles, input.texts, (html) =>
        sanitizeHtml(html, 'richText'),
      ),
      labels: input.labels,
    },
  })
  // Replaced by the next request, if this one runs out of time.
  rendered.catch(() => {})
  let box: HTMLElement
  try {
    box = await before(rendered, deadline)
  } catch (error) {
    return notMeasured(
      error instanceof MeasureTimeout
        ? `it didn't show within ${BUDGET / 1000} s`
        : error instanceof Error
          ? error.message
          : 'it did not show',
    )
  }

  const root = box.querySelector<HTMLElement>('[data-bkc]')
  const standIns = standInsOf(box, keys)
  const missing = keys.filter((key) => !standIns.has(key))
  if (!root || missing.length) {
    return notMeasured(
      `${missing.join(', ') || 'the composition'} wasn't on the page`,
    )
  }

  let sampled
  try {
    sampled = await sampleImages({
      frame: page.frame,
      box,
      root,
      standIns,
      plan: planSamples(tokens.frame, input.frame),
      deadline,
    })
  } catch (error) {
    if (error instanceof MeasureTimeout) {
      return notMeasured(`it took longer than ${BUDGET / 1000} s`)
    }
    throw error
  }

  const warnings: string[] = []
  for (const [key, image] of sampled.images) {
    if (image.widthFromContent) {
      warnings.push(
        `The box of "${key}" takes its width from its content (a flex item without a basis, a grid column sized auto, a dialog without a width): give it a width of its own in your CSS (a grid cell, a width, a flex basis). Until then, its image loads at the frame's full width.`,
      )
      continue
    }
    measured.images[key] = {
      by: image.by,
      top:
        image.top === null
          ? MEASURED_TOP_HIDDEN
          : Math.min(MEASURED_TOP_HIDDEN, Math.floor(image.top)),
      ranges: fitRanges(image.points).ranges,
    }
  }
  for (const key of sampled.windowDependent) {
    warnings.push(
      `The width of "${key}" depends on the window, not on the composition: use a container query (@container) instead of a media query or vw, or its image may load too small in another frame.`,
    )
  }
  return { measured, warnings }
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * Measures the boxes of a composition's images, one composition at a time:
 * the page shows one at a time. Never refuses a write: what fails is a note.
 */
export function measureComposition(
  app: BlokkliApp,
  input: MeasureInput,
): Promise<MeasureOutcome> {
  const run = queue.then(() =>
    measure(app, input).catch((error: unknown) =>
      notMeasured(error instanceof Error ? error.message : String(error)),
    ),
  )
  queue = run
  return run
}

/**
 * Measures a composition compiled again from its stored source ("Compile
 * again"), with its texts and placed paragraphs as the edit state has them.
 * Null when it isn't measured.
 */
export async function measureCompiledAgain(
  app: BlokkliApp,
  uuid: string,
  response: Extract<CompositionCompileResponse, { success: true }>,
): Promise<CompositionMeasured | null> {
  const target = findComposition(app, uuid)
  const place = placeOf(app, uuid)
  const compiled = readCompiled(response.value.compiled)
  if ('error' in target || !place || !compiled || compiled === 'newer') {
    return null
  }
  const outcome = await measureComposition(app, {
    value: response.value,
    tree: compiled.tree,
    roles: response.texts,
    texts: readTexts(app, uuid, target.textsField),
    labels: labelsOf(
      app,
      response.children,
      {},
      getCurrentChildren(app, uuid, target.fieldName),
    ),
    place,
    frame: frameValueOf(app, target.bundle, uuid),
  })
  return outcome.measured
}
