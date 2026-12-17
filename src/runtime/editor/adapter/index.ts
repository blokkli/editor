/* oxlint-disable typescript-eslint(no-empty-object-type) */
import type { ComputedRef } from 'vue'
import type {
  AddNewBlockEvent,
  AddNewBlocksEvent,
  MoveBlockEvent,
  MoveMultipleBlocksEvent,
} from '../events'
import type { PluginConfigInput } from '../types/pluginConfig'
import type { EntityTranslation, MappedState, Validation } from '../types/state'
import type {
  BlockBundleDefinition,
  EntityTypeBundleInfo,
  EntityTypeInfo,
  FieldConfig,
} from '../types/definitions'
import type { EditBlockEvent } from '../features/edit/types'
import type { UserPermissions } from '../types/permissions'
import type { BlokkliUser } from '../types/user'
import type {
  CreateMediaFromUploadsItem,
  CreateMediaFromUploadsResult,
  UploadedFile,
  UploadFileEvent,
  UploadFileInfo,
  UploadFileResult,
  UploadForm,
} from '../types/uploads'

export interface MutationResponseLike<T> {
  success: boolean
  state?: T
  /**
   * Why the mutation was refused. The editor shows these to the user as they
   * are, so they should be in the user's language and say what to change.
   */
  errors?: string[]
  /**
   * What is wrong with the content. Without `errors`, the editor shows their
   * messages as the reason of a refusal.
   */
  violations?: Validation[]
}

export interface GenericAdapterResponse<T> {
  success: boolean
  data: T
  errors?: string[]
}

export type UpdateEntityFieldValueEvent = {
  fieldName: string
  fieldValue: string
}

type AdapterFormFrameBuilderResult = {
  url: string
}

type AdapterFormFrameBuilderBlockAdd = {
  id: 'block:add'
  data: AddNewBlockEvent
}

type AdapterFormFrameBuilderBlockTranslate = {
  id: 'block:translate'
  data: EditBlockEvent
  langcode: string
}

type AdapterFormFrameBuilderBlockEdit = {
  id: 'block:edit'
  data: EditBlockEvent
}

type AdapterFormFrameBuilderEntityEdit = {
  id: 'entity:edit'
}

type AdapterFormFrameBuilderEntityTranslate = {
  id: 'entity:translate'
  translation: EntityTranslation
}

type AdapterFormFrameBuilderBatchTranslate = {
  id: 'batchTranslate'
}

export type AdapterFormFrameBuilder =
  | AdapterFormFrameBuilderBlockAdd
  | AdapterFormFrameBuilderBlockEdit
  | AdapterFormFrameBuilderBlockTranslate
  | AdapterFormFrameBuilderEntityEdit
  | AdapterFormFrameBuilderEntityTranslate
  | AdapterFormFrameBuilderBatchTranslate

export interface AdapterContext {
  entityType: string
  entityUuid: string
  entityBundle: string
  language: string
}

export type BlokkliAdapterSearchResults<T> = {
  items: T[]
  total: number
  perPage: number
  filters: PluginConfigInput[]
}

export type AdapterSearchArguments = {
  page: number
  filters: Record<string, any>
}

/**
 * Thrown by loadState() when the backend says why there is no state.
 *
 * The editor shows the message in place of its general hint, so it must be
 * written for the user.
 */
export class StateUnavailableError extends Error {}

export interface BlokkliAdapter<T> {
  /**
   * Load the state.
   *
   * Throw a StateUnavailableError to tell the user why there is none.
   */
  loadState(): Promise<T | undefined>

  /**
   * Load the unchanged state.
   */
  loadStateAtIndex?: (index: number) => Promise<T | undefined>

  /*
   * Map the state returned by mutations.
   */
  mapState(state: T): MappedState

  getUserPermissions: () => Promise<UserPermissions[]>

  /**
   * Return the user currently editing. Must always return a non-null user;
   * adapters should treat this as a hard requirement (anonymous editing is
   * not supported by features that consume the user provider).
   */
  getCurrentUser: () => Promise<BlokkliUser>

  /**
   * Return the list of users that can be referenced in the editor (e.g. for
   * `@` mentions in comments). Called lazily on demand and cached by the
   * user provider, so this may be a relatively expensive operation.
   *
   * Optional. Adapters that don't implement this expose an empty user list
   * to consumers — mention pickers will simply show no suggestions.
   */
  getBlokkliUsers?: () => Promise<BlokkliUser[]>

  /**
   * Get a token that lets the user into a route of Nuxt's server, for one
   * purpose: `agent` (the agent's WebSocket and routes) or `composition` (the
   * compile route of compositions).
   *
   * The token is `<timestamp>:<nonce>:<purpose>:<hmac>`, the HMAC-SHA256 of
   * the first three parts with the secret the backend shares with Nuxt's
   * server (`runtimeConfig.blokkli.authSecret`). It's valid for five minutes,
   * and only for its purpose. The backend makes one only for a user with the
   * purpose's permission, and returns null otherwise.
   */
  getAuthToken?: (purpose: string) => Promise<string | null>

  /**
   * Get disabled features at runtime.
   *
   * For example, the "Translation" feature can be disabled if the current
   * entity does not support translations.
   *
   * For features that are always disabled, use the `alterFeatures` option of
   * the module to remove them entirely.
   */
  getDisabledFeatures?: () => Promise<string[]>

  /**
   * Return a list of all types.
   */
  getAllBundles(): Promise<BlockBundleDefinition[]>

  /**
   * Get the field configurations.
   */
  getFieldConfig(): Promise<FieldConfig[]>

  /**
   * Get the deepest level that blocks may be nested at.
   *
   * The blocks in a field of the host entity are on level 1, the blocks in
   * their fields on level 2. The editor doesn't offer to add or move blocks
   * to where they, or the blocks nested in them, would end up deeper.
   *
   * Without this method, there's no limit.
   */
  getMaxNestingLevel?(): number

  /**
   * Add a new block.
   */
  addNewBlock(e: AddNewBlockEvent): Promise<MutationResponseLike<T>>

  /**
   * Add multiple new blocks at once.
   */
  addNewBlocks?(e: AddNewBlocksEvent): Promise<MutationResponseLike<T>>

  /**
   * Move an item.
   */
  moveBlock(e: MoveBlockEvent): Promise<MutationResponseLike<T>>

  /**
   * Move multiple items.
   */
  moveMultipleBlocks(
    e: MoveMultipleBlocksEvent,
  ): Promise<MutationResponseLike<T>>

  /**
   * Get when the edit state was last changed, as an ISO 8601 date (e.g.
   * `2026-05-28T14:32:18.000Z`).
   *
   * The preview asks for it repeatedly and reloads when the value differs from
   * the one before.
   */
  getLastChanged?: () => Promise<string>

  /**
   * Build the URL for forms.
   */
  formFrameBuilder?: (
    e: AdapterFormFrameBuilder,
  ) => AdapterFormFrameBuilderResult | undefined

  userSettings?: {
    /**
     * Load user settings.
     */
    load: () => Promise<string | Record<string, any>>

    /**
     * Persist user settings.
     */
    persist: (settings: string) => Promise<undefined>
  }

  getEntityTypeInfo?: (entityType: string) => EntityTypeInfo | null
  getEntityBundleInfo?: (
    entityType: string,
    bundle: string,
  ) => EntityTypeBundleInfo | null

  /**
   * The bundle of the media created from a file, if the file can be uploaded.
   * As far as the file is known: nothing but its upload type when asking
   * whether such files can be uploaded at all.
   *
   * With getUploadMediaBundle, uploadFile, getUploadForm and
   * createMediaFromUploads, files are uploaded in a dialog, where their media's
   * fields are filled in: in the media library, and dropped on a block's media
   * to replace it.
   */
  getUploadMediaBundle?(e: UploadFileInfo): string | undefined | null

  /**
   * Upload a file to create a media from. Rejects with an error whose message
   * says why the upload failed.
   */
  uploadFile?(e: UploadFileEvent): Promise<UploadFileResult>

  /**
   * Get the form of the media created from an uploaded file, or null if the
   * file is no longer available.
   */
  getUploadForm?(e: { upload: UploadedFile }): Promise<UploadForm | null>

  /**
   * Create the media of uploaded files, through their forms. Returns a result
   * per item, in the same order.
   */
  createMediaFromUploads?(e: {
    items: CreateMediaFromUploadsItem[]
  }): Promise<CreateMediaFromUploadsResult[]>

  /**
   * Delete uploaded files that get no media, such as those of a cancelled
   * dialog. Without it, the backend has to delete them itself.
   */
  deleteUploads?(e: { uploads: UploadedFile[] }): Promise<void>

  /**
   * Generate the alt text of an uploaded image, in the language being edited:
   * for a form that names the field for it (altTextInput). Resolves to null if
   * none could be generated.
   */
  generateUploadAltText?(e: { upload: UploadedFile }): Promise<string | null>
}

/**
 * Methods that adapter extensions can implement.
 * Features augment this interface via module augmentation to add extensible methods.
 * These methods can be implemented by both the base adapter AND extensions.
 */
// Intentionally empty: features augment this interface via declaration merging,
// which requires an interface (a type alias can't be module-augmented). The `T`
// param is unused here but must stay for the augmentations to merge.
// oxlint-disable-next-line typescript/no-empty-object-type, no-unused-vars
export interface AdapterExtensionMethods<T> {
  // Features augment this interface to declare extensible methods
}

/**
 * The full adapter type combining core methods with extensible methods.
 */
export type FullBlokkliAdapter<T> = BlokkliAdapter<T> &
  Partial<AdapterExtensionMethods<T>>

export type BlokkliAdapterFactory<T> = (
  ctx: ComputedRef<AdapterContext>,
) => Promise<FullBlokkliAdapter<T>> | FullBlokkliAdapter<T>

export type AdapterMethods =
  | keyof BlokkliAdapter<any>
  | keyof AdapterExtensionMethods<any>

export function defineBlokkliEditAdapter<T>(
  cb: BlokkliAdapterFactory<T>,
): BlokkliAdapterFactory<T> {
  return cb
}

/**
 * An adapter extension (with namespace assigned by build system).
 */
export interface BlokkliAdapterExtension<T = any> {
  /**
   * Unique namespace (e.g., '@my-org/ai').
   * Assigned by the build system from registerAdapterExtension().
   */
  namespace: string

  /**
   * Extension methods.
   */
  methods: Partial<AdapterExtensionMethods<T>>
}

/**
 * Factory type for extension files.
 * Just returns methods - namespace is assigned externally.
 */
export type BlokkliAdapterExtensionFactory<T> = (
  ctx: ComputedRef<AdapterContext>,
) =>
  | Promise<Partial<AdapterExtensionMethods<T>>>
  | Partial<AdapterExtensionMethods<T>>

/**
 * Define an adapter extension.
 * The namespace is NOT specified here - it's assigned via registerAdapterExtension().
 */
export function defineBlokkliAdapterExtension<T>(
  factory: BlokkliAdapterExtensionFactory<T>,
): BlokkliAdapterExtensionFactory<T> {
  return factory
}
