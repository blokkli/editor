<template>
  <Teleport to="#bk-canvas-overlay">
    <div
      v-if="tooltipHighlights.length"
      v-show="showTooltip"
      class="bk fixed top-0 left-0 z-analyze-tooltip flex flex-row -mt-25 shadow-lg"
      data-test="highlight-tooltip"
      :style="{
        transform: `translate(${tooltipPosition.x}px, ${tooltipPosition.y}px)`,
      }"
      @pointerenter="isTooltipHovered = true"
      @pointerleave="isTooltipHovered = false"
    >
      <button
        v-for="(highlight, i) in tooltipHighlights"
        :key="i"
        class="cursor-pointer relative flex items-center gap-5 px-8 h-25 text-xs font-semibold whitespace-nowrap bg-scheme-normal text-scheme-text bk-highlight-tooltip-item group/tooltip"
        :class="'bk-scheme-' + highlight.color"
        @click.prevent="onTooltipItemClick(highlight)"
      >
        <Icon :name="highlight.icon" class="size-15" />
        <span>{{ highlight.label }}</span>
        <Tooltip
          v-if="highlight.description"
          :label="highlight.description"
          placement="center-before"
        />
      </button>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { useBlokkli, computed, ref } from '#imports'
import type { BufferInfo, TwglHelpers } from '#blokkli/editor/libraries/twgl'
import vs from './vertex.glsl?raw'
import fs from './fragment.glsl?raw'
import { RectangleBufferCollector } from '#blokkli/editor/helpers/webgl'
import { toShaderColor } from '#blokkli/editor/helpers/color'
import { defineRenderer, onBlokkliEvent } from '#blokkli/editor/composables'
import type { Rectangle } from '#blokkli/editor/types/geometry'
import type { HighlightItem } from '#blokkli/editor/providers/plugin'
import type { RGB } from '../../../../../global/types/theme'
import { Icon, Tooltip } from '#blokkli/editor/components'

const { animation, ui, theme, selection, plugins, dom, blocks, state } =
  useBlokkli()

const showTooltip = computed(() => {
  return (
    !ui.isChangingOptions.value &&
    !selection.isMultiSelecting.value &&
    !selection.activeEditableLabel.value &&
    !selection.isDragging.value
  )
})

const COLOR_PRIORITY: Record<string, number> = {
  red: 2,
  yellow: 1,
}

type HighlightRectangle = Rectangle & {
  id: string
  index: number
}

type ResolvedHighlightGroup = {
  element: HTMLElement
  highlights: HighlightItem[]
  uuids: string[]
  color1: RGB
  color2: RGB
}

function resolveHighlightElement(item: HighlightItem): HTMLElement | null {
  if (item.element) {
    return item.element
  }
  if (item.uuid) {
    const block = blocks.getBlock(item.uuid)
    if (block) {
      return dom.getDragElement(block) ?? null
    }
  }
  return null
}

function getColorsForGroup(highlights: HighlightItem[]): [RGB, RGB] {
  const uniqueColors = [...new Set(highlights.map((h) => h.color))].sort(
    (a, b) => (COLOR_PRIORITY[b] || 0) - (COLOR_PRIORITY[a] || 0),
  )

  const color1 = colorToRGB(uniqueColors[0]!)
  const color2 = uniqueColors.length > 1 ? colorToRGB(uniqueColors[1]!) : color1

  return [color1, color2]
}

function colorToRGB(color: string): RGB {
  if (color === 'red') {
    return theme.red.value.normal
  }
  return theme.yellow.value.normal
}

const groups = computed<ResolvedHighlightGroup[]>(() => {
  const allHighlights = plugins.get('highlight')
  const elementMap = new Map<HTMLElement, HighlightItem[]>()

  for (const highlight of allHighlights) {
    const el = resolveHighlightElement(highlight)
    if (!el) {
      continue
    }
    const existing = elementMap.get(el)
    if (existing) {
      existing.push(highlight)
    } else {
      elementMap.set(el, [highlight])
    }
  }

  const result: ResolvedHighlightGroup[] = []
  for (const [element, highlights] of elementMap) {
    const [color1, color2] = getColorsForGroup(highlights)
    const uuids = [
      ...new Set(highlights.map((h) => h.uuid).filter((u): u is string => !!u)),
    ]
    result.push({ element, highlights, uuids, color1, color2 })
  }

  return result
})

/** A highlighted element that isn't its block's drag element, as measured. */
type MeasuredChild = {
  /** The block that holds it, if any. */
  blockUuid: string | undefined
  /** The time of the block's rectangle it was measured with; 0 without one. */
  time: number
  /** Relative to the block's rectangle; the artboard's without one. */
  rect: Rectangle
}

/**
 * The boxes last drawn, as a key: the cache isn't reactive, and the tooltip
 * follows its outline when it moves under a pointer that stays.
 */
const drawnKey = ref('')

class HighlightsRectangleBufferCollector extends RectangleBufferCollector<HighlightRectangle> {
  prevKey = ''
  rectCache = new Map<HTMLElement, Rectangle | null>()
  children = new Map<HTMLElement, MeasuredChild>()
  color1Data: number[] = []
  color2Data: number[] = []
  activeData: number[] = []

  clearCache() {
    this.rectCache.clear()
    this.children.clear()
    this.prevKey = ''
  }

  /**
   * Where a highlighted element inside a block is (an image, a text): relative
   * to the block's rectangle, which the observers keep up to date, so it moves
   * with the block. Measured again when the block's rectangle was: its size
   * changed (an image that loaded late, an opened panel), or it was measured
   * anew. Outside any block: measured once, until clearCache.
   */
  measureChild(element: HTMLElement): Rectangle {
    let child = this.children.get(element)
    const blockUuid = child ? child.blockUuid : dom.getClosestBlockUuid(element)
    const blockRect = blockUuid ? dom.getBlockRect(blockUuid) : undefined

    if (!blockRect) {
      if (!child || child.time) {
        child = { blockUuid, time: 0, rect: ui.getAbsoluteElementRect(element) }
        this.children.set(element, child)
      }
      return child.rect
    }

    if (!child || child.time !== blockRect.time) {
      const rect = ui.getAbsoluteElementRect(element)
      child = {
        blockUuid,
        time: blockRect.time,
        rect: {
          x: rect.x - blockRect.x,
          y: rect.y - blockRect.y,
          width: rect.width,
          height: rect.height,
        },
      }
      this.children.set(element, child)
    }

    return {
      x: blockRect.x + child.rect.x,
      y: blockRect.y + child.rect.y,
      width: child.rect.width,
      height: child.rect.height,
    }
  }

  override reset() {
    super.reset()
    this.color1Data = []
    this.color2Data = []
    this.activeData = []
  }

  addHighlightRectangle(
    rect: Omit<HighlightRectangle, 'index'>,
    color1: RGB,
    color2: RGB,
    active: boolean,
  ) {
    this.addRectangle(rect, 0)

    // Add per-vertex color data (4 vertices per rect).
    const c1 = toShaderColor(color1)
    const c2 = toShaderColor(color2)
    const a = active ? 1.0 : 0.0
    for (let v = 0; v < 4; v++) {
      this.color1Data.push(c1[0], c1[1], c1[2])
      this.color2Data.push(c2[0], c2[1], c2[2])
      this.activeData.push(a)
    }
  }

  override createBufferInfo(
    gl: WebGLRenderingContext,
    twgl: TwglHelpers,
  ): BufferInfo {
    return twgl.createBufferInfoFromArrays(gl, {
      a_position: {
        numComponents: 3,
        data: this.positions,
        type: gl.FLOAT,
      },
      a_rect_id: {
        numComponents: 1,
        data: this.rectId,
        type: gl.FLOAT,
      },
      a_state: {
        numComponents: 1,
        data: this.state,
        type: gl.FLOAT,
      },
      a_rect_type: {
        numComponents: 1,
        data: this.types,
        type: gl.FLOAT,
      },
      a_rect_radius: {
        numComponents: 4,
        data: this.radius,
        type: gl.FLOAT,
      },
      a_quad: {
        numComponents: 4,
        data: this.quad,
        type: gl.FLOAT,
      },
      a_color1: {
        numComponents: 3,
        data: this.color1Data,
        type: gl.FLOAT,
      },
      a_color2: {
        numComponents: 3,
        data: this.color2Data,
        type: gl.FLOAT,
      },
      a_active: {
        numComponents: 1,
        data: this.activeData,
        type: gl.FLOAT,
      },
      indices: this.indices,
    })
  }

  getBufferInfo(
    gl?: WebGLRenderingContext,
    twgl?: TwglHelpers,
    force?: boolean,
  ): {
    info: BufferInfo | null
    hasChanged: boolean
  } {
    const activeId = ui.activeHighlightId.value
    const key =
      activeId +
      '_' +
      groups.value
        .map((group, index) => {
          const colors = group.highlights.map((h) => h.color).join(',')

          // If the highlight element IS the block's drag element, use the
          // observer-driven rect (no per-frame getBoundingClientRect).
          // Otherwise the highlight targets a child element (e.g. a text
          // span inside the block) and we must measure that element directly.
          const uuid = group.uuids[0]
          if (uuid) {
            const block = blocks.getBlock(uuid)
            const dragEl = block ? dom.getDragElement(block) : null
            if (dragEl && dragEl === group.element) {
              const blockRect = dom.getBlockRect(uuid)
              if (blockRect) {
                this.rectCache.set(group.element, blockRect)
                return `${index}_${blockRect.time}_${colors}`
              }
            }
          }

          const rect = this.measureChild(group.element)
          this.rectCache.set(group.element, rect)
          return `${index}_${rect.x}_${rect.y}_${rect.width}_${rect.height}_${colors}`
        })
        .join('_')

    const hasChanged = force || this.prevKey !== key

    if (hasChanged) {
      this.reset()

      for (let i = 0; i < groups.value.length; i++) {
        const group = groups.value[i]!
        const id = `highlight_${i}`

        if (this.added.has(id)) {
          continue
        }

        const rect = this.rectCache.get(group.element)
        if (!rect) {
          continue
        }

        const isActive =
          !!activeId && group.highlights.some((h) => h.id === activeId)

        this.addHighlightRectangle(
          {
            id,
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
          group.color1,
          group.color2,
          isActive,
        )
      }

      this.prevKey = key
      drawnKey.value = key
    }

    if (hasChanged && gl && twgl) {
      this.bufferInfo = this.createBufferInfo(gl, twgl)
    }

    return { info: this.bufferInfo, hasChanged }
  }
}

const { collector } = await defineRenderer('highlights-overlay', {
  zIndex: 500,
  collector: () => new HighlightsRectangleBufferCollector(),
  program: () => ({ shaders: [vs, fs] }),
  enabled: () =>
    !selection.isMultiSelecting.value &&
    !selection.isDragging.value &&
    !ui.isChangingOptions.value &&
    !selection.activeEditableLabel.value &&
    !ui.isApproving.value,
  render: (_ctx, gl, program, twgl) => {
    gl.useProgram(program.program)

    const { info } = collector.getBufferInfo(gl, twgl)

    if (!info) {
      return
    }

    twgl.setUniforms(program, {
      u_opacity: 1.0,
    })
    animation.setSharedUniforms(gl, program)

    twgl.setBuffersAndAttributes(gl, program, info)
    twgl.drawBufferInfo(gl, info, gl.TRIANGLES)
  },
  renderFallback: (ctx, ctx2d) => {
    collector.getBufferInfo()

    if (groups.value.length === 0) {
      return
    }

    const borderRadius = 4 * ctx.dpi
    const lineWidth = 2 * ctx.dpi
    const activeLineWidth = 4 * ctx.dpi
    const activeId = ui.activeHighlightId.value

    for (let i = 0; i < groups.value.length; i++) {
      const group = groups.value[i]!
      const rect = collector.rectCache.get(group.element)
      if (!rect) {
        continue
      }

      const isActive =
        !!activeId && group.highlights.some((h) => h.id === activeId)

      const x = (rect.x * ctx.artboardScale + ctx.artboardOffset.x) * ctx.dpi
      const y = (rect.y * ctx.artboardScale + ctx.artboardOffset.y) * ctx.dpi
      const width = rect.width * ctx.artboardScale * ctx.dpi
      const height = rect.height * ctx.artboardScale * ctx.dpi

      ctx2d.lineWidth = isActive ? activeLineWidth : lineWidth
      ctx2d.strokeStyle = `rgb(${group.color1[0]}, ${group.color1[1]}, ${group.color1[2]})`
      ctx2d.beginPath()
      ctx2d.roundRect(x, y, width, height, borderRadius)
      ctx2d.stroke()
    }
  },
})

onBlokkliEvent('ui:resized', function () {
  collector.clearCache()
  collector.reset()
})

onBlokkliEvent('state:reloaded', function () {
  collector.clearCache()
  collector.reset()
})

onBlokkliEvent('option:finish-change', () => {
  collector.clearCache()
  collector.reset()
})

// Hover detection.
const hoveredGroupIndex = ref<number | null>(null)
const isTooltipHovered = ref(false)
let pendingIndex: number | null = null
let pendingChangedAt = 0
const ANCESTOR_DELAY = 150

const tooltipHighlights = computed<HighlightItem[]>(() => {
  if (hoveredGroupIndex.value === null) {
    return []
  }
  const group = groups.value[hoveredGroupIndex.value]
  return group ? group.highlights : []
})

const tooltipPosition = computed<{ x: number; y: number }>(() => {
  void drawnKey.value
  if (hoveredGroupIndex.value === null) {
    return { x: 0, y: 0 }
  }
  const group = groups.value[hoveredGroupIndex.value]
  if (!group) {
    return { x: 0, y: 0 }
  }
  const rect = collector.rectCache.get(group.element)
  if (!rect) {
    return { x: 0, y: 0 }
  }
  const scale = ui.artboardScale.value
  const offset = ui.artboardOffset.value
  return {
    x: rect.x * scale + offset.x,
    y: rect.y * scale + offset.y,
  }
})

function onTooltipItemClick(highlight: HighlightItem) {
  highlight.onClick()
}

onBlokkliEvent('canvas:draw', (e) => {
  const artboardX = (e.mouseX - e.artboardOffset.x) / e.artboardScale
  const artboardY = (e.mouseY - e.artboardOffset.y) / e.artboardScale

  // If the mouse is over the tooltip DOM element, keep the current hover.
  if (isTooltipHovered.value) {
    return
  }

  // Find all matching groups and pick the deepest/most specific one.
  // Prefer isChildOf for hierarchy, fall back to smallest area for same-block targets.
  let bestIndex: number | null = null
  let bestUuid: string | null = null
  let bestArea = Infinity

  for (let i = 0; i < groups.value.length; i++) {
    const group = groups.value[i]!
    const rect = collector.rectCache.get(group.element)
    if (!rect) {
      continue
    }

    if (
      artboardX >= rect.x &&
      artboardX <= rect.x + rect.width &&
      artboardY >= rect.y &&
      artboardY <= rect.y + rect.height
    ) {
      if (bestIndex === null) {
        bestIndex = i
        bestUuid = group.uuids[0] ?? null
        bestArea = rect.width * rect.height
        continue
      }

      const uuid = group.uuids[0]

      // Different blocks: use hierarchy check.
      if (uuid && bestUuid && uuid !== bestUuid) {
        if (state.isChildOf(uuid, bestUuid)) {
          bestIndex = i
          bestUuid = uuid
          bestArea = rect.width * rect.height
        }
        continue
      }

      // Same block (or no UUID): pick the smallest rect.
      const area = rect.width * rect.height
      if (area < bestArea) {
        bestIndex = i
        bestUuid = uuid ?? null
        bestArea = area
      }
    }
  }

  if (bestIndex === hoveredGroupIndex.value) {
    pendingIndex = bestIndex
    return
  }

  // Delay when switching to a group whose element contains the current
  // group's element. This covers both ancestor blocks (parent wraps child
  // in the DOM) and same-block highlights where the block-level element
  // contains smaller child elements (e.g. text spans). Prevents flickering
  // when the cursor crosses gaps between siblings.
  let needsDelay = false
  if (bestIndex !== null && hoveredGroupIndex.value !== null) {
    const currentEl = groups.value[hoveredGroupIndex.value]?.element
    const nextEl = groups.value[bestIndex]?.element
    if (currentEl && nextEl && nextEl.contains(currentEl)) {
      needsDelay = true
    }
  }

  if (needsDelay) {
    if (bestIndex !== pendingIndex) {
      pendingIndex = bestIndex
      pendingChangedAt = e.time
    }
    if (e.time - pendingChangedAt >= ANCESTOR_DELAY) {
      hoveredGroupIndex.value = pendingIndex
    }
  } else {
    pendingIndex = bestIndex
    hoveredGroupIndex.value = bestIndex
  }
})

onBlokkliEvent('window:clickAway', () => {
  hoveredGroupIndex.value = null
})
</script>

<script lang="ts">
export default {
  name: 'HighlightsRenderer',
}
</script>
