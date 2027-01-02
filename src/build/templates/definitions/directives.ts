import { defineFileTemplate } from '../defineTemplate'

/**
 * Types blökkli's directives in templates, so their values are checked.
 */
export default defineFileTemplate('directives.d.ts', () => {
  return `import type { Directive } from 'vue'

declare module 'vue' {
  interface GlobalDirectives {
    /**
     * Marks the element that shows a text field, for inline editing in the
     * editor: by its name, \`v-blokkli-editable:field_title\`, or by an object
     * with its name, such as a fragment's text,
     * \`v-blokkli-editable="texts.title"\`.
     */
    vBlokkliEditable: Directive<HTMLElement, { name: string } | undefined>

    /**
     * Marks the element of a field that takes dropped content (an image, a
     * link): by its name, \`v-blokkli-droppable:field_image\`, or by an object
     * with its name.
     */
    vBlokkliDroppable: Directive<HTMLElement, { name: string } | undefined>

    /**
     * Marks a block's own control, such as a tab or a slider's arrow: while
     * editing, a click on it reaches it once its block is selected.
     */
    vBlokkliClickable: Directive<HTMLElement, undefined>
  }
}

export {}
`
})
