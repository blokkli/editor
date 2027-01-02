import mitt, { type Emitter } from 'mitt'
import type { UpdateBlockOptionEvent } from '../features/options/types'
import type { Coord, Rectangle, Size } from '../types/geometry'
import type { MutatedField, MutatedOptions } from '../types/state'
import type { DraggableExistingBlock, DraggableItem } from '../types/draggable'
import type { InteractionMode, Message } from '../types/ui'
import type {
  BlokkliFieldElement,
  BlokkliItemHost,
  RenderedFieldListItem,
} from '../types/field'
import type { BlokkliClipboardPasteEvent } from '../types/clipboard'

export type SelectStartEvent = {
  uuids: string[]
  mode: InteractionMode
}

/**
 * How much of a scroll's target has to be in view for nothing to scroll: of
 * what the part of the window that shows the page can show of it, on each
 * axis. The scroll moves only the axes on which there is less.
 *
 * - `most`: three quarters. The user asked to see it.
 * - `some`: a fifth. The user only has to be able to spot it. Every scroll of
 *   the agent's asks for this: to what it changed, read, writes or asks about.
 */
export type ScrollInView = 'most' | 'some'

export type ScrollIntoViewEvent =
  | {
      uuid: string
      center?: boolean
      immediate?: boolean

      /** Defaults to `most`. */
      inView?: ScrollInView
    }
  | {
      element: HTMLElement
      center?: boolean
      immediate?: boolean
      highlight?: boolean

      /** Defaults to `most`. */
      inView?: ScrollInView
    }
  | {
      /**
       * An explicit rectangle, in artboard coordinates, to center in the
       * viewport. Unlike the `uuid`/`element` variants — which only scroll when
       * the target is mostly off-screen — this always centers the rect on both
       * axes within the full viewport. Used to bring a precise point (e.g. a
       * drag drop slot) to the exact viewport center.
       */
      rect: Rectangle
      immediate?: boolean
    }

/**
 * Asks whatever keeps an element out of sight to show it: a composition shows
 * the tab, the slide or the step that holds it, and opens its dialog. With
 * `null` nothing is asked to be shown any more: what had opened for an element
 * can close again.
 *
 * A field in proxy mode isn't asked this way: its other blocks have no
 * element, and `pager.show()` shows one.
 */
export type RevealEvent = {
  element: HTMLElement | null
}

export type KeyPressedEvent = {
  code: string
  meta: boolean
  shift: boolean
  originalEvent: KeyboardEvent
}

export type PluginMountEvent = {
  type: 'ItemDropdown'
  id: string
}

export type PluginUnmountEvent = {
  type: 'ItemDropdown'
  id: string
}

export type EditableFieldOpenEvent = {
  fieldName: string
  uuid?: string

  /**
   * The element to open the field at, if it's shown in several places. Default:
   * the first one that is displayed.
   */
  element?: HTMLElement
}

export type DroppableFieldOpenEvent = {
  fieldName: string
  uuid: string
  entityType: string

  /**
   * The element to open the field at, if it's shown in several places. Default:
   * the first one that is displayed.
   */
  element?: HTMLElement
}

export type EditableFieldUpdateEvent = {
  name: string
  entityUuid: string

  /** The text to show, or null for the component's own value again. */
  value: string | null
}

export type UiResizedEvent = {
  width: number
  height: number
}

export type AnimateElementMode = 'leave' | 'enter'

export type BlockAppendEvent = {
  bundle: string
  host: BlokkliItemHost
  afterUuid: string | null
}

export type CanvasDrawEvent = {
  mouseX: number
  mouseY: number
  mouseArtboard: Coord
  artboardOffset: Coord
  artboardScale: number
  artboardSize: Size
  time: number
  selectedUuids: string[]
  dpi: number
}

export type AnimatorAddEvent = {
  id: string
  mode: AnimateElementMode
  height?: number
}

export type MoveBlockEvent = {
  afterUuid: string | null
  item: DraggableExistingBlock
  host: BlokkliItemHost
}

type AnimationFrameFieldArea = {
  key: string
  name: string
  label: string
  isNested: boolean
  rect: DOMRect
  isVisible: boolean
}

export type AnimationFrameEvent = {
  fieldAreas: AnimationFrameFieldArea[]
  mouseX: number
  mouseY: number
  time: number
}

export type AnimationFrameBeforeEvent = {
  time: number
  mouseX: number
  mouseY: number
}

export type MoveMultipleBlocksEvent = {
  afterUuid: string | null
  uuids: string[]
  host: BlokkliItemHost
}

export type AddNewBlockEvent = {
  bundle: string
  host: BlokkliItemHost
  afterUuid: string | null
  /** Optional UUID to use for the new block. If not provided, the adapter generates one. */
  blockUuid?: string
}

export type BlockFieldValue = {
  fieldName: string
  fieldValue: string | { entityType: string; entityId: string }
}

export type AddNewBlocksEventBlock = {
  bundle: string
  /** UUID for the new block. */
  blockUuid: string
  /** Optional default values for the block's editable/droppable fields. */
  values?: BlockFieldValue[]
  /** Storable option values for this block. */
  options?: Record<string, string>
  /** Nested child blocks keyed by block field name. */
  children?: Record<string, AddNewBlocksEventBlock[]>
}

export type AddNewBlocksEvent = {
  blocks: AddNewBlocksEventBlock[]
  host: BlokkliItemHost
  afterUuid: string | null
}

export type UpdatePreviewStateEvent = {
  fields: MutatedField[]
  /** The options of every block, by UUID. */
  mutatedOptions: MutatedOptions
  /** The options of the page itself. */
  mutatedHostOptions: Record<string, string>
  mutatedEntity: Record<any, any>
}

type MultiSelectStartEvent = {
  x: number
  y: number
}

export type DraggableStartEvent = {
  items: DraggableItem[]
  coords: Coord
  mode: InteractionMode
}

export type DropTargetEvent = {
  items: DraggableItem[]
  field: BlokkliFieldElement
  host: BlokkliItemHost
  preceedingUuid: string | null
}

export type GlobalPointerEvent = {
  /**
   * The interaction mode.
   */
  type: InteractionMode

  /**
   * The viewport relative x coordinate.
   */
  x: number

  /**
   * The viewport relative y coordinate.
   */
  y: number

  /**
   * The total distance travelled.
   */
  distance: number
}

export type GlobalPointerUpEvent = GlobalPointerEvent & {
  /**
   * The total duration in miliseconds from the first click or touch to
   * the last click or touch.
   */
  duration: number
}

export type ScrollSelectionIntoViewEvent = {
  center?: boolean
  immediate?: boolean

  /** Defaults to `most`. */
  inView?: ScrollInView
}

/**
 * Pan the artboard to a specific offset. Pass `null` for an axis to leave it
 * unchanged. `immediate` skips the easing animation.
 */
export type SetArtboardOffsetEvent = {
  x?: number | null
  y?: number | null
  immediate?: boolean
}

/**
 * Ask the actions toolbar to make a specific element reachable. If the element
 * lives inside the toolbar's horizontally-scrolled content and is past either
 * edge, the toolbar scrolls so the element clears the arrow buttons. Elements
 * outside the toolbar's vertical extent (group popups, unrelated nodes) are
 * ignored — they sit below the toolbar and are already visible once the group
 * itself is in view.
 */
export type ActionsScrollIntoViewEvent = {
  element: HTMLElement
}

export interface EventbusEvents {
  select: string | string[]
  'select:unselect': undefined
  'select:force': string | string[]
  'select:host': undefined
  'select:host:unselect': undefined
  'multi-select:start': MultiSelectStartEvent
  'dragging:start': DraggableStartEvent
  'dragging:drop': DropTargetEvent
  'dragging:move': Coord
  'dragging:end': undefined
  'add:block:new': AddNewBlockEvent
  updatePreviewState: UpdatePreviewStateEvent
  animationFrame: AnimationFrameEvent
  message: Message
  'message:clear': undefined
  keyPressed: KeyPressedEvent
  editEntity: undefined
  reloadState: undefined
  reloadEntity: (() => void) | undefined

  // Selection.
  'select:start': SelectStartEvent
  'select:toggle': string
  'select:shiftToggle': string
  'select:end': string[] | undefined
  'select:next': string[] | undefined
  'select:prev': string[] | undefined
  'overlay:close': undefined

  // Add action dropped.
  'item:dropped': undefined
  'block:append': BlockAppendEvent

  'item:doubleClick': RenderedFieldListItem

  scrollIntoView: ScrollIntoViewEvent
  scrollSelectionIntoView: ScrollSelectionIntoViewEvent
  reveal: RevealEvent
  setArtboardOffset: SetArtboardOffsetEvent
  'actions:scrollIntoView': ActionsScrollIntoViewEvent
  highlight: HTMLElement | null
  'animationFrame:before': AnimationFrameBeforeEvent
  'animationFrame:after': undefined
  'canvas:draw': CanvasDrawEvent

  'state:reload:before': undefined
  'state:reloaded': undefined

  'option:update': UpdateBlockOptionEvent

  /**
   * Emitted when editing a complex option type (e.g. chart data).
   */
  'option:edit-complex': { uuid: string; key: string; dataType: string }

  /**
   * Emitted after finishing changing options.
   */
  'option:finish-change': undefined

  'plugin:mount': PluginMountEvent
  'plugin:unmount': PluginUnmountEvent

  'editable:open': EditableFieldOpenEvent
  'editable:update': EditableFieldUpdateEvent
  'editable:save': undefined

  'droppable:open': DroppableFieldOpenEvent

  /**
   * Emitted when a blökkli clipboard envelope is pasted into the editor.
   *
   * `data` is a discriminated union of all registered clipboard types
   * (augmentable via `BlokkliClipboardTypes` in
   * `#blokkli/editor/types/clipboard`). `meta` describes the host the
   * payload was produced from, so listeners can apply same-host
   * validation where it matters. Each feature filters by `data.type`.
   */
  'clipboard:paste': BlokkliClipboardPasteEvent

  'sidebar:close': undefined
  'sidebar:open': string

  'action:selected': undefined

  'animator:add': AnimatorAddEvent

  'ui:resized': undefined

  /**
   * Emitted after the blocks were measured again because they may have moved:
   * a block or the page changed its size, a box in the page scrolled, a
   * transition or an animation ended. What the canvas draws around them and
   * the fields in them may have moved too.
   */
  'block:resize': undefined
  'ui:update-rects': undefined
  'add-list:change': undefined
  'window:clickAway': undefined

  'mouse:down': GlobalPointerEvent
  'mouse:move': GlobalPointerEvent
  'mouse:up': GlobalPointerUpEvent

  /**
   * Emitted when a view option is being toggled.
   */
  'view-option:toggle': { id: string }

  /**
   * Emitted when editing a fragment provided by a feature.
   */
  'fragment:edit': { name: string; uuid: string }

  /**
   * Emitted when editing the texts of a fragment that has texts.
   */
  'fragment:edit-texts': { uuid: string }

  'analyze:ignore': { resultId: string; identifier: string }
  'analyze:unignore': { resultId: string; identifier: string }
}

type EventbusEventsType = {
  [K in keyof EventbusEvents]: EventbusEvents[K]
}

export const eventBus = mitt<EventbusEventsType>()

export type Eventbus = Emitter<EventbusEventsType>

export type BlokkliEventBus = Emitter<EventbusEventsType>

export const emitMessage = (
  message: string,
  type: 'success' | 'error' | 'warning' = 'success',
  additional?: string | Error | unknown,
  replace?: boolean,
) => {
  eventBus.emit('message', { type, message, additional, replace })
}

type FrameEventBusEvents = {
  selectItems: string[]
  updatePreviewState: UpdatePreviewStateEvent
  focus: string
  updateOption: UpdateBlockOptionEvent
}

export const frameEventBus = mitt<FrameEventBusEvents>()
