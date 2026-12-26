import type { OptionItem } from '#blokkli/editor/helpers/options'
import {
  getMutatedOptionValue,
  getAvailableOptions,
} from '#blokkli/editor/helpers/options'
import { getRuntimeOptionValue } from '#blokkli/runtime-helpers'
import { parseHtmlDocument, setInertHtml } from '#blokkli/editor/helpers/html'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import { itemEntityType } from '#blokkli-build/config'
import { unixLines } from '../../shared/textEdits'
import type { BlockOptionsMap } from './schemas'
import type { FieldValueType } from '#blokkli/editor/providers/fieldValue'

/**
 * Resolves a text of a definition, which is one text or one per language
 * (`{ en, de }`), to the text of the user's interface language: the editor's
 * `definitions.resolveDefinitionString`.
 */
export type LabelResolver = BlokkliApp['definitions']['resolveDefinitionString']

/**
 * The choices of a radios or checkboxes option, as key → label. A choice is
 * its label, or an object with a label (a column layout, a colour, an icon).
 */
export function extractOptionLabels(
  option: Record<string, unknown>,
  resolve: LabelResolver,
): Record<string, string> | undefined {
  if (!('options' in option) || !option.options) return undefined

  const raw = option.options as Record<string, unknown>
  const labels: Record<string, string> = {}

  for (const [key, value] of Object.entries(raw)) {
    const label =
      typeof value === 'object' && value !== null && 'label' in value
        ? value.label
        : value
    labels[key] =
      typeof label === 'string' || (typeof label === 'object' && label !== null)
        ? resolve(label as Parameters<LabelResolver>[0]) || key
        : key
  }

  return labels
}

/**
 * Build a block options map from available options and mutated state.
 */
export function buildBlockOptionsMap(
  availableOptions: OptionItem[],
  mutatedOptions: Record<string, Record<string, string>>,
  uuid: string,
  resolve: LabelResolver,
): BlockOptionsMap {
  const result: BlockOptionsMap = {}

  for (const opt of availableOptions) {
    const rawValue = getMutatedOptionValue(
      mutatedOptions,
      uuid,
      opt.property,
      opt.option.default,
    )
    const currentValue = getRuntimeOptionValue(opt.option, rawValue) ?? ''

    result[opt.property] = buildBlockOptionEntry(
      opt.option,
      currentValue,
      resolve,
    )
  }

  return result
}

/**
 * Build a block options map from option definitions, using defaults as current values.
 */
export function buildBlockOptionsMapFromDefinitions(
  options: Record<string, Record<string, unknown>>,
  resolve: LabelResolver,
): BlockOptionsMap {
  const result: BlockOptionsMap = {}

  for (const [key, opt] of Object.entries(options)) {
    result[key] = buildBlockOptionEntry(
      opt,
      opt.default as string | boolean | number | string[],
      resolve,
    )
  }

  return result
}

/**
 * One option as the model gets it: its type, its label, description and
 * choices in the user's interface language, and a value.
 */
export function buildBlockOptionEntry(
  opt: Record<string, unknown>,
  currentValue: string | boolean | number | string[],
  resolve: LabelResolver,
): BlockOptionsMap[string] {
  type Text = Parameters<LabelResolver>[0]
  const entry: BlockOptionsMap[string] = {
    type: opt.type as string,
    label: resolve(opt.label as Text),
    currentValue,
  }

  if (opt.description) {
    entry.description = resolve(opt.description as Text)
  }

  const labels = extractOptionLabels(opt, resolve)
  if (labels) {
    entry.options = labels
  }

  if ('min' in opt) {
    entry.min = opt.min as number | string
  }

  if ('max' in opt) {
    entry.max = opt.max as number | string
  }

  if ('step' in opt && opt.type === 'range') {
    entry.step = opt.step as number
  }

  return entry
}

/**
 * Validate a single option value against its definition.
 * Returns an error string or undefined if valid.
 */
export function validateOptionValue(
  key: string,
  value: string | boolean | number | string[],
  optionDef: OptionItem,
): string | undefined {
  const optionType = optionDef.option.type

  if (optionType === 'checkbox') {
    if (
      typeof value !== 'boolean' &&
      value !== '1' &&
      value !== '0' &&
      value !== 'true' &&
      value !== 'false'
    ) {
      return `Option "${key}" expects a boolean value`
    }
  } else if (optionType === 'radios') {
    if (typeof value !== 'string') {
      return `Option "${key}" expects a string value`
    }
    if ('options' in optionDef.option && optionDef.option.options) {
      const allowedKeys = Object.keys(optionDef.option.options)
      if (!allowedKeys.includes(value)) {
        return `Option "${key}" value must be one of: ${allowedKeys.join(', ')}`
      }
    }
  } else if (optionType === 'checkboxes') {
    if (!Array.isArray(value) && typeof value !== 'string') {
      return `Option "${key}" expects an array of strings or comma-separated string`
    }
    if ('options' in optionDef.option && optionDef.option.options) {
      const allowedKeys = Object.keys(optionDef.option.options)
      const values = Array.isArray(value) ? value : value.split(',')
      for (const v of values) {
        if (!allowedKeys.includes(v)) {
          return `Option "${key}" value "${v}" is not allowed. Must be one of: ${allowedKeys.join(', ')}`
        }
      }
    }
  } else if (optionType === 'number' || optionType === 'range') {
    const numValue =
      typeof value === 'number' ? value : Number.parseFloat(String(value))
    if (Number.isNaN(numValue)) {
      return `Option "${key}" expects a numeric value`
    }
    const optMin = (optionDef.option as { min?: unknown }).min
    const optMax = (optionDef.option as { max?: unknown }).max
    if (typeof optMin === 'number' && numValue < optMin) {
      return `Option "${key}" value must be >= ${optMin}`
    }
    if (typeof optMax === 'number' && numValue > optMax) {
      return `Option "${key}" value must be <= ${optMax}`
    }
  }

  return undefined
}

/**
 * Get all child fields and their paragraphs for a given entity UUID.
 * Walks mutatedFields to find fields belonging to the entity.
 */
export function getParagraphChildren(
  app: BlokkliApp,
  uuid: string,
): { fieldName: string; paragraphs: { uuid: string; bundle: string }[] }[] {
  const result: {
    fieldName: string
    paragraphs: { uuid: string; bundle: string }[]
  }[] = []

  for (const field of app.state.mutatedFields.value) {
    if (field.entityUuid === uuid && field.list.length > 0) {
      result.push({
        fieldName: field.name,
        paragraphs: field.list.map((item) => ({
          uuid: item.uuid,
          bundle: item.bundle,
        })),
      })
    }
  }

  return result
}

type TextOperation = { search: string; replace: string; selector?: boolean }

/**
 * Apply completed search/replace operations to an original value.
 * For each operation, tries exact match first, then whitespace-normalized.
 * When `selector` is true, uses CSS selector matching on parsed HTML.
 *
 * The result has the value's line endings. A text that a form saved has
 * `\r\n`, while the model and the HTML parser write `\n`: the operations are
 * applied to the text with `\n`.
 */
export function applyOperations(
  originalValue: string,
  operations: TextOperation[],
): string {
  return applyOperationsTraced(originalValue, operations).value
}

/**
 * `applyOperations`, with the operations that found nothing to change, by
 * their place in `operations`: a search that isn't in the text, a selector
 * without an element (or one whose replacement would rewrite the text around
 * it). Such an operation leaves the value as it is, which looks like no
 * change was wanted.
 */
export function applyOperationsTraced(
  originalValue: string,
  operations: TextOperation[],
): { value: string; unmatched: number[] } {
  const value = unixLines(originalValue)
  const isWindows =
    value !== originalValue && windowsLines(value) === originalValue
  // With both line endings in one text, the untouched lines couldn't get
  // theirs back.
  if (value !== originalValue && !isWindows) {
    return applyInOrder(originalValue, operations)
  }

  const result = applyInOrder(
    value,
    operations.map((op) => ({
      ...op,
      search: unixLines(op.search),
      replace: unixLines(op.replace),
    })),
  )
  return isWindows ? { ...result, value: windowsLines(result.value) } : result
}

/** A text that has `\n` for every line's end, with `\r\n` instead. */
function windowsLines(text: string): string {
  return text.replace(/\n/g, '\r\n')
}

function applyInOrder(
  value: string,
  operations: TextOperation[],
): { value: string; unmatched: number[] } {
  let result = value
  const unmatched: number[] = []
  for (const [index, op] of operations.entries()) {
    if (op.selector) {
      const replaced = selectorOperation(result, op.search, op.replace)
      if (replaced === null) {
        unmatched.push(index)
      } else {
        result = replaced
      }
      continue
    }

    // Try exact match.
    const exactIndex = result.indexOf(op.search)
    if (exactIndex !== -1) {
      result =
        result.slice(0, exactIndex) +
        op.replace +
        result.slice(exactIndex + op.search.length)
      continue
    }

    // Try whitespace-normalized matching.
    const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()
    const normalizedSearch = normalize(op.search)
    const normalizedResult = normalize(result)
    const normalizedIndex = normalizedResult.indexOf(normalizedSearch)
    if (normalizedIndex !== -1) {
      // Find the actual range in the original string by mapping
      // through whitespace-collapsed positions.
      let origStart = -1
      let origEnd = -1
      let normPos = 0
      let i = 0

      // Skip leading whitespace in result.
      while (i < result.length && /\s/.test(result[i]!)) i++

      while (
        i < result.length &&
        normPos <= normalizedIndex + normalizedSearch.length
      ) {
        if (normPos === normalizedIndex) origStart = i
        if (normPos === normalizedIndex + normalizedSearch.length) {
          origEnd = i
          break
        }
        if (/\s/.test(result[i]!)) {
          // Consume all whitespace in original, counts as one space in normalized.
          while (i < result.length && /\s/.test(result[i]!)) i++
          normPos++
        } else {
          i++
          normPos++
        }
      }
      if (
        origEnd === -1 &&
        normPos === normalizedIndex + normalizedSearch.length
      ) {
        origEnd = i
      }
      if (origStart !== -1 && origEnd !== -1) {
        result = result.slice(0, origStart) + op.replace + result.slice(origEnd)
        continue
      }
    }
    // No match: the value stays as it is.
    unmatched.push(index)
  }
  return { value: result, unmatched }
}

/**
 * Apply a CSS-selector-based replacement on an HTML string.
 * Parses the HTML, finds the element matching `selector`, replaces its innerHTML,
 * and serializes back.
 */
export function applySelectorOperation(
  html: string,
  selector: string,
  replacement: string,
): string {
  return selectorOperation(html, selector, replacement) ?? html
}

/** `applySelectorOperation`, or null when it can't be applied. */
function selectorOperation(
  html: string,
  selector: string,
  replacement: string,
): string | null {
  try {
    const doc = parseHtmlDocument(`<body>${html}</body>`)
    const el = doc.querySelector(selector)
    if (!el) {
      return null
    }

    // Serializing the parse tree rewrites the WHOLE field, including content
    // this operation was never asked to touch. That was harmless while the
    // input was the rendered value (already parser-normalized), but the input
    // is now the raw stored value, where the parser restructures things:
    // `<drupal-media … />` swallows its following siblings, a `<tr>` fragment
    // loses its tags entirely, and entities decode.
    //
    // So prefer a string-level splice: when the target's current content
    // appears exactly once in the source, it is an unambiguous anchor and every
    // other byte of the field can be left exactly as it was. Spliced by index:
    // String.replace() would read `$&` and the like in the replacement.
    const current = el.innerHTML
    if (current && html.split(current).length === 2) {
      const index = html.indexOf(current)
      return (
        html.slice(0, index) + replacement + html.slice(index + current.length)
      )
    }

    // No unique anchor. Fall back to re-serializing, but only when that
    // reproduces the input exactly — otherwise the field would be rewritten
    // around the edit.
    if (doc.body.innerHTML === html) {
      setInertHtml(el, replacement)
      return doc.body.innerHTML
    }
  } catch {
    // If parsing or selection fails, it can't be applied.
  }
  return null
}

/**
 * Resolve a `position` string to the `afterUuid` value expected by adapter methods.
 *
 * Returns `{ afterUuid: string | null }` on success, or `{ error: string }` if
 * the referenced UUID is not found in the target field.
 */
export function resolvePosition(
  app: BlokkliApp,
  parentUuid: string,
  fieldName: string,
  position?: string,
): { afterUuid: string | null } | { error: string } {
  const fieldList = app.state.mutatedFields.value.find(
    (f) => f.entityUuid === parentUuid && f.name === fieldName,
  )
  const list = fieldList?.list ?? []

  // Default or explicit "end": append after last block
  if (position === undefined || position === 'end') {
    const lastBlock = list.at(-1)
    return { afterUuid: lastBlock?.uuid ?? null }
  }

  // "start": insert at beginning
  if (position === 'start') {
    return { afterUuid: null }
  }

  // "after:<UUID>": insert after the referenced block
  if (position.startsWith('after:')) {
    const uuid = position.slice(6)
    const found = list.find((b) => b.uuid === uuid)
    if (!found) {
      return {
        error: `Position "after:${uuid}": paragraph not found in field "${fieldName}".`,
      }
    }
    return { afterUuid: uuid }
  }

  // "before:<UUID>": insert before the referenced block
  if (position.startsWith('before:')) {
    const uuid = position.slice(7)
    const index = list.findIndex((b) => b.uuid === uuid)
    if (index === -1) {
      return {
        error: `Position "before:${uuid}": paragraph not found in field "${fieldName}".`,
      }
    }
    // If it's the first block, afterUuid is null (insert at beginning)
    const preceding = index > 0 ? list[index - 1] : undefined
    return { afterUuid: preceding?.uuid ?? null }
  }

  return {
    error: `Invalid position value: "${position}". Use "start", "end", "after:<UUID>", or "before:<UUID>".`,
  }
}

/**
 * The host entity of a UUID: the page entity itself when `uuid` is the root
 * entity (`isRoot: true`), otherwise the block with that UUID. Returns null
 * when the UUID is neither. The shape carries `entityType` + `bundle` (callers
 * needing an `EntityContext` map `type ← entityType`).
 */
export function resolveHost(
  app: BlokkliApp,
  uuid: string,
): {
  entityType: string
  bundle: string
  uuid: string
  isRoot: boolean
} | null {
  const ctx = app.context.value
  if (uuid === ctx.entityUuid) {
    return {
      entityType: ctx.entityType,
      bundle: ctx.entityBundle,
      uuid,
      isRoot: true,
    }
  }
  const block = app.blocks.getBlock(uuid)
  if (!block) return null
  return {
    entityType: itemEntityType,
    bundle: block.bundle,
    uuid,
    isRoot: false,
  }
}

/**
 * Resolve the available options for a block definition. Wraps
 * `getBlockDefinition` + `getAvailableOptions` and localizes the global-options
 * cast to this one place. Returns null when the definition is unknown.
 */
export function getResolvedOptions(
  app: BlokkliApp,
  bundleOrBlock: Parameters<BlokkliApp['definitions']['getBlockDefinition']>[0],
  fieldListType: Parameters<BlokkliApp['definitions']['getBlockDefinition']>[1],
  parentBundle: Parameters<BlokkliApp['definitions']['getBlockDefinition']>[2],
): OptionItem[] | null {
  const definition = app.definitions.getBlockDefinition(
    bundleOrBlock,
    fieldListType,
    parentBundle,
  )
  if (!definition) return null
  return getAvailableOptions(
    definition.options,
    definition.globalOptions as string[] | undefined,
    app.definitions.globalOptions.value as Record<string, any>,
  )
}

/**
 * Read one editable field the way the agent must always read text: RAW, as
 * stored in the backend, never as rendered.
 *
 * Every agent read of a field value goes through this (or through
 * {@link readBlockContentFields} below). Agent code must NOT call
 * `app.fieldValue.readValue` directly — the rendered value carries whatever the
 * backend's filters injected while rendering, and anything the agent reads can
 * end up written back, baking that output into the stored content.
 *
 * Returns null for fields with no text payload (`table`), matching the way
 * callers skip them. `isDefault`: the value is a fragment's default, as the
 * text isn't stored.
 */
export function readAgentFieldValue(
  app: BlokkliApp,
  entityType: string,
  uuid: string,
  bundle: string,
  fieldName: string,
): { fieldType: FieldValueType; value: string; isDefault: boolean } | null {
  const host = { type: entityType, bundle, uuid }
  const cfg = app.types.getEditableField(host, fieldName)
  if (!cfg || cfg.type === 'table') {
    return null
  }
  const fieldType: FieldValueType =
    cfg.type === 'frame' || cfg.type === 'markup' ? 'markup' : 'plain'
  return {
    fieldType,
    value: app.fieldValue.readRawValue(
      entityType,
      uuid,
      bundle,
      fieldName,
      fieldType,
    ),
    isDefault: app.fieldValue.isDefaultText(host, fieldName),
  }
}

/**
 * Read every editable content field of a block (or entity), skipping `table`
 * fields (no text payload). Iterates the declared editable fields (the
 * bundle's and the block's texts) rather than the runtime
 * `v-blokkli-editable` directive registry — the former is the
 * canonical declaration (it sees fields exposed via `propsFieldMapping` even
 * when no directive is present in the template), while the latter only sees
 * fields whose template marks them with the directive.
 */
export function readBlockContentFields(
  app: BlokkliApp,
  uuid: string,
  entityType: string,
  bundle: string,
): Array<{
  fieldName: string
  fieldType: FieldValueType
  value: string
  isDefault: boolean
}> {
  const result: Array<{
    fieldName: string
    fieldType: FieldValueType
    value: string
    isDefault: boolean
  }> = []
  const configs = app.types.getEditableFields({
    type: entityType,
    bundle,
    uuid,
  })
  for (const cfg of configs) {
    const read = readAgentFieldValue(app, entityType, uuid, bundle, cfg.name)
    if (!read) continue
    result.push({
      fieldName: cfg.name,
      fieldType: read.fieldType,
      value: read.value,
      isDefault: read.isDefault,
    })
  }
  return result
}
