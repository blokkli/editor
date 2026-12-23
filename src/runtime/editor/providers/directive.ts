import type { EntityContext } from '#blokkli/types'
import { falsy } from '#blokkli/helpers'
import type { UiProvider } from './ui'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  type ComputedRef,
} from '#imports'
import {
  onBlokkliEvent,
  useDelayedIntersectionObserver,
} from '#blokkli/editor/composables'
import { itemEntityType } from '#blokkli-build/config'
import { isInsideRect } from '#blokkli/editor/helpers/geometry'
import type { DebugProvider } from './debug'
import type { Rectangle } from '../types/geometry'
import type { BlokkliDirectiveType } from '#blokkli/types/directives'

export type ValueElementType = 'iframe'

type ValueElementEntry = {
  uuid: string
  type: ValueElementType
  value: string
}

type EditableFieldData = EntityContext & {
  key: string
  fieldName: string
  directiveType: BlokkliDirectiveType
  isComponent: boolean
  getValue?: () => string
}

/**
 * One element that shows a field. A field can be shown in several places: the
 * same text as a heading and in a table of contents.
 */
export type FieldPlace = EditableFieldData & {
  element: HTMLElement
}

type EditableRectangle = Rectangle & { key: string }

type RegisteredPlace = {
  data: FieldPlace
  /** Where it lies on the artboard, once measured. */
  rect: EditableRectangle | null
  /** Whether it's in the viewport or close to it. */
  isVisible: boolean
}

export type DirectiveProvider = {
  /**
   * Initialize the directive provider.
   *
   * Starts the IntersectionObserver to track directive element visibility and positions.
   */
  init: () => void

  /**
   * Register a directive element for tracking.
   *
   * Starts observing the element with IntersectionObserver to track visibility and position.
   * Several elements can show the same field: each is a place of its own.
   *
   * @param el - The HTML element with the directive
   * @param fieldName - The field name
   * @param entity - The entity context (type, bundle, UUID)
   * @param type - The directive type ('editable' or 'droppable')
   * @param isComponent - Whether this is a component-based field
   * @param getValue - Optional function to get the current field value
   */
  registerDirectiveElement: (
    el: HTMLElement,
    fieldName: string,
    entity: EntityContext,
    type: BlokkliDirectiveType,
    isComponent: boolean,
    getValue?: () => string,
  ) => void

  /**
   * Unregister a directive element from tracking.
   *
   * Stops observing the element and forgets it. The field's other places stay.
   *
   * @param el - The HTML element to unregister
   * @param fieldName - The field name
   * @param entity - The entity context
   * @param type - The directive type
   */
  unregisterDirectiveElement: (
    el: HTMLElement,
    fieldName: string,
    entity: EntityContext,
    type: BlokkliDirectiveType,
  ) => void

  /**
   * Get rectangles for all visible directives of a specific type.
   *
   * Only includes directives currently in the viewport. A field that is shown in
   * several places has a rectangle for each, all with the field's key.
   *
   * @param directiveType - The directive type to filter by
   * @returns Array of rectangles for visible directives
   */
  getVisible: (directiveType: BlokkliDirectiveType) => Rectangle[]

  /**
   * Find the editable field at a specific screen coordinate.
   *
   * Converts screen coordinates to artboard space and checks if any visible
   * editable field contains the point.
   *
   * @param x - Screen X coordinate
   * @param y - Screen Y coordinate
   * @returns The place of the editable field at that point, or undefined
   */
  getEditableAtPoint: (x: number, y: number) => FieldPlace | undefined

  /**
   * Find the droppable field at a specific screen coordinate.
   *
   * Converts screen coordinates to artboard space and checks if any visible
   * droppable field contains the point.
   *
   * @param x - Screen X coordinate
   * @param y - Screen Y coordinate
   * @returns The place of the droppable field at that point, or undefined
   */
  getDroppableAtPoint: (x: number, y: number) => FieldPlace | undefined

  /**
   * Get all editable fields for a specific block.
   *
   * Only returns 'editable' type directives on block entities. Each field once,
   * with its main place, in the order of the document.
   *
   * @param uuid - The block UUID
   * @returns Array of editable fields for the block
   */
  getEditablesForBlock: (uuid: string) => FieldPlace[]

  /**
   * Get all currently registered editable fields, across both the host entity
   * and all blocks. Intended for debug/test tooling that needs to enumerate
   * every editable on the page. Each field once, with its main place.
   *
   * @returns Array of all 'editable' type directive fields
   */
  getAllEditables: () => FieldPlace[]

  /**
   * Get all droppable field elements.
   *
   * Returns fields with the 'droppable' directive type along with their HTML
   * elements. Each field once, with its main place.
   *
   * @returns Array of droppable field data with elements
   */
  getDroppableElements: () => FieldPlace[]

  /**
   * Get every place of all droppable fields: a field that is shown in several
   * places takes drops on each of them.
   *
   * @returns Array of places, those of a field in the order of the document
   */
  getDroppablePlaces: () => FieldPlace[]

  /**
   * Find the HTML element for an editable field: its main place.
   *
   * @param fieldName - The field name
   * @param host - The host entity context
   * @returns The field's HTML element, or undefined if not found
   */
  findEditableElement: (
    fieldName: string,
    host: EntityContext,
  ) => HTMLElement | undefined

  /**
   * Find the main place of an editable field: the first one in the document that
   * is displayed, or else the first one.
   *
   * @param fieldName - The field name
   * @param host - The host entity context
   * @returns The place, or undefined if the field isn't shown
   */
  findEditable: (
    fieldName: string,
    host: EntityContext,
  ) => FieldPlace | undefined

  /**
   * Find every place of an editable field.
   *
   * @param fieldName - The field name
   * @param host - The host entity context
   * @returns The places, in the order of the document
   */
  findEditablePlaces: (fieldName: string, host: EntityContext) => FieldPlace[]

  /**
   * Register a value element for a block.
   *
   * Used by companion components (e.g. BlokkliIframe) to make runtime values
   * available to option editors during editing.
   */
  registerValueElement: (
    uuid: string,
    type: ValueElementType,
    value: string,
  ) => void

  /**
   * Unregister a value element for a block.
   */
  unregisterValueElement: (uuid: string, type: ValueElementType) => void

  /**
   * Get the registered value for a specific block and type.
   */
  getValueElement: (uuid: string, type: ValueElementType) => string | undefined

  /**
   * Get all registered values for a given type.
   */
  getValueElements: (type: ValueElementType) => ValueElementEntry[]

  /**
   * Whether the directive provider is ready.
   *
   * Ready when IntersectionObserver is initialized and initial measurements are complete.
   */
  isReady: ComputedRef<boolean>

  /**
   * Settlement key that increments after directive changes settle.
   *
   * Useful for triggering reactivity after directives are registered/unregistered.
   */
  settleKey: ComputedRef<number>
}

export default function (
  debug: DebugProvider,
  ui: UiProvider,
): DirectiveProvider {
  const logger = debug.createLogger('DirectiveProvider')
  let initTimeout: null | number = null
  const isInitalizing = ref(true)
  let stateReloadTimeout: number | null = null

  /** The places of each field, by its key. */
  const fields: Map<string, RegisteredPlace[]> = new Map()

  const valueElements = new Map<string, ValueElementEntry>()

  function getValueElementKey(uuid: string, type: ValueElementType): string {
    return `${type}:${uuid}`
  }

  function registerValueElement(
    uuid: string,
    type: ValueElementType,
    value: string,
  ) {
    valueElements.set(getValueElementKey(uuid, type), { uuid, type, value })
  }

  function unregisterValueElement(uuid: string, type: ValueElementType) {
    valueElements.delete(getValueElementKey(uuid, type))
  }

  function getValueElement(
    uuid: string,
    type: ValueElementType,
  ): string | undefined {
    return valueElements.get(getValueElementKey(uuid, type))?.value
  }

  function getValueElements(type: ValueElementType): ValueElementEntry[] {
    return [...valueElements.values()].filter((v) => v.type === type)
  }

  let settleTimeout: number | null = null
  const settleKey = ref(0)

  function doInitTimeout() {
    if (initTimeout) {
      window.clearTimeout(initTimeout)
    }

    if (isInitalizing.value) {
      initTimeout = window.setTimeout(() => {
        isInitalizing.value = false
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

  function getAllPlaces(): RegisteredPlace[] {
    return [...fields.values()].flat()
  }

  function getVisiblePlaces(
    directiveType: BlokkliDirectiveType,
  ): RegisteredPlace[] {
    return getAllPlaces().filter(
      (place) => place.isVisible && place.data.directiveType === directiveType,
    )
  }

  function getVisible(directiveType: BlokkliDirectiveType): Rectangle[] {
    return getVisiblePlaces(directiveType)
      .map((place) => place.rect)
      .filter(falsy)
  }

  function getEditableKey(
    fieldName: string,
    entity: Pick<EntityContext, 'type' | 'uuid'>,
    directiveType: BlokkliDirectiveType,
  ): string {
    return `${directiveType}:${entity.type}:${entity.uuid}:${fieldName}`
  }

  /** Measure a place, which keeps its rectangle's object. */
  function updateRect(
    place: RegisteredPlace,
    scale: number,
    offset: { x: number; y: number },
  ) {
    const { x, y, width, height } = ui.getAbsoluteElementRect(
      place.data.element.getBoundingClientRect(),
      scale,
      offset,
    )
    place.rect = Object.assign(place.rect ?? {}, {
      x,
      y,
      width,
      height,
      key: place.data.key,
    })
  }

  function intersectionCallback(entries: IntersectionObserverEntry[]) {
    const scale = ui.artboardScale.value
    const offset = ui.artboardOffset.value
    const intersecting = new Map(
      entries.map((entry) => [entry.target, entry.isIntersecting]),
    )

    for (const place of getAllPlaces()) {
      const isIntersecting = intersecting.get(place.data.element)
      if (isIntersecting === undefined) {
        continue
      }
      updateRect(place, scale, offset)
      place.isVisible = isIntersecting
    }
  }

  const intersectionObserver = useDelayedIntersectionObserver(
    intersectionCallback,
    {
      rootMargin: '400px 0px 400px 0px',
    },
  )

  function registerDirectiveElement(
    el: HTMLElement,
    fieldName: string,
    entity: EntityContext,
    directiveType: BlokkliDirectiveType,
    isComponent: boolean,
    getValue?: () => string,
  ) {
    const key = getEditableKey(fieldName, entity, directiveType)
    const data: FieldPlace = {
      ...entity,
      fieldName,
      directiveType,
      key,
      isComponent,
      getValue,
      element: el,
    }
    const others = (fields.get(key) ?? []).filter(
      (place) => place.data.element !== el,
    )
    fields.set(key, [...others, { data, rect: null, isVisible: false }])
    // An element that is observed already is only reported if it's observed anew.
    intersectionObserver.unobserve(el)
    intersectionObserver.observe(el)

    logger.log('Registered directive element', data)

    doInitTimeout()
    doSettleTimeout()
  }

  function unregisterDirectiveElement(
    el: HTMLElement,
    fieldName: string,
    entity: EntityContext,
    directiveType: BlokkliDirectiveType,
  ) {
    const key = getEditableKey(fieldName, entity, directiveType)
    logger.log('Unregistered directive element', key)
    const others = (fields.get(key) ?? []).filter(
      (place) => place.data.element !== el,
    )
    if (others.length) {
      fields.set(key, others)
    } else {
      fields.delete(key)
    }
    // The element can still show another field: a text and a link's target.
    if (!getAllPlaces().some((place) => place.data.element === el)) {
      intersectionObserver.unobserve(el)
    }

    doSettleTimeout()
  }

  function init() {
    intersectionObserver.init()
  }

  function getPlaceAtPoint(
    directiveType: BlokkliDirectiveType,
    x: number,
    y: number,
  ): FieldPlace | undefined {
    const scale = ui.artboardScale.value
    const offset = ui.artboardOffset.value

    // Convert screen coordinates to artboard-relative coordinates
    const artboardX = x / scale - offset.x / scale
    const artboardY = y / scale - offset.y / scale

    return getVisiblePlaces(directiveType).find(
      ({ rect }) => rect && isInsideRect(artboardX, artboardY, rect),
    )?.data
  }

  function updateRects() {
    const scale = ui.artboardScale.value
    const offset = ui.artboardOffset.value

    // Either all places or just the visible ones.
    const places = getAllPlaces()
    for (const place of places) {
      if (places.length < 150 || place.isVisible) {
        updateRect(place, scale, offset)
      }
    }
  }

  function handleRefresh() {
    if (stateReloadTimeout) {
      window.clearTimeout(stateReloadTimeout)
    }
    if (getAllPlaces().filter((place) => place.isVisible).length < 150) {
      updateRects()
    }

    stateReloadTimeout = window.setTimeout(updateRects, 300)
  }

  /** Sorts places by the order of the document. */
  function byPosition(a: FieldPlace, b: FieldPlace): number {
    return a.element.compareDocumentPosition(b.element) &
      Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1
  }

  /** The places of a field, in the order of the document. */
  function getPlaces(key: string): FieldPlace[] {
    return (fields.get(key) ?? []).map((place) => place.data).sort(byPosition)
  }

  /**
   * The place that stands for the field: the first one that is displayed. A
   * place for another width of the window isn't.
   */
  function getMainPlace(key: string): FieldPlace | undefined {
    const places = getPlaces(key)
    if (places.length < 2) {
      return places[0]
    }
    return places.find((place) => place.element.checkVisibility()) ?? places[0]
  }

  function getKeys(prefix: string): string[] {
    return [...fields.keys()].filter((key) => key.startsWith(prefix))
  }

  /** The main place of every field whose key begins with the prefix. */
  function getMainPlaces(prefix: string): FieldPlace[] {
    return getKeys(prefix).map(getMainPlace).filter(falsy)
  }

  function getEditablesForBlock(uuid: string): FieldPlace[] {
    return getMainPlaces(
      getEditableKey('', { type: itemEntityType, uuid }, 'editable'),
    ).sort(byPosition)
  }

  function findEditable(
    fieldName: string,
    host: EntityContext,
  ): FieldPlace | undefined {
    return getMainPlace(getEditableKey(fieldName, host, 'editable'))
  }

  onBlokkliEvent('state:reloaded', () => {
    handleRefresh()
    doSettleTimeout()
  })
  onBlokkliEvent('ui:resized', handleRefresh)
  onBlokkliEvent('option:finish-change', handleRefresh)
  onBlokkliEvent('ui:update-rects', handleRefresh)
  // The dom provider measured the blocks again, after they may have moved. The
  // fields in them move with them, and on screen the IntersectionObserver
  // doesn't report it. Once per frame at most.
  onBlokkliEvent('block:resize', updateRects)

  onMounted(() => {
    doInitTimeout()
  })

  onBeforeUnmount(() => {
    if (stateReloadTimeout) {
      window.clearTimeout(stateReloadTimeout)
    }
  })

  return {
    registerDirectiveElement,
    unregisterDirectiveElement,
    init,
    getVisible,
    getEditableAtPoint: (x, y) => getPlaceAtPoint('editable', x, y),
    getDroppableAtPoint: (x, y) => getPlaceAtPoint('droppable', x, y),
    findEditable,
    findEditablePlaces: (fieldName, host) =>
      getPlaces(getEditableKey(fieldName, host, 'editable')),
    getEditablesForBlock,
    getAllEditables: () => getMainPlaces('editable:'),
    findEditableElement: (fieldName, host) =>
      findEditable(fieldName, host)?.element,
    getDroppableElements: () => getMainPlaces('droppable:'),
    getDroppablePlaces: () => getKeys('droppable:').flatMap(getPlaces),
    registerValueElement,
    unregisterValueElement,
    getValueElement,
    getValueElements,
    isReady: computed(() => !isInitalizing.value),
    settleKey: computed(() => settleKey.value),
  }
}
