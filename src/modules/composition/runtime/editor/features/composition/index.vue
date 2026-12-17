<template>
  <Teleport to="#bk-banner-list">
    <Banner v-if="problem" id="composition-checks" scheme="yellow">
      <BannerInner icon="bk_mdi_warning" :text="problem" />
    </Banner>
    <Banner v-if="frameProblem" id="composition-frame" scheme="yellow">
      <BannerInner icon="bk_mdi_warning" :text="frameProblem" />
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
import { getAvailableOptions } from '#blokkli/editor/helpers/options'
import { tokens } from '#blokkli-build/composition-definitions'
import { compositionBundles } from '#blokkli-build/composition-children'
import { compositionTextsResolver } from '../../texts'
import { canWriteCompositions } from '../../../agent/composition'
import { frameProblems } from '../../../shared/frame'
import { closeMeasurePage } from '../../measure/page'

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

// The page the writes measure on, opened by the first: gone with the editor.
onBeforeUnmount(closeMeasurePage)

/** What keeps compositions from being shown as they should, escaped. */
const problem = ref<string | null>(null)

/**
 * The values of the option that picks the frame, for a type of composition:
 * null when the type doesn't have it as radios.
 */
function frameOptionValues(bundle: string, option: string): string[] | null {
  const definition = app.definitions.getDefaultDefinition(bundle)
  const found = getAvailableOptions(
    definition?.options,
    definition?.globalOptions as string[] | undefined,
    app.definitions.globalOptions.value as Parameters<
      typeof getAvailableOptions
    >[2],
  ).find((item) => item.property === option)
  return found?.option.type === 'radios'
    ? Object.keys(found.option.options)
    : null
}

/**
 * Where the frames in tokens.ts don't match the option that picks them, for
 * who writes compositions: their images are then sized for the widest frame.
 * Escaped.
 */
const frameProblem = ref<string | null>(null)

onMounted(() => {
  checkFrame()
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

function checkFrame() {
  const option =
    tokens.frame && 'option' in tokens.frame ? tokens.frame.option : null
  if (!option || !canWriteCompositions(app)) return
  for (const bundle of compositionBundles) {
    const found = frameProblems(tokens.frame, frameOptionValues(bundle, option))
    if (!found) continue
    frameProblem.value = escapeHtml(
      found.missingOption
        ? $t(
            'compositionCheckFrameOption',
            "The frames in tokens.ts are picked by the option @option, which the composition block type doesn't have: the images of compositions are sized for the widest frame.",
          ).replace('@option', option)
        : $t(
            'compositionCheckFrameValues',
            "The frames in tokens.ts don't match the values of the composition's option @option: @values. A value without a frame gets the widest.",
          )
            .replace('@option', option)
            .replace('@values', found.values.join(', ')),
    )
    return
  }
}
</script>
