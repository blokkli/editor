<template>
  <!-- Presentation attributes: the composition's CSS outweighs them. -->
  <SpriteSymbol :name width="1em" height="1em" fill="currentColor" />
</template>

<script lang="ts" setup>
import type { NuxtSvgSpriteSymbol } from '#nuxt-svg-icon-sprite/runtime'
import { SpriteSymbol } from '#components'

defineProps<{ name: NuxtSvgSpriteSymbol }>()
</script>
