// A composition as the editor's state holds it: its type, its option, its
// field and the paragraphs it places.

import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { FieldListItem } from '#blokkli/types'
import { itemEntityType } from '#blokkli-build/config'
import { compositionChildren } from '#blokkli-build/composition-children'
import type { StoredComposition } from '../shared/format'
import type { ContentFieldInput } from '#blokkli/agent/app/tools/schemas'
import type { ToolError } from '#blokkli/agent/app/types'
import { asStoredComposition } from '../shared/verify'

/**
 * Whether the user may write compositions: only who may gets a token to
 * compile them.
 */
export function canWriteCompositions(app: BlokkliApp): boolean {
  return app.permissions.hasPermission('write_compositions')
}

/**
 * What a composition tool that writes answers to a user who may not: a
 * denial, which the model isn't offered to retry.
 */
export const WRITE_DENIED: ToolError = {
  error:
    'The user may not write compositions: a composition can be neither created nor changed for them. Say so, and offer what the regular paragraph types can do.',
  denied: true,
}

/**
 * The refusal of a composition tool that writes, or of the guide (which is
 * only for writing), for a user who may not write compositions. Null for one
 * who may.
 *
 * Every user gets the composition tools: the tools of a conversation are the
 * same for everybody on a site, so a permission is checked when a tool runs.
 * Reading a composition needs none.
 */
export function writeDenied(app: BlokkliApp): ToolError | null {
  return canWriteCompositions(app) ? null : WRITE_DENIED
}

/** A field of compositions' texts. */
export type CompositionTextsField = {
  name: string
  /** It takes markup texts (`v-html="texts.intro"`): HTML in its format. */
  markup: boolean
}

/** Where a composition lives: its type, the option and the field it places. */
export type CompositionTarget = {
  bundle: string
  optionKey: string
  /** The field of the paragraphs it places; null when its type has none. */
  fieldName: string | null
  /** The field of its texts; null when its type has none. */
  textsField: CompositionTextsField | null
}

/** A field of texts' config, as the composition tools see it. */
function toTextsField(
  config: { name: string; markup?: boolean } | undefined,
): CompositionTextsField | null {
  return config ? { name: config.name, markup: !!config.markup } : null
}

/** The option of a type that holds its composition. */
function findOptionKey(app: BlokkliApp, bundle: string): string | undefined {
  const definition = app.definitions.getDefaultDefinition(bundle)
  return Object.entries(definition?.options ?? {}).find(
    ([, option]) =>
      option.type === 'json' &&
      'dataType' in option &&
      option.dataType === 'composition',
  )?.[0]
}

function targetOf(app: BlokkliApp, bundle: string): CompositionTarget | null {
  const optionKey = findOptionKey(app, bundle)
  if (!optionKey) return null
  const fieldName =
    app.types.fieldConfig.forEntityTypeAndBundle(itemEntityType, bundle)[0]
      ?.name ?? null
  return {
    bundle,
    optionKey,
    fieldName,
    textsField: toTextsField(
      app.types.textsFieldConfig.forEntityTypeAndBundle(
        itemEntityType,
        bundle,
      )[0],
    ),
  }
}

/**
 * The field of compositions' texts: the first type of composition's with
 * one. Null when no type of composition has texts.
 */
export function findTextsField(app: BlokkliApp): CompositionTextsField | null {
  return toTextsField(
    app.types.textsFieldConfig
      .all()
      .find(
        (field) =>
          field.entityType === itemEntityType &&
          !!findOptionKey(app, field.entityBundle),
      ),
  )
}

/** The first of the given types that holds a composition. */
export function findCompositionType(
  app: BlokkliApp,
  allowedBundles: string[],
): CompositionTarget | { error: string } {
  for (const bundle of allowedBundles) {
    const target = targetOf(app, bundle)
    if (target) return target
  }
  return {
    error: `No paragraph type of this field holds a composition. Allowed: ${allowedBundles.join(', ') || 'none'}.`,
  }
}

/** The composition paragraph with this UUID. */
export function findComposition(
  app: BlokkliApp,
  uuid: string,
): CompositionTarget | { error: string } {
  const item = app.state.getFieldListItem(uuid)
  if (!item) return { error: `Paragraph not found: ${uuid}` }
  return (
    targetOf(app, item.bundle) ?? {
      error: `Paragraph ${uuid} (${item.bundle}) is not a composition.`,
    }
  )
}

/** The stored value: the option as the edit state has it. */
export function readStored(
  app: BlokkliApp,
  uuid: string,
  optionKey: string,
): StoredComposition | null {
  let value: unknown =
    app.state.mutatedOptions[uuid]?.[optionKey] ??
    app.state.getFieldListItem(uuid)?.options?.[optionKey]
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return asStoredComposition(value)
}

/**
 * The paragraphs a composition places now, with their options as the edit
 * state has them: a paragraph's own only has what's published.
 */
export function getCurrentChildren(
  app: BlokkliApp,
  uuid: string,
  fieldName: string | null,
): FieldListItem[] {
  if (!fieldName) return []
  const list =
    app.state.mutatedFields.value.find(
      (field) => field.entityUuid === uuid && field.name === fieldName,
    )?.list ?? []
  return list.map((item) => ({
    ...item,
    options: {
      ...item.options,
      ...(app.state.mutatedOptions[item.uuid] ?? {}),
    },
  }))
}

/** A reference or link field of a placed paragraph's type. */
export type ChildField = {
  name: string
  label: string
  kind: 'reference' | 'link'
  /** For a reference: the entity type it takes. */
  targetType?: string
}

/**
 * The reference and link fields a placed paragraph takes (the type's droppable
 * fields). Its other fields aren't offered: its component for compositions may
 * not show them. Its text is the one field its component edits.
 */
export function getChildFields(app: BlokkliApp, bundle: string): ChildField[] {
  return app.types.droppableFieldConfig
    .forEntityTypeAndBundle(itemEntityType, bundle)
    .map((config) => ({
      name: config.name,
      label: config.label,
      kind: config.type,
      targetType: config.allowed[0]?.type,
    }))
}

/** The field between a placed paragraph's tags (a link's label). */
export function getChildTextField(bundle: string): string | undefined {
  return compositionChildren[bundle]?.textField
}

/** A type a composition can place, as its tag takes it. */
export type ChildType = {
  /** `ParagraphImage` for `image`. */
  tag: string
  label: string
  fields: ChildField[]
  /** The field between its tags, and its length limit (0: none). */
  textField?: { name: string; maxLength: number }
  /** The root element of its component, if it's fixed. */
  rootTag?: string
  /** What the guide shows of its component's template. */
  template: { tags: string[]; classes: string[]; dynamic: boolean }
}

/** The types a composition can place, by bundle. */
export function getChildTypes(app: BlokkliApp): Record<string, ChildType> {
  return Object.fromEntries(
    Object.entries(compositionChildren).map(([bundle, child]) => {
      const textField = child.textField
        ? {
            name: child.textField,
            maxLength:
              app.types.editableFieldConfig.forName(
                itemEntityType,
                bundle,
                child.textField,
              )?.maxLength ?? 0,
          }
        : undefined
      return [
        bundle,
        {
          tag: child.tag,
          label: app.types.getBlockLabel(bundle),
          fields: getChildFields(app, bundle),
          ...(textField ? { textField } : {}),
          ...(child.rootTag ? { rootTag: child.rootTag } : {}),
          template: child.template,
        },
      ]
    }),
  )
}

/** The types the composition's field takes. */
export function getAllowedBundles(
  app: BlokkliApp,
  target: CompositionTarget,
): string[] {
  return target.fieldName
    ? (app.types.fieldConfig.forName(
        itemEntityType,
        target.bundle,
        target.fieldName,
      )?.allowedBundles ?? [])
    : []
}

/** A placed paragraph's tag: `ParagraphImage` for `image`. */
export function tagOf(bundle: string): string {
  return compositionChildren[bundle]?.tag ?? bundle
}

/**
 * The current values of a placed paragraph's fields, as the composition tools
 * take them: a reference as `{ entityType, entityId }`, a link as its URI, its
 * text as a string.
 */
export function readChildValues(
  app: BlokkliApp,
  child: FieldListItem,
): { contentFields: Record<string, ContentFieldInput> } {
  const host = { type: itemEntityType, uuid: child.uuid, bundle: child.bundle }
  const contentFields: Record<string, ContentFieldInput> = {}
  for (const field of getChildFields(app, child.bundle)) {
    const value = app.fieldValue.getDroppableFieldIds(field.name, host)[0]
    if (!value) continue
    contentFields[field.name] =
      field.kind === 'link' || !field.targetType
        ? value
        : { entityType: field.targetType, entityId: value }
  }
  const textField = getChildTextField(child.bundle)
  const type = textField
    ? app.fieldValue.resolveFieldType(host, textField)
    : null
  const text =
    textField && type
      ? app.fieldValue
          .readRawValue(
            itemEntityType,
            child.uuid,
            child.bundle,
            textField,
            type,
          )
          .trim()
      : undefined
  if (textField && text) contentFields[textField] = text
  return { contentFields }
}
