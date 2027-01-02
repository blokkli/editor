import {
  reactive,
  ref,
  computed,
  shallowReactive,
  type ComputedRef,
  onMounted,
  onBeforeUnmount,
} from '#imports'
import type { EntityContext } from '#blokkli/types'
import { falsy, onlyUnique } from '#blokkli/helpers'
import type { UiProvider } from './ui'
import { cloneWithInlineStyles } from '../helpers/dom'
import { orderBlockElements } from '../helpers/blockOrder'
import { isInsideRect, MIN_RECT_SIZE } from '../helpers/geometry'
import {
  onBlokkliEvent,
  useDelayedIntersectionObserver,
} from '#blokkli/editor/composables'
import {
  CLICKABLE_ATTRIBUTE,
  KEEPS_SELECTION_ATTRIBUTE,
} from '#blokkli/helpers/directiveEntity'
import type { DebugProvider } from './debug'
import type { StateProvider } from './state'
import type { ElementProvider } from './element'
import type { BlokkliEventBus } from '#blokkli/editor/events'
import type { Coord, Rectangle } from '../types/geometry'
import type { DraggableExistingBlock, DraggableItem } from '../types/draggable'
import type {
  RegisteredField,
  RegisterFieldData,
  RenderedFieldListItem,
} from '../types/field'
import type { BlokkliFragmentName } from '#blokkli-build/definitions'

type RegisteredFieldType = {
  entityType: string
  entityBundle: string
  fieldName: string
}

type MeasuredBlockRect = Rectangle & { time: number }

/**
 * An area where the pointer finds a block.
 */
export type BlockPointerArea = {
  /** Unique per area: a block can have two, its element and a stand-in. */
  id: string

  /** The block's UUID. */
  uuid: string

  /** The area's rectangle, in artboard coordinates. */
  rect: Rectangle

  /** The element of the area. */
  element: HTMLElement
}

export type DomProvider = {
  /**
   * Get the bounding client rect for an element.
   *
   * Wrapper around `getBoundingClientRect()` with debug logging.
   */
  getBoundingClientRect: (element: HTMLElement) => DOMRect

  /**
   * Return a copy of a draggable item's element, for the drag overlay.
   *
   * @param item - The dragged item
   * @param checkSize - Whether a large element gets a cheaper copy
   * @param startCoords - Where the drag started, relative to the viewport (see
   * getDragImageElement)
   */
  getDropElementClone(
    item: DraggableItem | RenderedFieldListItem,
    checkSize?: boolean,
    startCoords?: Coord,
  ): Element | undefined

  /**
   * Register a block element for observation and tracking.
   *
   * Starts observing the element with IntersectionObserver and ResizeObserver
   * to track visibility and dimensions.
   *
   * @param key - Unique key identifying the block's location (field + index)
   * @param uuid - The block's UUID
   * @param el - The block's root HTML element
   */
  registerBlock: (key: string, uuid: string, el: HTMLElement | null) => void

  /**
   * Unregister a block element from observation.
   *
   * Stops observing the element and removes it from tracking.
   *
   * @param key - Unique key identifying the block's location
   * @param uuid - The block's UUID
   */
  unregisterBlock: (key: string, uuid: string) => void

  /**
   * Register a field element for observation.
   *
   * Starts observing the field element with IntersectionObserver to track
   * visibility and position.
   *
   * @param entity - The entity context (UUID, type, bundle)
   * @param fieldName - The field's machine name
   * @param instance - The field's HTML element
   * @param data - Additional field registration data
   */
  registerField: (
    entity: EntityContext,
    fieldName: string,
    instance: HTMLElement,
    data: RegisterFieldData,
  ) => void

  /**
   * Update the element reference for an already registered field.
   *
   * Stops observing the old element and starts observing the new one.
   *
   * @param entity - The entity context
   * @param fieldName - The field's machine name
   * @param element - The new field HTML element
   * @param data - Additional field registration data
   */
  updateFieldElement: (
    entity: EntityContext,
    fieldName: string,
    element: HTMLElement,
    data: RegisterFieldData,
  ) => void

  /**
   * Unregister a field element from observation.
   *
   * @param entity - The entity context
   * @param fieldName - The field's machine name
   */
  unregisterField: (entity: EntityContext, fieldName: string) => void

  /**
   * Get a registered field by entity UUID and field name.
   *
   * @param uuid - The entity UUID
   * @param fieldName - The field's machine name
   * @returns The registered field data, or undefined if not found
   */
  getRegisteredField: (
    uuid: string,
    fieldName: string,
  ) => RegisteredField | undefined

  /**
   * Get all registered fields that allow a specific fragment.
   *
   * @param fragmentName - The fragment name to search for
   * @returns Array of RegisteredField objects that allow the fragment
   */
  getFieldsAllowingFragment: (fragmentName: string) => RegisteredField[]

  /**
   * List of unique field types currently registered.
   *
   * Returns unique combinations of entity type, bundle, and field name.
   */
  registeredFieldTypes: ComputedRef<RegisteredFieldType[]>

  /**
   * List of UUIDs for all blocks with registered elements.
   *
   * Only includes blocks that have a valid HTML element reference.
   */
  registeredBlockUuids: ComputedRef<string[]>

  /**
   * Get UUIDs of all currently visible blocks.
   *
   * @returns Array of block UUIDs that are currently in the viewport
   */
  getVisibleBlocks(): string[]

  /**
   * Get keys of all currently visible fields.
   *
   * @returns Array of field keys (uuid:fieldName) that are currently in the viewport
   */
  getVisibleFields(): string[]

  /**
   * Check if a block is currently visible in the viewport.
   *
   * @param uuid - The block's UUID
   * @returns True if the block is visible
   */
  isBlockVisible(uuid: string): boolean

  /**
   * Check if a field is currently visible in the viewport.
   *
   * @param key - The field key (uuid:fieldName)
   * @returns True if the field is visible
   */
  isFieldVisible(key: string): boolean

  /**
   * Register an element that stands in for a block somewhere else: the page of
   * the block that a field in proxy mode shows, whose element is the block
   * below the band. Pointer interactions count it as the block.
   *
   * @param uuid - The block's UUID
   * @param el - The element that stands in for it
   */
  registerStandIn(uuid: string, el: HTMLElement): void

  /**
   * Unregister the element that stands in for a block.
   *
   * @param uuid - The block's UUID
   * @param el - The element that stood in for it
   */
  unregisterStandIn(uuid: string, el: HTMLElement): void

  /**
   * Register where a field in proxy mode offers to add a block at its end: the
   * room after its last page, or its empty list of pages. The add buttons draw
   * their button there, whatever is selected.
   *
   * @param fieldKey - The field key (uuid:fieldName)
   * @param el - The element of the area
   */
  registerAddArea(fieldKey: string, el: HTMLElement): void

  /**
   * Unregister the add area of a field in proxy mode.
   *
   * @param fieldKey - The field key (uuid:fieldName)
   * @param el - The element of the area
   */
  unregisterAddArea(fieldKey: string, el: HTMLElement): void

  /**
   * The keys of the fields that have an add area. Reactive.
   */
  getAddAreaFieldKeys(): string[]

  /**
   * The rectangle of a field's add area, measured now: there are few, and
   * they aren't observed.
   *
   * @param fieldKey - The field key (uuid:fieldName)
   */
  getAddAreaRect(fieldKey: string): Rectangle | undefined

  /**
   * Where the pointer finds blocks: the element of every visible block, and
   * the elements that stand in for blocks, such as the page of the block that a
   * field in proxy mode shows. A block can have two areas.
   *
   * For everything that asks which block is at a point or inside a rectangle:
   * clicks, dragging, hovering, selecting with a rectangle.
   */
  getPointerAreas(): BlockPointerArea[]

  /**
   * The block the browser shows at a point, where the given block's host
   * places it with its own markup (a composition), or where the given block
   * places blocks itself and the point is in that field. There, blocks can lie on
   * top of each other or under the host's markup (stacked pictures, a clipped
   * side, an open overlay), so their rectangles don't tell which one is seen:
   * the browser's hit testing does. A fully transparent element doesn't count.
   * The host's block when its own markup is on top; null when it's the own
   * markup of an element that keeps the selection (`KEEPS_SELECTION_ATTRIBUTE`,
   * an open dialog's box). Elsewhere, and where the browser finds nothing of
   * the field, the given block.
   *
   * @param uuid - The block whose rectangle contains the point
   * @param x - The point's x, relative to the viewport
   * @param y - The point's y, relative to the viewport
   */
  getShownBlockAt(uuid: string, x: number, y: number): string | null

  /**
   * Of elements that lie on top of each other inside a field whose host
   * places its blocks (the drop areas of Compare's two pictures), the one the
   * browser shows at a point, as `getShownBlockAt()` finds blocks. Null when
   * something else is on top there (the host's open dialog); undefined when
   * the elements aren't in such a field, or nothing of it is there.
   *
   * @param elements - The elements whose rectangles contain the point
   * @param x - The point's x, relative to the viewport
   * @param y - The point's y, relative to the viewport
   */
  getShownElementAt(
    elements: HTMLElement[],
    x: number,
    y: number,
  ): HTMLElement | null | undefined

  /**
   * The uuid of the innermost registered block whose element is or holds the
   * element: the block that an image or a text inside it belongs to.
   *
   * @param element - Any element on the page
   */
  getClosestBlockUuid(element: Element): string | undefined

  /**
   * Where a block is in its field, among its siblings. The block that a field
   * in proxy mode shows is where its page is in the band; any other block is
   * where its element is.
   *
   * For everything that compares a block with its siblings: drop slots,
   * selecting a range.
   *
   * @param uuid - The block's UUID
   */
  getRectInField(uuid: string): Rectangle | undefined

  /**
   * The uuids of the rendered blocks in their order on the page, as for Tab.
   *
   * The block that a field in proxy mode shows comes where its page is in the
   * band, followed by the blocks inside it.
   */
  getBlockOrder(): string[]

  /**
   * Measure a field's rectangle again.
   *
   * Field rects are not observed for size changes, so a feature that needs an
   * exact rect (e.g. after its block resized) refreshes it.
   *
   * @param key - The field key (uuid:fieldName)
   */
  refreshFieldRect(key: string): void

  /**
   * Get rectangles for all registered blocks.
   *
   * @returns Record mapping UUIDs to their measured rectangles with timestamps
   */
  getBlockRects: () => Record<string, MeasuredBlockRect | undefined>

  /**
   * Get the rectangle for a specific block. A block that was just registered
   * is measured when it's asked for: the observers report it a frame or more
   * later.
   *
   * @param uuid - The block's UUID
   * @param refresh - Whether to refresh the rect before returning
   * @returns The block's rectangle, or undefined if not found
   */
  getBlockRect: (
    uuid: string,
    refresh?: boolean,
  ) => MeasuredBlockRect | undefined

  /**
   * Refresh the cached rectangle for a specific block.
   *
   * Recalculates the block's position and dimensions immediately.
   *
   * @param uuid - The block's UUID
   */
  refreshBlockRect: (uuid: string) => void

  /**
   * Get the rectangle for a specific field.
   *
   * @param key - The field key (uuid:fieldName)
   * @returns The field's rectangle, or undefined if not found
   */
  getFieldRect: (key: string) => Rectangle | undefined

  /**
   * Record of all registered block elements.
   *
   * Maps UUIDs to their corresponding HTML elements.
   */
  registeredBlocks: ComputedRef<Record<string, HTMLElement | undefined>>

  /**
   * Update rectangles for all visible blocks and fields.
   *
   * Recalculates positions and dimensions for currently visible items.
   * For performance, only updates visible items when there are many blocks.
   */
  updateVisibleRects: () => void

  /**
   * Whether the DOM provider is ready.
   *
   * Ready when IntersectionObserver is initialized and initial measurements are complete.
   */
  isReady: ComputedRef<boolean>

  /**
   * Settlement key that increments after DOM changes settle.
   *
   * Useful for triggering reactivity after blocks/fields are registered/unregistered.
   */
  settleKey: ComputedRef<number>

  /**
   * Initialize the DOM provider.
   *
   * Starts the IntersectionObserver and marks the provider as ready.
   */
  init: () => void

  /**
   * Get the drag element for a block.
   */
  getDragElement: (
    block: DraggableExistingBlock | RenderedFieldListItem,
  ) => HTMLElement | undefined

  /**
   * The element that a dragged block shows. The block that a field in proxy
   * mode shows has two: its element below the band, and its page standing in
   * for it in the band, where its drop slots are. A drag that starts on the
   * element shows the element, any other the page. Any other block shows its
   * element.
   *
   * @param block - The dragged block
   * @param startCoords - Where the drag started, relative to the viewport
   */
  getDragImageElement: (
    block: DraggableExistingBlock | RenderedFieldListItem,
    startCoords?: Coord,
  ) => HTMLElement | undefined

  /**
   * The fragments that are generally available to be added anywhere on the page.
   */
  generallyAvailableFragments: ComputedRef<BlokkliFragmentName[]>

  /**
   * Get debug data for troubleshooting.
   */
  getDebugData: () => {
    registeredBlocks: Array<{
      uuid: string
      hasElement: boolean
      hasObservedElement: boolean
      hasRect: boolean
      hasCurrentKey: boolean
      isVisible: boolean
      elementInfo?: {
        tagName: string
        bundle?: string
        hostBundle?: string
        fieldListType?: string
      }
    }>
    fields: Array<{
      key: string
      isVisible: boolean
      hasRect: boolean
      entityType: string
      entityBundle: string
      fieldName: string
    }>
    summary: {
      totalRegisteredBlocks: number
      totalBlocksWithElements: number
      totalObservedElements: number
      totalBlockRects: number
      totalVisibleBlocks: number
      totalRegisteredFields: number
      totalVisibleFields: number
      totalFieldRects: number
      isInitializing: boolean
      isReady: boolean
    }
    orphanedData: {
      rectsWithoutRegistration: string[]
      observedElementsWithoutRegistration: string[]
      keysWithoutRegistration: string[]
    }
  }
}

function rectWithTime(rect: Rectangle, time?: number): MeasuredBlockRect {
  return {
    ...rect,
    time: time || performance.now(),
  }
}

export default function (
  ui: UiProvider,
  debug: DebugProvider,
  state: StateProvider,
  element: ElementProvider,
  eventBus: BlokkliEventBus,
): DomProvider {
  const logger = debug.createLogger('DomProvider')
  const mutationsReady = ref(true)
  const intersectionReady = ref(false)
  const registeredBlocks = reactive<Record<string, HTMLElement | undefined>>({})
  const registeredFields = reactive<
    Record<string, RegisteredField | undefined>
  >({})
  const visibleBlocks: Set<string> = new Set()
  const visibleFields: Set<string> = new Set()
  const fieldElementToFieldKey = new WeakMap<HTMLElement, string>()
  const blockElementToUuid = new WeakMap<HTMLElement, string>()
  const blockRects: Record<string, MeasuredBlockRect | undefined> = {}
  const fieldRects: Record<string, Rectangle> = {}
  const blockUuidCurrentKey: Record<string, string | undefined> = {}
  // Elements that stand in for blocks: the page of the block that a field in
  // proxy mode shows.
  const standIns = new Map<string, HTMLElement>()
  // Where fields in proxy mode offer to add a block at their end.
  const addAreas = shallowReactive(new Map<string, HTMLElement>())
  let initTimeout: null | number = null
  const isInitalizing = ref(true)

  let settleTimeout: null | number = null
  const settleKey = ref(0)

  const generallyAvailableFragments = computed<BlokkliFragmentName[]>(() => {
    return Object.values(registeredFields)
      .flatMap((field) => {
        if (field && field.allowedFragments.length) {
          return field.allowedFragments
        }
        return null
      })
      .filter(falsy)
      .filter(onlyUnique)
  })

  /**
   * Obserable elements.
   */
  const observedElements: Record<string, HTMLElement | undefined> = {}

  function getBoundingClientRect(element: HTMLElement): DOMRect {
    logger.log('getBoundingClientRect', element)
    return element.getBoundingClientRect()
  }

  const registeredBlockUuids = computed(() => {
    return Object.entries(registeredBlocks)
      .map(([uuid, element]) => {
        if (element) {
          return uuid
        }

        return null
      })
      .filter(falsy)
  })

  /** The artboard, observed once the editor is mounted. */
  let artboard: HTMLElement | null = null

  // Keeps the sizes of measured blocks up to date. Where a block is comes from
  // measuring it (getBlockRect(), the IntersectionObserver), and so does where
  // the others are after one changed its size: the blocks after it move, at
  // their own size, and no observer reports that.
  const resizeObserver = new ResizeObserver(function (
    entries: ResizeObserverEntry[],
  ) {
    let resized = false
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLElement)) {
        continue
      }

      // Its height follows the page's. A block's margin that grows moves the
      // block and the ones after it, and changes no box but the page's.
      if (entry.target === artboard) {
        resized = true
        continue
      }

      const uuid = blockElementToUuid.get(entry.target)

      if (!uuid) {
        continue
      }

      // Skip if block is no longer registered (prevents race condition with unregisterBlock)
      if (!registeredBlocks[uuid]) {
        continue
      }

      // The others move for a block that isn't measured yet too: one that was
      // just added and grows.
      resized = true

      // A block that was just registered isn't measured yet. The entry only
      // has its size, not where it is.
      const currentRect = blockRects[uuid]
      if (!currentRect) {
        continue
      }

      const now = performance.now()

      if (currentRect.time > now) {
        continue
      }

      // At least the size that measuring gives.
      currentRect.width = Math.max(
        entry.borderBoxSize[0]!.inlineSize,
        MIN_RECT_SIZE,
      )
      currentRect.height = Math.max(
        entry.borderBoxSize[0]!.blockSize,
        MIN_RECT_SIZE,
      )
      currentRect.time = now
    }

    if (resized) {
      // Once per frame, after the layout: measuring doesn't make the browser
      // lay out the page again.
      measureMovedBlocks()
    }
  })

  /** Measures the blocks again, after they may have moved. */
  function measureMovedBlocks() {
    updateVisibleRects()
    eventBus.emit('block:resize')
  }

  let moveFrame: number | null = null

  // What moves blocks without changing a size: a box in the page that scrolls
  // (a carousel's track), a transition or an animation (of a transform). At
  // most once per frame, however many there were; a transition counts once it
  // has ended.
  function onMove() {
    if (moveFrame !== null) {
      return
    }
    moveFrame = window.requestAnimationFrame(() => {
      moveFrame = null
      measureMovedBlocks()
    })
  }

  const MOVE_EVENTS = ['scroll', 'transitionend', 'animationend'] as const

  function intersectionCallback(entries: IntersectionObserverEntry[]) {
    const scale = ui.artboardScale.value
    const offset = ui.artboardOffset.value
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLElement)) {
        continue
      }
      const fieldKey = fieldElementToFieldKey.get(entry.target)

      // Using entry.boundingClientRect here would result in wrong values,
      // because the IntersectionObserver is queued and could be delayed.
      // If we were to derive the document-relative position for a block
      // using these potentially stale values, it would result in completely
      // wrong position data.
      const rect = entry.target.getBoundingClientRect()
      if (fieldKey) {
        if (entry.isIntersecting) {
          visibleFields.add(fieldKey)
        } else {
          visibleFields.delete(fieldKey)
        }
        fieldRects[fieldKey] = ui.getAbsoluteElementRect(rect, scale, offset)
        continue
      }

      const uuid = blockElementToUuid.get(entry.target)

      if (!uuid) {
        continue
      }
      // Skip if block is no longer registered (prevents race condition with unregisterBlock)
      if (!registeredBlocks[uuid]) {
        continue
      }

      const newRect = ui.getAbsoluteElementRect(rect, scale, offset)
      const currentRect = blockRects[uuid]!

      // Rect already exists.
      if (currentRect) {
        // The time of the rect is larger than the time of the entry.
        // This indicates that the resize observer has already updated the width and/or height.
        // We only need to update the X and Y coordinates.
        if (currentRect.time > entry.time) {
          blockRects[uuid]!.x = newRect.x
          blockRects[uuid]!.y = newRect.y
        } else {
          blockRects[uuid] = rectWithTime(newRect, entry.time)
        }
      } else {
        blockRects[uuid] = rectWithTime(newRect, entry.time)
      }
      if (entry.isIntersecting) {
        visibleBlocks.add(uuid)
      } else {
        visibleBlocks.delete(uuid)
      }
    }
  }

  const intersectionObserver = useDelayedIntersectionObserver(
    intersectionCallback,
    {
      rootMargin: '400px 0px 400px 0px',
    },
  )

  const registeredFieldTypes = computed<RegisteredFieldType[]>(() => {
    const fields = Object.values(registeredFields)
    const found = new Set<string>()
    const uniqueFieldTypes: RegisteredFieldType[] = []

    for (let i = 0; i < fields.length; i++) {
      const field = fields[i]
      if (field) {
        const key = `${field.entity.type}:${field.entity.bundle}:${field.fieldName}`
        if (!found.has(key)) {
          uniqueFieldTypes.push({
            entityType: field.entity.type,
            entityBundle: field.entity.bundle,
            fieldName: field.fieldName,
          })
          found.add(key)
        }
      }
    }

    return uniqueFieldTypes
  })

  const registerField = (
    entity: EntityContext,
    fieldName: string,
    element: HTMLElement,
    data: RegisterFieldData,
  ) => {
    const key = `${entity.uuid}:${fieldName}`

    // Another element of the field is still observed, e.g. the Structure view's
    // list after it was turned off: its callbacks would overwrite this one's
    // rect and visibility.
    const existingElement = registeredFields[key]?.element
    if (existingElement && existingElement !== element) {
      intersectionObserver.unobserve(existingElement)
      fieldElementToFieldKey.delete(existingElement)
    }

    registeredFields[key] = {
      element,
      entity,
      fieldName,
      ...data,
    }
    intersectionObserver.observe(element)
    fieldElementToFieldKey.set(element, key)
    doInitTimeout()
    doSettleTimeout()
  }

  const updateFieldElement = (
    entity: EntityContext,
    fieldName: string,
    element: HTMLElement,
    data: RegisterFieldData,
  ) => {
    const key = `${entity.uuid}:${fieldName}`
    const existingElement = registeredFields[key]?.element
    if (existingElement) {
      intersectionObserver.unobserve(existingElement)
    }
    registeredFields[key] = {
      entity,
      fieldName,
      element,
      ...data,
    }
    fieldElementToFieldKey.set(element, key)
    intersectionObserver.observe(element)
  }

  const unregisterField = (entity: EntityContext, fieldName: string) => {
    const key = `${entity.uuid}:${fieldName}`
    const el = registeredFields[key]?.element
    if (el) {
      intersectionObserver.unobserve(el)
      fieldElementToFieldKey.delete(el)
    }
    visibleFields.delete(key)
    registeredFields[key] = undefined
    doSettleTimeout()
  }

  const getRegisteredField = (
    uuid: string,
    fieldName: string,
  ): RegisteredField | undefined => {
    const key = `${uuid}:${fieldName}`
    return registeredFields[key]
  }

  const getFieldsAllowingFragment = (
    fragmentName: string,
  ): RegisteredField[] => {
    const results: RegisteredField[] = []

    for (const field of Object.values(registeredFields)) {
      if (
        field &&
        field.allowedFragments.includes(
          fragmentName as (typeof field.allowedFragments)[number],
        )
      ) {
        results.push(field)
      }
    }

    return results
  }

  const getDropElementClone = (
    item: DraggableItem | RenderedFieldListItem,
    checkSize?: boolean,
    startCoords?: Coord,
  ): Element | undefined => {
    const getElement = () => {
      if ('itemType' in item) {
        if (item.itemType === 'existing') {
          return getDragImageElement(item, startCoords)
        }
        return item.element()
      }

      return getDragImageElement(item, startCoords)
    }
    const el = getElement()
    if (!el) {
      return
    }
    // Copies as nodes, not as markup: a strict Content-Security-Policy refuses
    // style attributes in markup, but not the styles set on the elements.
    const itemType = 'itemType' in item ? item.itemType : 'existing'
    if (itemType !== 'existing' && itemType !== 'existing_structure') {
      return el.cloneNode(true) as Element
    }

    // The styles of a block or a structure item can depend on its ancestors,
    // which the copy is outside of: it gets the computed styles. Computing them
    // for a large element lags, so a block's copy then goes without them and a
    // structure item gets the fallback.
    const childCount = element.queryAll(
      el,
      '*',
      'Get child count for drop element clone.',
    ).length
    if (checkSize && childCount > 80) {
      return itemType === 'existing'
        ? (el.cloneNode(true) as Element)
        : undefined
    }

    // A block keeps its attributes, as a plain clone does: its pseudo-elements
    // can need them. A structure item's classes only apply inside the sidebar.
    if (itemType === 'existing') {
      return cloneWithInlineStyles(el, { keepAttributes: true })
    }
    const clone = cloneWithInlineStyles(el)
    if (clone instanceof HTMLElement || clone instanceof SVGElement) {
      clone.style.opacity = '1'
    }
    return clone
  }

  const getVisibleBlocks = () => Array.from(visibleBlocks)
  const getVisibleFields = () => Array.from(visibleFields)

  function getBlockRects(): Record<string, MeasuredBlockRect | undefined> {
    return blockRects
  }

  function getBlockRect(
    uuid: string,
    refresh?: boolean,
  ): MeasuredBlockRect | undefined {
    // Until the observers report a block that was just registered, it has no
    // rect. Measure it now, or a feature would miss it in between: the block
    // that a field in proxy mode shows is registered anew when it's shown,
    // while its page is measured on every frame.
    if (refresh || (!blockRects[uuid] && registeredBlocks[uuid])) {
      refreshBlockRect(uuid)
    }
    return blockRects[uuid]
  }

  function getFieldRect(key: string): Rectangle | undefined {
    return fieldRects[key]
  }

  function refreshBlockRect(
    uuid: string,
    providedOffset?: Coord,
    providedScale?: number,
  ) {
    const offset = providedOffset ?? ui.artboardOffset.value
    const scale = providedScale ?? ui.artboardScale.value
    const el = registeredBlocks[uuid]
    if (!el) {
      return
    }

    const item = state.getFieldListItem(uuid)
    if (!item) {
      return
    }

    const fieldList = state.getFieldListForBlock(item.uuid)
    if (!fieldList) {
      return
    }

    blockRects[uuid] = rectWithTime(
      ui.getAbsoluteElementRect(el.getBoundingClientRect(), scale, offset),
    )
  }

  function refreshFieldRect(key: string) {
    const el = registeredFields[key]?.element
    if (!(el instanceof HTMLElement)) {
      return
    }

    fieldRects[key] = ui.getAbsoluteElementRect(el.getBoundingClientRect())
  }

  let stateReloadTimeout: number | null = null

  function getUuidsToUpdateRectsFor(): string[] {
    const allUuids = Object.keys(registeredBlocks)

    // Up until a certain amount of blocks, it's still reasonable to call
    // getBoundingClientRect() on a lot of elements. This has the benefit
    // of making sure that the rects are always up to date.
    if (allUuids.length < 150) {
      return allUuids
    }

    // For performance reasons, only update rects for blocks that are
    // currently visible. This will result in weird behaviour, e.g. in the
    // artboard overview or when using Tab to select the next one.
    // However, performance is more important at this point, or else the editor
    // might become too sluggish to actually use.
    return getVisibleBlocks()
  }

  function updateVisibleRects() {
    logger.log('Update visible rects')
    const toUpdate = getUuidsToUpdateRectsFor()
    const offset = ui.artboardOffset.value
    const scale = ui.artboardScale.value
    for (let i = 0; i < toUpdate.length; i++) {
      const uuid = toUpdate[i]
      if (uuid) {
        refreshBlockRect(uuid, offset, scale)
      }
    }

    const visibleFieldKeys = getVisibleFields()
    for (let i = 0; i < visibleFieldKeys.length; i++) {
      const key = visibleFieldKeys[i]!
      const field = registeredFields[key]
      if (!field) {
        continue
      }
      fieldRects[key] = ui.getAbsoluteElementRect(
        field.element.getBoundingClientRect(),
        scale,
        offset,
      )
    }
  }

  // After the state has been updated, update the rects of all currently visible blocks.
  onBlokkliEvent('state:reloaded', () => {
    if (stateReloadTimeout) {
      window.clearTimeout(stateReloadTimeout)
    }

    const allUuids = Object.keys(registeredBlocks)
    if (allUuids.length < 150) {
      // Immediately update all rects if we have less than 150 blocks.
      // In this case it's fine to do this, performance-wise.
      updateVisibleRects()
    }

    stateReloadTimeout = window.setTimeout(updateVisibleRects, 300)
    doSettleTimeout()
  })

  function forceRefresh() {
    updateVisibleRects()
    getVisibleFields().forEach(refreshFieldRect)
    logger.log('Refreshed all visible rects')
  }

  onBlokkliEvent('option:finish-change', forceRefresh)
  onBlokkliEvent('ui:resized', forceRefresh)

  function init() {
    intersectionObserver.init()
    intersectionReady.value = true
    logger.log('IntersectionObserver initialized')
  }

  const dragElementUuidMap = new WeakMap<Node, string>()
  const dragElementCache: Map<string, HTMLElement> = new Map()

  function getDragElement(
    block: DraggableExistingBlock | RenderedFieldListItem,
  ) {
    const item = 'itemType' in block ? block.block : block
    if (!item) {
      return
    }
    return registeredBlocks[item.uuid]
  }

  function getDragImageElement(
    block: DraggableExistingBlock | RenderedFieldListItem,
    startCoords?: Coord,
  ) {
    const item = 'itemType' in block ? block.block : block
    if (!item) {
      return
    }
    const el = registeredBlocks[item.uuid]
    const standIn = standIns.get(item.uuid)
    if (!standIn?.isConnected) {
      return el
    }
    // The drag overlay finds the element that the drag starts on the same way.
    const startsOnElement =
      !!el &&
      !!startCoords &&
      isInsideRect(startCoords.x, startCoords.y, getBoundingClientRect(el))
    return startsOnElement ? el : standIn
  }

  function isBlockVisible(uuid: string): boolean {
    return visibleBlocks.has(uuid)
  }

  function isFieldVisible(key: string): boolean {
    return visibleFields.has(key)
  }

  function registerStandIn(uuid: string, el: HTMLElement) {
    standIns.set(uuid, el)
  }

  function unregisterStandIn(uuid: string, el: HTMLElement) {
    if (standIns.get(uuid) === el) {
      standIns.delete(uuid)
    }
  }

  /**
   * The rectangle of a block's stand-in, measured now: there are few, and they
   * aren't observed.
   */
  function getStandInRect(uuid: string): Rectangle | undefined {
    const element = standIns.get(uuid)
    return element?.isConnected
      ? ui.getAbsoluteElementRect(element.getBoundingClientRect())
      : undefined
  }

  function registerAddArea(fieldKey: string, el: HTMLElement) {
    addAreas.set(fieldKey, el)
  }

  function unregisterAddArea(fieldKey: string, el: HTMLElement) {
    if (addAreas.get(fieldKey) === el) {
      addAreas.delete(fieldKey)
    }
  }

  function getAddAreaFieldKeys(): string[] {
    return [...addAreas.keys()]
  }

  function getAddAreaRect(fieldKey: string): Rectangle | undefined {
    const element = addAreas.get(fieldKey)
    return element?.isConnected
      ? ui.getAbsoluteElementRect(element.getBoundingClientRect())
      : undefined
  }

  function getPointerAreas(): BlockPointerArea[] {
    const areas: BlockPointerArea[] = []
    for (const uuid of visibleBlocks) {
      const rect = blockRects[uuid]
      const element = registeredBlocks[uuid]
      if (rect && element) {
        areas.push({ id: uuid, uuid, rect, element })
      }
    }
    for (const [uuid, element] of standIns) {
      const rect = getStandInRect(uuid)
      if (rect) {
        areas.push({ id: 'stand-in:' + uuid, uuid, rect, element })
      }
    }
    return areas
  }

  function getClosestBlockUuid(element: Element | null): string | undefined {
    for (let el = element; el; el = el.parentElement) {
      const uuid = el instanceof HTMLElement && blockElementToUuid.get(el)
      if (uuid) return uuid
    }
  }

  /** Whether the element is fully transparent, up to the given ancestor. */
  function isTransparent(element: Element, until: Element): boolean {
    let opacity = 1
    for (let el: Element | null = element; el; el = el.parentElement) {
      opacity *= Number(getComputedStyle(el).opacity)
      if (el === until) break
    }
    return opacity < 0.01
  }

  /**
   * The first element of a field whose host places its blocks that the
   * browser shows at a point. The page takes no pointer events while editing:
   * the field does, for this call.
   */
  function firstShownInField(
    fieldElement: HTMLElement,
    x: number,
    y: number,
  ): Element | undefined {
    const previous = fieldElement.style.pointerEvents
    fieldElement.style.pointerEvents = 'auto'
    let hits: Element[]
    try {
      hits = document.elementsFromPoint(x, y)
    } finally {
      fieldElement.style.pointerEvents = previous
    }
    return hits.find(
      (hit) => fieldElement.contains(hit) && !isTransparent(hit, fieldElement),
    )
  }

  /** The closest field around the element whose host places its blocks. */
  function closestHostPlacedField(element: Element): HTMLElement | undefined {
    for (let el: Element | null = element; el; el = el.parentElement) {
      const key = el instanceof HTMLElement && fieldElementToFieldKey.get(el)
      if (key && registeredFields[key]?.hostPlacesBlocks) {
        return el as HTMLElement
      }
    }
  }

  /**
   * Whether the hit is the own markup of an element that keeps the selection:
   * not inside a block inside it, nor a clickable (its close button).
   */
  function keepsSelection(
    hit: Element,
    blockUuid: string | undefined,
  ): boolean {
    const box = hit.closest(`[${KEEPS_SELECTION_ATTRIBUTE}]`)
    if (!box || hit.closest(`[${CLICKABLE_ATTRIBUTE}]`)) return false
    const block = blockUuid ? registeredBlocks[blockUuid] : undefined
    return !block || !box.contains(block)
  }

  /**
   * The field to hit-test for a block at a point: the field holding it, where
   * its host places it, or one of its own where it places blocks and the
   * point is (its own markup, such as an open dialog's box).
   */
  function hostPlacedFieldAt(
    uuid: string,
    x: number,
    y: number,
  ): HTMLElement | undefined {
    const fieldList = state.getFieldListForBlock(uuid)
    const holding = fieldList
      ? registeredFields[`${fieldList.entityUuid}:${fieldList.name}`]
      : undefined
    if (holding?.hostPlacesBlocks) return holding.element
    for (const field of Object.values(registeredFields)) {
      if (
        field?.hostPlacesBlocks &&
        field.entity.uuid === uuid &&
        isInsideRect(x, y, field.element.getBoundingClientRect())
      ) {
        return field.element
      }
    }
  }

  function getShownBlockAt(uuid: string, x: number, y: number): string | null {
    const fieldElement = hostPlacedFieldAt(uuid, x, y)
    if (!fieldElement) return uuid
    const hit = firstShownInField(fieldElement, x, y)
    if (!hit) return uuid
    const blockUuid = getClosestBlockUuid(hit)
    if (keepsSelection(hit, blockUuid)) return null
    return blockUuid || uuid
  }

  function getShownElementAt(
    elements: HTMLElement[],
    x: number,
    y: number,
  ): HTMLElement | null | undefined {
    const first = elements[0]
    const fieldElement = first && closestHostPlacedField(first)
    if (!fieldElement) return undefined
    const hit = firstShownInField(fieldElement, x, y)
    if (!hit) return undefined
    return elements.find((el) => el.contains(hit)) ?? null
  }

  function getRectInField(uuid: string): Rectangle | undefined {
    return getStandInRect(uuid) ?? getBlockRect(uuid)
  }

  function getBlockOrder(): string[] {
    return orderBlockElements(
      element.queryAll(
        ui.providerElement,
        '.bk-field-list-item',
        'getBlockOrder',
      ),
      (el) => el.dataset.bkUuid,
      (el, other) => el.contains(other),
    )
  }

  function refreshAllBlockRects() {
    const uuids = Object.keys(blockRects)
    if (uuids.length < 200) {
      for (let i = 0; i < uuids.length; i++) {
        const uuid = uuids[i]
        if (!uuid) {
          continue
        }

        refreshBlockRect(uuid)
      }
    }
  }

  function doInitTimeout() {
    if (initTimeout) {
      window.clearTimeout(initTimeout)
    }

    if (isInitalizing.value) {
      initTimeout = window.setTimeout(() => {
        isInitalizing.value = false
        refreshAllBlockRects()
      }, 500)
    }
  }

  function doSettleTimeout() {
    if (settleTimeout) {
      window.clearTimeout(settleTimeout)
    }

    settleTimeout = window.setTimeout(() => {
      settleKey.value++
    }, 50)
  }

  function registerBlock(key: string, uuid: string, el: HTMLElement | null) {
    logger.log('registerBlock: ' + uuid)

    blockUuidCurrentKey[uuid] = key

    doInitTimeout()
    doSettleTimeout()

    // No root node found on the block, unregister it.
    if (!(el instanceof HTMLElement)) {
      logger.log('registerBlock call unregisterBlock because no element', uuid)
      unregisterBlock(key, uuid)
      return
    }

    // Block is already registered, but the element has been updated.
    if (registeredBlocks[uuid]) {
      logger.log(
        'registerBlock call unregisterBlock because already registered',
        uuid,
      )
      unregisterBlock(key, uuid)
      // Unregistering clears the key, which would let the previous location
      // unregister this block when it unmounts after this.
      blockUuidCurrentKey[uuid] = key
    }

    const item = state.getFieldListItem(uuid)
    if (!item) {
      return logger.error(
        'Failed to register block due to missing field list item.',
        uuid,
      )
    }
    const fieldList = state.getFieldListForBlock(item.uuid)
    if (!fieldList) {
      return logger.error(
        'Failed to register block due to missing field list.',
        uuid,
      )
    }

    blockElementToUuid.set(el, uuid)
    registeredBlocks[uuid] = el
    observedElements[uuid] = el
    intersectionObserver.observe(el)
    // The border box, as measuring gives it: a padding that grows leaves the
    // content box as it is.
    resizeObserver.observe(el, { box: 'border-box' })
  }

  function unregisterBlock(key: string, uuid: string) {
    const currentKey = blockUuidCurrentKey[uuid]

    // This indicates that unregisterBlock was called *after* registerBlock,
    // for example when a block was moved from one field to another.
    // In such a case, the "new" location of the block calls registerBlock and
    // the "old" location calls unregisterBlock. We would be immediately removing
    // the block again.
    // The key is unique by "location" basically, so we can use it to prevent
    // this from happening.
    if (currentKey && currentKey !== key) {
      return
    }

    doSettleTimeout()

    logger.log('unregisterBlock: ' + uuid)

    const el = registeredBlocks[uuid]
    const observedElement = observedElements[uuid]

    // Unobserve the correct element (the one that was actually observed)
    if (observedElement) {
      intersectionObserver.unobserve(observedElement)
      resizeObserver.unobserve(observedElement)

      observedElements[uuid] = undefined
      blockElementToUuid.delete(observedElement)
    }

    if (el) {
      dragElementUuidMap.delete(el)
    }
    dragElementCache.delete(uuid)
    registeredBlocks[uuid] = undefined
    blockRects[uuid] = undefined
    blockUuidCurrentKey[uuid] = undefined
    visibleBlocks.delete(uuid)
  }

  function getDebugData() {
    // Collect all unique UUIDs from all sources
    const allUuids = new Set<string>([
      ...Object.keys(registeredBlocks),
      ...Object.keys(blockRects),
      ...Object.keys(observedElements),
      ...Object.keys(blockUuidCurrentKey),
    ])

    // Build detailed block info
    const blocksInfo = Array.from(allUuids).map((uuid) => {
      const el = registeredBlocks[uuid]
      return {
        uuid,
        hasElement: !!el,
        hasObservedElement: !!observedElements[uuid],
        hasRect: !!blockRects[uuid],
        hasCurrentKey: !!blockUuidCurrentKey[uuid],
        isVisible: visibleBlocks.has(uuid),
        elementInfo: el
          ? {
              tagName: el.tagName,
              bundle: el.dataset.itemBundle,
              hostBundle: el.dataset.hostBundle,
              fieldListType: el.dataset.hostFieldListType,
            }
          : undefined,
      }
    })

    // Build field info
    const fieldsInfo = Object.entries(registeredFields)
      .filter(([, field]) => !!field)
      .map(([key, field]) => ({
        key,
        isVisible: visibleFields.has(key),
        hasRect: !!fieldRects[key],
        entityType: field!.entity.type,
        entityBundle: field!.entity.bundle,
        fieldName: field!.fieldName,
      }))

    // Find orphaned data (data without corresponding registration)
    const registeredUuids = new Set(
      Object.entries(registeredBlocks)
        .filter(([, el]) => !!el)
        .map(([uuid]) => uuid),
    )

    const rectsWithoutRegistration = Object.keys(blockRects).filter(
      (uuid) => !registeredUuids.has(uuid),
    )

    const observedElementsWithoutRegistration = Object.keys(
      observedElements,
    ).filter((uuid) => !registeredUuids.has(uuid))

    const keysWithoutRegistration = Object.keys(blockUuidCurrentKey).filter(
      (uuid) => !registeredUuids.has(uuid),
    )

    return {
      registeredBlocks: blocksInfo,
      fields: fieldsInfo,
      summary: {
        totalRegisteredBlocks: Object.keys(registeredBlocks).length,
        totalBlocksWithElements: Object.values(registeredBlocks).filter(
          (el) => !!el,
        ).length,
        totalObservedElements: Object.keys(observedElements).length,
        totalBlockRects: Object.keys(blockRects).length,
        totalVisibleBlocks: visibleBlocks.size,
        totalRegisteredFields: Object.values(registeredFields).filter(
          (f) => !!f,
        ).length,
        totalVisibleFields: visibleFields.size,
        totalFieldRects: Object.keys(fieldRects).length,
        isInitializing: isInitalizing.value,
        isReady:
          mutationsReady.value &&
          intersectionReady.value &&
          !isInitalizing.value,
      },
      orphanedData: {
        rectsWithoutRegistration,
        observedElementsWithoutRegistration,
        keysWithoutRegistration,
      },
    }
  }

  onMounted(() => {
    artboard = ui.artboardElement()
    resizeObserver.observe(artboard, { box: 'border-box' })
    // A scroll doesn't bubble: in the capture phase, of any box in the page.
    for (const name of MOVE_EVENTS) {
      artboard.addEventListener(name, onMove, { capture: true, passive: true })
    }
    doInitTimeout()
  })

  onBeforeUnmount(() => {
    for (const name of MOVE_EVENTS) {
      artboard?.removeEventListener(name, onMove, { capture: true })
    }
    if (moveFrame !== null) {
      window.cancelAnimationFrame(moveFrame)
    }
  })

  return {
    getDropElementClone,
    getVisibleBlocks,
    getVisibleFields,
    registerField,
    unregisterField,
    updateFieldElement,
    getBlockRects,
    getBlockRect,
    getFieldRect,
    refreshBlockRect,
    refreshFieldRect,
    isBlockVisible,
    isFieldVisible,
    registerStandIn,
    unregisterStandIn,
    registerAddArea,
    unregisterAddArea,
    getAddAreaFieldKeys,
    getAddAreaRect,
    getPointerAreas,
    getShownBlockAt,
    getShownElementAt,
    getClosestBlockUuid,
    getRectInField,
    getBlockOrder,
    isReady: computed(
      () =>
        mutationsReady.value && intersectionReady.value && !isInitalizing.value,
    ),
    settleKey: computed(() => settleKey.value),
    init,
    getDragElement,
    getDragImageElement,
    updateVisibleRects,
    registeredFieldTypes,
    registerBlock,
    unregisterBlock,
    registeredBlockUuids,
    getDebugData,
    getRegisteredField,
    getFieldsAllowingFragment,
    registeredBlocks: computed(() => registeredBlocks),
    getBoundingClientRect,
    generallyAvailableFragments,
  }
}
