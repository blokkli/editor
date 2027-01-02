import type { EntityTypeRestriction } from '#blokkli/editor/types/definitions'
import type { UpdateEntityFieldValueEvent } from '#blokkli/editor/adapter'

export type EditableFieldType = 'plain' | 'markup' | 'table' | 'frame'

export type EditableFieldConfig = {
  name: string
  entityType: string
  entityBundle: string
  label: string
  type: EditableFieldType
  required: boolean
  maxLength: number

  /**
   * The user may not change the field: the editor doesn't open it, and
   * neither translations nor the agent write it.
   */
  readOnly?: boolean
}

/**
 * A field that holds texts by key, as compositions and fragments do.
 *
 * Each of its texts is edited as a field of its own, named `<field>:<key>`
 * (`field_texts:title`). Which keys a block has comes from the block, not from
 * its bundle (see `types.addBlockTextsResolver`).
 */
export type TextsFieldConfig = {
  name: string
  entityType: string
  entityBundle: string
  label: string

  /**
   * The maximum number of characters of a text.
   */
  maxLength: number

  /**
   * The field takes markup texts, edited in a frame (`buildEditableFrameUrl`).
   * Without it, the editor shows a markup text, but doesn't open it.
   */
  markup?: boolean

  /**
   * The user may not change the field's texts.
   */
  readOnly?: boolean
}

export type DroppableFieldConfig = {
  type: 'reference' | 'link'
  name: string
  label: string
  entityType: string
  entityBundle: string
  allowed: EntityTypeRestriction[]
  cardinality: number
  required: boolean

  /**
   * Whether the value can differ per language. If it does, the editor asks
   * whether a drop changes it in every language. Never asks when not set.
   */
  isTranslatable?: boolean

  /**
   * The user may not change the field: the editor doesn't open it, and it
   * takes no drops.
   */
  readOnly?: boolean
}

export type UpdateFieldValueEvent = {
  uuid: string
  fieldName: string
  fieldValue: string
}

export type UpdateFieldValueBatchedEvent = {
  items: UpdateFieldValueEvent[]
  entityItems: UpdateEntityFieldValueEvent[]
}

type AdapterBuildEditableFrameUrl = {
  fieldName: string
  uuid?: string
}

declare module '#blokkli/editor/adapter' {
  interface BlokkliAdapter<T> {
    /**
     * Get the editable field configurations.
     */
    getEditableFieldConfig?: () => Promise<EditableFieldConfig[]>

    /**
     * Get the fields that hold texts by key.
     */
    getTextsFieldConfig?: () => Promise<TextsFieldConfig[]>

    /**
     * Get the droppable field configurations.
     */
    getDroppableFieldConfig?: () => Promise<DroppableFieldConfig[]>

    /**
     * Update the value of a single block field.
     */
    updateFieldValue?: (
      e: UpdateFieldValueEvent,
    ) => Promise<MutationResponseLike<T>> | undefined

    /**
     * Update the value of a single entity field.
     */
    updateEntityFieldValue?: (
      e: UpdateEntityFieldValueEvent,
    ) => Promise<MutationResponseLike<T>> | undefined

    /**
     * Update the values of multiple block and entity fields in a single batch.
     */
    updateFieldValueBatched?: (
      e: UpdateFieldValueBatchedEvent,
    ) => Promise<MutationResponseLike<T>> | undefined

    /**
     * Build the iframe URL for an editable of type "frame".
     */
    buildEditableFrameUrl?: (
      e: AdapterBuildEditableFrameUrl,
    ) => string | undefined
  }
}
