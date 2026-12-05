import type { AddNewBlocksEventBlock } from '#blokkli/editor/events'
import type { BlokkliItemHost } from '#blokkli/editor/types/field'

/**
 * A composition's whole state: its signed output, its source and every child
 * it places. A child it has gets the given values and options, a new one is
 * created, and one the list leaves out is removed.
 */
export type UpdateCompositionEvent = {
  /** The composition paragraph. */
  uuid: string
  /** The option that holds the signed output, and its new value. */
  optionKey: string
  value: string
  /**
   * The source, which the backend stores beside the output: pages don't load
   * it, the editor does (`getCompositionSource`).
   */
  source: string
  /** The field of the children. */
  fieldName: string
  children: AddNewBlocksEventBlock[]
}

/** A new composition, with its whole state, in one mutation. */
export type AddCompositionEvent = Omit<UpdateCompositionEvent, 'uuid'> & {
  /** Where it goes, after which block (first without). */
  host: BlokkliItemHost
  afterUuid: string | null
  /** The new composition paragraph. */
  uuid: string
  bundle: string
}

// MutationResponseLike is the adapter module's own: in scope here.
declare module '#blokkli/editor/adapter' {
  interface BlokkliAdapter<T> {
    /**
     * Sets a composition's output, its source and its children in one
     * mutation.
     */
    updateComposition?: (
      e: UpdateCompositionEvent,
    ) => Promise<MutationResponseLike<T>>

    /**
     * Adds a composition with its output, its source and its children in one
     * mutation.
     */
    addComposition?: (
      e: AddCompositionEvent,
    ) => Promise<MutationResponseLike<T>>

    /**
     * A composition's source, as the edit state has it, or null for one
     * without (or that isn't there). Rejects when the user may not edit the
     * page.
     */
    getCompositionSource?: (uuid: string) => Promise<string | null>
  }
}
