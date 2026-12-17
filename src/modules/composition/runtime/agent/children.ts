// The paragraphs a composition places, for the one mutation that writes it.
// Pure: the types come in as arguments.

import type {
  AddNewBlocksEventBlock,
  BlockFieldValue,
} from '#blokkli/editor/events'
import type { FieldListItem } from '#blokkli/types'
import {
  normalizeContentFieldValue,
  type ContentFieldInput,
} from '#blokkli/agent/app/tools/schemas'
import type { CompositionPlacedParagraph } from '../shared/format'
import { CHILD_KEY_OPTION } from '../shared/markup'
import type { ChildField, ChildType } from './composition'

/** The values of the paragraphs a composition places, by their key. */
export type PlacedParagraphValues = Record<
  string,
  { contentFields: Record<string, ContentFieldInput> }
>

/** The forms of a link: an entity, a path without one, another site. */
const LINK_PATTERN =
  /^(?:entity:[a-z_]+\/\d+|internal:\/\S*|https?:\/\/\S+|mailto:\S+|tel:\S+)$/

function describeValue(field: ChildField): string {
  if (field.kind === 'link') {
    return 'a link URI: entity:node/12 (a page from search_content), entity:media/405 (a document from search_media), internal:/path, https://…, mailto: or tel:'
  }
  const type = field.targetType ?? 'node'
  return type === 'media'
    ? 'a media item from search_media, { "entityType": "media", "entityId": "405" }'
    : `a ${type} entity, { "entityType": "${type}", "entityId": "12" }`
}

function toFieldValue(
  field: ChildField,
  input: ContentFieldInput,
): BlockFieldValue['fieldValue'] | null {
  const value = normalizeContentFieldValue(input)
  if (field.kind === 'link') {
    return typeof value === 'string' && LINK_PATTERN.test(value) ? value : null
  }
  if (typeof value === 'string' || !/^\d+$/.test(value.entityId)) return null
  const entityType = value.entityType || field.targetType
  if (!entityType || (field.targetType && entityType !== field.targetType)) {
    return null
  }
  return { entityType, entityId: value.entityId }
}

/**
 * The paragraphs a composition places after the change, for the one mutation:
 * one for each tag, by its key, with its values from `paragraphs`. A
 * paragraph it has keeps its UUID, and a field left out keeps its value; a
 * new one gets a UUID and needs every field. The paragraphs no tag refers to
 * are left out: the mutation deletes them.
 */
export function buildChildren(
  types: Record<string, ChildType>,
  /** The types the composition's field takes: none without a field. */
  allowed: string[],
  placed: CompositionPlacedParagraph[],
  paragraphs: PlacedParagraphValues,
  current: FieldListItem[],
): { children: AddNewBlocksEventBlock[] } | { error: string } {
  const errors: string[] = []
  const children: AddNewBlocksEventBlock[] = []

  for (const key of Object.keys(paragraphs)) {
    if (!placed.some((child) => child.key === key)) {
      errors.push(
        `paragraphs.${key}: the source places no paragraph with this key.`,
      )
    }
  }

  for (const child of placed) {
    const type = types[child.bundle]
    const name = type?.tag ?? child.bundle
    const tag = `<${name} key="${child.key}">`
    if (!type || !allowed.includes(child.bundle)) {
      errors.push(
        allowed.length
          ? `${tag}: this composition doesn't take ${name} paragraphs.`
          : `${tag}: this composition can't place paragraphs.`,
      )
      continue
    }
    const existing = current.find(
      (item) =>
        item.bundle === child.bundle &&
        item.options?.[CHILD_KEY_OPTION] === child.key,
    )
    const textField = type.textField
    const names = [
      ...type.fields.map((f) => f.name),
      ...(textField ? [textField.name] : []),
    ]
    const given = paragraphs[child.key]?.contentFields ?? {}
    const fieldValues: BlockFieldValue[] = []

    for (const [fieldName, input] of Object.entries(given)) {
      if (textField && fieldName === textField.name) {
        if (typeof input !== 'string' || !input.trim()) {
          errors.push(`${tag} ${fieldName}: its label, in plain words.`)
        } else if (
          textField.maxLength > 0 &&
          input.length > textField.maxLength
        ) {
          errors.push(
            `${tag} ${fieldName} has at most ${textField.maxLength} characters (it has ${input.length}).`,
          )
        } else {
          fieldValues.push({ fieldName, fieldValue: input })
        }
        continue
      }
      const field = type.fields.find((f) => f.name === fieldName)
      if (!field) {
        errors.push(
          `${tag} has no field ${fieldName}. It takes: ${names.join(', ')}.`,
        )
        continue
      }
      if (
        field.kind === 'link' &&
        textField &&
        typeof input === 'object' &&
        'uri' in input &&
        input.title !== undefined
      ) {
        errors.push(
          `${tag} ${fieldName} takes the URI alone: its label is ${textField.name}.`,
        )
        continue
      }
      const fieldValue = toFieldValue(field, input)
      if (fieldValue === null) {
        errors.push(
          `${tag} ${fieldName} ${JSON.stringify(input)}: ${describeValue(field)}.`,
        )
        continue
      }
      fieldValues.push({ fieldName, fieldValue })
    }

    if (!existing) {
      const path = `paragraphs.${child.key}.contentFields`
      for (const field of type.fields) {
        if (!(field.name in given)) {
          errors.push(
            `${tag} is new: ${path} needs ${field.name}, ${describeValue(field)}.`,
          )
        }
      }
      if (textField && !(textField.name in given)) {
        errors.push(
          `${tag} is new: ${path} needs ${textField.name}, its label in plain words.`,
        )
      }
    }

    children.push({
      bundle: child.bundle,
      blockUuid: existing?.uuid ?? crypto.randomUUID(),
      values: fieldValues,
      options: { [CHILD_KEY_OPTION]: child.key },
    })
  }

  if (errors.length) {
    return {
      error:
        'The composition was not saved. Fix all of these and try again:\n' +
        errors.map((e) => '- ' + e).join('\n'),
    }
  }
  return { children }
}
