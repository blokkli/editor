import type { Component } from 'vue'

/**
 * What the editor asks of a page in the measuring mode
 * (`?blokkliMeasure=<entity uuid>`): one field renders the measuring component
 * of a complex option type, with these props, in place of its blocks. Every
 * other field of the entity renders nothing.
 */
export type MeasureRequest = {
  /** The UUID of the entity whose field renders it. */
  host: string

  /** The field's name. */
  field: string

  /** The complex option type whose measuring component renders. */
  type: string

  /** The component's props. */
  props: Record<string, unknown>
}

/**
 * `window.__blokkliMeasure` on a page in the measuring mode: the editor calls
 * it in a frame of the same origin.
 */
export type MeasureApi = {
  /**
   * Renders the request. Resolves with the component's element once it's
   * ready to measure; rejects when a later request replaces it.
   */
  render(request: MeasureRequest): Promise<HTMLElement>
}

/** The request a field renders, with the component that renders it. */
export type MeasureTarget = MeasureRequest & {
  /** Counts the requests: a new one mounts the component anew. */
  id: number
  component: Component
  /** The component's `ready` event, with its element. */
  ready: (el: HTMLElement) => void
}

declare global {
  interface Window {
    __blokkliMeasure?: MeasureApi
  }
}
