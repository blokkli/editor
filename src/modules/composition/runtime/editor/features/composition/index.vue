<template>
  <Teleport to="#bk-banner-list">
    <Banner v-if="problem" id="composition-checks" scheme="yellow">
      <BannerInner icon="bk_mdi_warning" :text="problem" />
    </Banner>
  </Teleport>
</template>

<script lang="ts" setup>
import { defineBlokkliFeature, onMounted, ref, useBlokkli } from '#imports'
import { Banner, BannerInner } from '#blokkli/editor/components'
import { defineRenderer } from '#blokkli/editor/composables'
import { escapeHtml } from '#blokkli/editor/helpers/string'

defineBlokkliFeature({
  id: 'composition',
  label: 'Compositions',
  icon: 'bk_mdi_dashboard',
  description:
    'Checks at the start whether compositions can be shown: WebCrypto to verify their signatures, and style attributes under the Content-Security-Policy. Passes clicks on the buttons of mechanics (triggers, previous, next, dots) of a selected composition through to them.',
})

/**
 * A button of a mechanic in a composition (a trigger, previous, next, a dot):
 * the agent writes no <button> and no data-* attribute, so only ours carry
 * data-part. Not one inside a placed paragraph, whose component may use the
 * attribute too.
 */
const BUTTON = '[data-bkc] button[data-part]:not([data-bkc-child] *)'

const { $t, selection, animation } = useBlokkli()

/**
 * The button of ours under the pointer, in a selected composition: the first
 * click selects the composition, as for any block. Found by its rectangle:
 * while editing, the page takes no pointer events, so elementsFromPoint()
 * doesn't see it.
 */
function buttonAt(x: number, y: number): HTMLElement | null {
  for (const button of document.querySelectorAll<HTMLElement>(BUTTON)) {
    const r = button.getBoundingClientRect()
    if (
      !r.width ||
      !r.height ||
      x < r.left ||
      x > r.right ||
      y < r.top ||
      y > r.bottom
    ) {
      continue
    }
    const uuid = button.closest('[data-bk-uuid]')?.getAttribute('data-bk-uuid')
    return uuid && selection.uuids.value.includes(uuid) ? button : null
  }
  return null
}

// The editor's canvas lies over the page and takes every click, so a
// mechanic's button would never get one. A renderer that draws nothing claims
// the clicks on them, before the canvas selects or counts a double click (which
// would open the composition's source): only the button gets them.
void defineRenderer('composition-buttons', {
  zIndex: 0,
  collector: () => null,
  render: () => {},
  cursor: () => {
    const { x, y } = animation.getMouseCoords()
    return buttonAt(x, y) ? 'pointer' : null
  },
  onClick: ({ mouse }) => {
    const button = buttonAt(mouse.x, mouse.y)
    if (!button) return false
    button.click()
    return true
  },
})

/** What keeps compositions from being shown as they should, escaped. */
const problem = ref<string | null>(null)

onMounted(() => {
  // On an http origin there is no crypto.subtle: no signature can be checked,
  // so the browser shows no composition.
  if (!globalThis.crypto?.subtle) {
    problem.value = escapeHtml(
      $t(
        'compositionCheckNoCrypto',
        'Compositions are not shown: this browser can only check their signatures on an https address.',
      ),
    )
    return
  }

  // The editor never sees a violation: its client sets styles through the
  // CSSOM, which the policy doesn't cover. Only style attributes from the HTML
  // parser or setAttribute() are blocked, as on server-rendered pages.
  const probe = document.createElement('div')
  probe.hidden = true
  probe.setAttribute('style', '--bk-probe: 1')
  document.body.appendChild(probe)
  const value = getComputedStyle(probe).getPropertyValue('--bk-probe').trim()
  probe.remove()
  if (value !== '1') {
    problem.value = escapeHtml(
      $t(
        'compositionCheckStyleAttributes',
        "The site's Content-Security-Policy blocks style attributes: compositions rendered on the server lose them. Allow them with style-src-attr 'unsafe-inline'.",
      ),
    )
  }
})
</script>
