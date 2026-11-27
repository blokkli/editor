// The paragraphs a composition places, for the one mutation that writes it.
// Pure: the types come in as arguments.

import type {
  AddNewBlocksEventBlock,
  BlockFieldValue,
} from '#blokkli/editor/events'
import type { FieldListItem } from '#blokkli/types'
import type { CompositionChildValues } from '../shared/format'
import { CHILD_KEY_OPTION } from '../shared/markup'
import type { ChildField, ChildType } from './composition'

/** The forms of a link: an entity, a path without one, another site. */
const LINK_PATTERN =
  /^(?:entity:[a-z_]+\/\d+|internal:\/\S*|https?:\/\/\S+|mailto:\S+|tel:\S+)$/

function describeValue(field: ChildField): string {
  if (field.kind === 'link') {
    return 'a link URI: entity:node/12 (a page from search_content), entity:media/405 (a document from search_media), internal:/path, https://…, mailto: or tel:'
  }
  return field.targetType === 'media'
    ? 'the ID of a media item, from search_media'
    : `the ID of a ${field.targetType ?? 'referenced'} entity`
}

function toFieldValue(
  field: ChildField,
  value: string,
): BlockFieldValue['fieldValue'] | null {
  if (field.kind === 'link') return LINK_PATTERN.test(value) ? value : null
  return /^\d+$/.test(value) && field.targetType
    ? { entityType: field.targetType, entityId: value }
    : null
}

/**
 * The paragraphs a composition places after the change, for the one mutation:
 * one for each tag, by its key. A paragraph it has keeps its UUID, and an
 * attribute left out keeps its field's value; a new one gets a UUID and needs
 * every field. The paragraphs no tag refers to are left out: the mutation
 * deletes them.
 */
export function buildChildren(
  types: Record<string, ChildType>,
  /** The types the composition's field takes: none without a field. */
  allowed: string[],
  values: CompositionChildValues[],
  current: FieldListItem[],
): { children: AddNewBlocksEventBlock[] } | { error: string } {
  const errors: string[] = []
  const children: AddNewBlocksEventBlock[] = []
  for (const child of values) {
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
    const fields = type.fields
    const fieldValues: BlockFieldValue[] = []

    for (const [attribute, value] of Object.entries(child.fields)) {
      const field = fields.find((f) => f.attribute === attribute)
      if (!field) {
        errors.push(
          `${tag} has no attribute "${attribute}". It takes: ${['key', 'class', 'id', ...fields.map((f) => f.attribute)].join(', ')}${fields.some((f) => f.targetType === 'media') ? ', :image-style' : ''}.`,
        )
        continue
      }
      const fieldValue = toFieldValue(field, value)
      if (fieldValue === null) {
        errors.push(`${tag} ${attribute}="${value}": ${describeValue(field)}.`)
        continue
      }
      fieldValues.push({ fieldName: field.name, fieldValue })
    }

    if (!existing) {
      for (const field of fields) {
        if (!(field.attribute in child.fields)) {
          errors.push(
            `${tag} is new: it needs ${field.attribute}, ${describeValue(field)}.`,
          )
        }
      }
    }

    const textField = type.textField
    if (textField && child.text) {
      if (textField.maxLength > 0 && child.text.length > textField.maxLength) {
        errors.push(
          `${tag}: its text has at most ${textField.maxLength} characters (it has ${child.text.length}).`,
        )
      } else {
        fieldValues.push({ fieldName: textField.name, fieldValue: child.text })
      }
    } else if (textField && !existing) {
      errors.push(
        `${tag} is new: it needs its text between the tags, ${tag}…</${name}>.`,
      )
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
