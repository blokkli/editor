<template>
  <div class="bk bk-block-not-implemented">
    <Icon name="bk_mdi_warning" />
    <div>{{ text }}</div>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'

// Why a composition isn't shown, or shown without its CSS: in the canvas, while
// editing only. Visitors get nothing.
const props = defineProps<{
  reason: 'invalid' | 'revoked' | 'newer' | 'unsupported'
}>()

const { $t } = useBlokkli()

const text = computed(() => {
  switch (props.reason) {
    case 'invalid':
      return $t(
        'compositionNoticeInvalid',
        "This composition isn't shown: its signature doesn't verify. Someone who may write compositions can compile it again when editing it.",
      )
    case 'revoked':
      return $t(
        'compositionNoticeRevoked',
        'This composition was signed with a revoked key and is shown without its styles. Someone who may write compositions can compile it again when editing it.',
      )
    case 'newer':
      return $t(
        'compositionNoticeNewer',
        'This composition comes from a newer version of the editor: reload the page.',
      )
    case 'unsupported':
      return $t(
        'compositionNoticeUnsupported',
        'Compositions are only shown on an https address: this browser can only check their signature there.',
      )
  }
  return ''
})
</script>
