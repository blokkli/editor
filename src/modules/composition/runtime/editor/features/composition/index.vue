<template>
  <Teleport to="#bk-banner-list">
    <Banner v-if="problem" id="composition-checks" scheme="yellow">
      <BannerInner icon="bk_mdi_warning" :text="problem" />
    </Banner>
  </Teleport>
</template>

<script lang="ts" setup>
import {
  defineBlokkliFeature,
  onBeforeUnmount,
  onMounted,
  ref,
  useBlokkli,
} from '#imports'
import { Banner, BannerInner } from '#blokkli/editor/components'
import { escapeHtml } from '#blokkli/editor/helpers/string'
import { compositionTextsResolver } from '../../texts'

defineBlokkliFeature({
  id: 'composition',
  label: 'Compositions',
  icon: 'bk_mdi_dashboard',
  description:
    'Tells the editor which texts each composition has, and checks at the start whether compositions can be shown: WebCrypto to verify their signatures, and style attributes under the Content-Security-Policy.',
})

const app = useBlokkli()
const { $t, types } = app

// Each composition's texts, edited as `<field>:<key>`.
const resolver = compositionTextsResolver(app)
types.addBlockTextsResolver(resolver)
onBeforeUnmount(() => types.removeBlockTextsResolver(resolver))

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
