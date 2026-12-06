import { computed, ref } from '#imports'
import type { Ref } from 'vue'
import { initialIndex, keyTarget, type KeyOptions } from './oneAtATime'
import { holderIndex, onReveal } from './reveal'

/**
 * The state and keys of a widget with triggers that show one item at a time
 * (`<Tabs>`, `<Choice>`): the active item, its state, and the arrow keys that
 * move it and the focus, as the WAI-ARIA tabs and radio group patterns do.
 */
export function useOneAtATime(options: {
  /** Each item's value. */
  values: () => string[]
  /** The value shown first. */
  initial: string | undefined
  /** The element around the triggers: its children are the triggers. */
  list: Readonly<Ref<HTMLElement | null>>
  /** The widget's root, for its direction. */
  root: Readonly<Ref<HTMLElement | null>>
  arrows?: KeyOptions['arrows']
}) {
  const active = ref(initialIndex(options.values(), options.initial))

  /** The active item, within the items there are (while editing, they change). */
  const current = computed(() =>
    Math.min(active.value, Math.max(options.values().length - 1, 0)),
  )

  // While editing, the item of a block selected elsewhere. The panels are the
  // root's children, in the items' order.
  onReveal((element) => {
    const panels = options.root.value?.querySelectorAll(
      ':scope > [data-part="panel"]',
    )
    const index = panels ? holderIndex(panels, element) : -1
    if (index !== -1) active.value = index
  })

  function stateOf(index: number) {
    return index === current.value ? 'active' : 'inactive'
  }

  function onKeydown(e: KeyboardEvent, index: number) {
    const rtl = options.root.value
      ? getComputedStyle(options.root.value).direction === 'rtl'
      : false
    const target = keyTarget(index, options.values().length, e.key, {
      loop: true,
      rtl,
      arrows: options.arrows,
    })
    if (target === null) return
    e.preventDefault()
    active.value = target
    // By index: the list's children are the triggers, in order.
    const trigger = options.list.value?.children[target]
    if (trigger instanceof HTMLElement) trigger.focus()
  }

  return { active, current, stateOf, onKeydown }
}
