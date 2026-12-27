import type { McpToolContext, ToolError } from '#blokkli/agent/app/types'
import type { AddNewBlocksEventBlock } from '#blokkli/editor/events'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { FieldListItem } from '#blokkli/types'
import { components } from '#blokkli-build/composition-definitions'
import { compileSource } from '../helpers/compile'
import { readCompiled } from '../shared/convert'
import { checkCss, writeCss } from '../shared/check'
import { CHILD_KEY_OPTION } from '../shared/markup'
import { collectTexts } from '../shared/texts'
import type {
  CompositionChildNode,
  CompositionMessage,
  CompositionTextRole,
} from '../shared/format'
import { formatMessage, linesOf, refuse } from './messages'
import { checkTexts, getOtherTranslations, readTexts } from './texts'
import type { StoredTexts } from './texts'
import { buildChildren, type PlacedParagraphValues } from './children'
import {
  getAllowedBundles,
  getChildTypes,
  getCurrentChildren,
  readStored,
  WRITE_DENIED,
  type ChildType,
  type CompositionTarget,
} from './composition'
import { checkDeclarations } from './declarations'
import { checkNesting, type ParagraphMarkup } from './nesting'
import { frameValueOf, labelsOf, measureComposition } from '../editor/measure'
import type { MeasurePlace } from '../editor/measure'

/** What a write stores, and what the agent should look at. */
export type PreparedWrite = {
  /** The option's value: the signed composition, as JSON. */
  value: string
  /** The source as stored, beside the value. */
  source: string
  /** The stored source's version: its scope. */
  version: string
  /**
   * Its CSS as the renderer puts it in the page's head while editing: the page
   * shows this output once it has it.
   */
  css: string
  children: AddNewBlocksEventBlock[]
  /** The keys of the texts the source refers to, with their role. */
  textKeys: Record<string, CompositionTextRole>
  /** The texts to write in the editor's language, by key. */
  texts: Record<string, string>
  warnings: string[]
  /** Why its images weren't measured. */
  note?: string
}

/** Where a write measures its images, and in which frame. */
export type MeasureAt = {
  place: MeasurePlace
  /** The value of the option that picks the frame, after the write. */
  frame: string | undefined
}

/**
 * Where a write measures: the field the composition sits in or is added to,
 * if it's the edited entity's, with its frame as the write leaves it.
 */
export function measureAt(
  app: BlokkliApp,
  place: MeasurePlace | null,
  bundle: string,
  uuid: string | null,
  options?: Record<string, string>,
): MeasureAt | null {
  return place
    ? { place, frame: frameValueOf(app, bundle, uuid, options) }
    : null
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
}

/**
 * A placed paragraph's root as it will render: the one on the canvas for a
 * paragraph the composition has, its component's root for a new one.
 */
function paragraphMarkup(
  app: BlokkliApp,
  node: CompositionChildNode,
  type: ChildType | undefined,
  children: AddNewBlocksEventBlock[],
  paragraphs: PlacedParagraphValues,
  current: FieldListItem[],
): ParagraphMarkup {
  const tag = type?.tag ?? node.bundle
  const child = children.find(
    (c) =>
      c.bundle === node.bundle && c.options?.[CHILD_KEY_OPTION] === node.key,
  )
  const existing =
    child && current.find((item) => item.uuid === child.blockUuid)
  const element = existing && app.dom.registeredBlocks.value[existing.uuid]
  if (element) return { html: element.outerHTML, tag }
  const root = type?.rootTag ?? 'div'
  const label = type?.textField
    ? paragraphs[node.key]?.contentFields[type.textField.name]
    : undefined
  const text = typeof label === 'string' ? label : ''
  return { html: `<${root}>${escapeText(text)}</${root}>`, tag }
}

/**
 * A composition's texts as stored now: in the editor's language, with the
 * roles its stored tree gives them. Nothing for a new one.
 */
function readStoredTexts(
  app: BlokkliApp,
  target: CompositionTarget,
  uuid: string | null,
): StoredTexts {
  if (!uuid) return { texts: {}, roles: {} }
  const stored = readStored(app, uuid, target.optionKey)
  const compiled = stored ? readCompiled(stored.compiled) : null
  return {
    texts: readTexts(app, uuid, target.textsField),
    roles:
      compiled && compiled !== 'newer'
        ? Object.fromEntries(
            collectTexts(compiled.tree, components).map((t) => [t.key, t.role]),
          )
        : {},
  }
}

/**
 * Compiles a composition's source and prepares its write: the signed value,
 * the paragraphs it places with their values, its texts, and the warnings.
 * Refused, with every message, when the source doesn't compile, a placed
 * paragraph's values don't fit, the texts don't match the references, or the
 * browser's HTML parser would change the structure. Then the boxes of its images are measured
 * (`measureAt`; not for a composition nested in another paragraph) and stored
 * with the value.
 */
export async function prepareWrite(
  ctx: McpToolContext,
  target: CompositionTarget,
  uuid: string | null,
  source: string,
  texts: Record<string, string>,
  paragraphs: PlacedParagraphValues,
  measureAt: MeasureAt | null,
): Promise<PreparedWrite | ToolError> {
  if (!source.trim()) return { error: 'The source is empty.' }
  // A message that names a line shows it: the model can't count to it.
  const sourceLines = linesOf(source)
  const format = (m: CompositionMessage) => formatMessage(m, sourceLines)

  let response
  try {
    response = await compileSource(ctx.adapter, source)
  } catch {
    return {
      error:
        "The composition could not be compiled: the server didn't answer. Tell the user.",
    }
  }
  // No token for compositions: the tools check the permission first, so
  // this is a user who lost it since the editor opened.
  if (!response) {
    return WRITE_DENIED
  }
  if (!response.success) {
    const refused = refuse(
      'The composition was not saved.',
      response.errors,
      sourceLines,
    )
    if (!response.warnings.length) return refused
    return {
      error:
        refused.error +
        '\nAnd these warnings, about what would be left out:\n' +
        response.warnings.map((m) => '- ' + format(m)).join('\n'),
    }
  }
  const compiled = readCompiled(response.value.compiled)
  if (!compiled || compiled === 'newer') {
    return { error: 'The server compiled a format this editor cannot read.' }
  }

  const stored = readStoredTexts(ctx.app, target, uuid)
  const checked = checkTexts(
    response.texts,
    texts,
    stored,
    target.textsField,
    getOtherTranslations(ctx.app),
  )
  if ('errors' in checked) {
    return refuse('The composition was not saved.', checked.errors, sourceLines)
  }

  const current = uuid
    ? getCurrentChildren(ctx.app, uuid, target.fieldName)
    : []
  const types = getChildTypes(ctx.app)
  const built = buildChildren(
    types,
    getAllowedBundles(ctx.app, target),
    response.children,
    paragraphs,
    current,
  )
  if ('error' in built) return built

  const nesting = checkNesting(
    compiled.tree,
    response.lines,
    (node) =>
      paragraphMarkup(
        ctx.app,
        node,
        types[node.bundle],
        built.children,
        paragraphs,
        current,
      ),
    components,
  )
  if (nesting.length) {
    return refuse(
      'The composition was not saved: on the server-rendered page, the browser would build another structure than the editor shows, and the page would jump as it loads.',
      nesting,
      sourceLines,
    )
  }

  const warnings = [
    ...response.warnings,
    ...checkDeclarations(compiled, response.lines),
    ...checked.warnings,
  ].map(format)

  const measured = measureAt
    ? await measureComposition(ctx.app, {
        value: response.value,
        tree: compiled.tree,
        roles: checked.textKeys,
        texts: { ...stored.texts, ...checked.texts },
        labels: labelsOf(ctx.app, response.children, paragraphs, current),
        place: measureAt.place,
        frame: measureAt.frame,
      })
    : null

  return {
    value: JSON.stringify(
      measured?.measured
        ? { ...response.value, measured: measured.measured }
        : response.value,
    ),
    source: response.source,
    version: compiled.scope,
    css: writeCss(checkCss(compiled.css), {
      scope: compiled.scope,
      editing: true,
    }),
    children: built.children,
    textKeys: checked.textKeys,
    texts: checked.texts,
    warnings: [...warnings, ...(measured?.warnings ?? [])],
    ...(measured?.note ? { note: measured.note } : {}),
  }
}
