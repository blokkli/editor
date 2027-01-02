<template>
  <!--
    Out of sight, and no part of the page's layout. The style too: the site's
    styles for a child of the field's element would show it.
  -->
  <div hidden :style="{ display: 'none !important' }" data-test="pager-others">
    <BlokkliItem v-for="item in items" :key="item.uuid" v-bind="item" />
  </div>
</template>

<script setup lang="ts">
import { provide } from '#imports'
import type { FieldListItemTyped } from '#blokkli-build/generated-types'
import {
  INJECT_FIELD_USES_PROXY,
  INJECT_IS_EDITING,
  INJECT_IS_NOT_SHOWN,
  INJECT_IS_OUTSIDE_STATE,
} from '#blokkli/helpers/injections'
import BlokkliItem from './../../../../components/BlokkliItem.vue?blokkliEditing=true'

/**
 * The blocks of a field in proxy mode that the field doesn't show, rendered
 * out of sight: the field shows one block, and what reads the page (the
 * analyzers, the agent) reads all of them, whichever one that is.
 *
 * They render as on the site: nothing in them is registered or edited, and
 * their pages in the band stand in for them. Their elements say whose they are
 * (`NOT_SHOWN_ATTRIBUTE`). A block gets its index and its parent's type from
 * the field, as in the field's slot.
 */
defineProps<{
  items: FieldListItemTyped[]
}>()

provide(INJECT_IS_OUTSIDE_STATE, true)
provide(INJECT_IS_EDITING, false)
provide(INJECT_FIELD_USES_PROXY, true)
provide(INJECT_IS_NOT_SHOWN, true)
</script>
