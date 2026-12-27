import type { Page } from 'playwright-core'

/**
 * Adds an image paragraph with a seeded media to the page's main field, and
 * returns its UUID: the same adapter call a drop from the media library makes,
 * without the drag gesture. The media is found in the library by its name
 * (content/media.yml): Drupal references it by its numeric ID.
 */
export function addImageBlock(page: Page, mediaName: string): Promise<string> {
  return page.evaluate(async (mediaName) => {
    const app = window.__BLOKKLI__!.app!
    const { items } = await app.adapter.mediaLibraryGetResults!({
      filters: {},
      page: 0,
    })
    const media = items.find((item) => item.label === mediaName)
    if (!media) {
      throw new Error(`The media library has no "${mediaName}".`)
    }
    const before = app.state.getAllUuids()
    await app.state.mutateWithLoadingState(() =>
      app.adapter.mediaLibraryAddBlock!({
        host: {
          type: app.context.value.entityType,
          uuid: app.context.value.entityUuid,
          fieldName: 'field_paragraphs',
        },
        preceedingUuid: null,
        targetBundle: 'image',
        item: {
          itemType: 'media_library',
          element: () => document.body,
          itemBundles: ['image'],
          mediaId: media.mediaId,
          mediaBundle: 'image',
          label: media.label,
        },
      }),
    )
    const added = app.state.getAllUuids().find((uuid) => !before.includes(uuid))
    if (!added) {
      throw new Error(`No paragraph was added for "${mediaName}".`)
    }
    return added
  }, mediaName)
}
