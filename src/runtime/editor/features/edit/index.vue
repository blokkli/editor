<template>
  <PluginItemAction
    id="edit"
    edit-only
    :title="$t('edit', 'Edit', { more: true })"
    :disabled="editDisabledReason"
    meta
    key-code="E"
    icon="bk_mdi_edit"
    :weight="-100"
    @click="onClick"
  />
</template>

<script lang="ts" setup>
import { computed, useBlokkli, defineBlokkliFeature } from '#imports'
import { PluginItemAction } from '#blokkli/editor/plugins'
import { onBlokkliEvent } from '#blokkli/editor/composables'
import type { RenderedFieldListItem } from '#blokkli/editor/types/field'
import { featureFragmentNames } from '#blokkli-build/editor-config'
import { fragmentBlockBundle, itemEntityType } from '#blokkli-build/config'
import { getComplexOption } from '#blokkli/editor/helpers/complexOption'
import { splitFieldName } from '../../../../global/helpers/textFieldName'

defineBlokkliFeature({
  id: 'edit',
  icon: 'bk_mdi_edit',
  label: 'Edit',
  description: 'Provides an action to edit a block.',
  requiredAdapterMethods: ['formFrameBuilder'],
})

const {
  eventBus,
  selection,
  state,
  $t,
  adapter,
  definitions,
  permissions,
  types,
} = useBlokkli()

const userCanEditLibraryItems = computed(() =>
  permissions.hasPermission('edit_library_item'),
)

// The URL of the library item's page, if the adapter can build it.
function getLibraryItemEditUrl(item: RenderedFieldListItem): string | null {
  if (!item.library || !adapter.getLibraryItemEditUrl) {
    return null
  }
  return adapter.getLibraryItemEditUrl({
    libraryItemUuid: item.library.libraryItemUuid,
    libraryItemId: item.library.libraryItemId,
  })
}

function isFragment(item: RenderedFieldListItem): boolean {
  return item.bundle === fragmentBlockBundle
}

function isFeatureFragment(item: RenderedFieldListItem): boolean {
  return (
    !!item.fragment?.name && featureFragmentNames.includes(item.fragment.name)
  )
}

/**
 * The fragment's definition has texts, which Edit opens if the adapter can
 * save them.
 */
function hasTexts(item: RenderedFieldListItem): boolean {
  if (!adapter.updateFieldValueBatched) {
    return false
  }
  return types
    .getEditableFields({
      type: itemEntityType,
      uuid: item.uuid,
      bundle: item.bundle,
    })
    .some((field) => splitFieldName(field.name).key !== null)
}

const editDisabledReason = computed<false | string>(() => {
  const item = selection.item.value

  // Editing is only possible when a single block is selected.
  if (!item) {
    return false
  }

  // Nothing changes in a read-only field, nor inside a restricted block; a
  // block that its host places is edited where it is. A reusable block edits
  // its library item, which they don't restrict.
  if (
    !item.library?.libraryItemUuid &&
    !permissions.canChangeBlockContent(item.uuid)
  ) {
    return $t(
      'noEditPermission',
      'You do not have permission to edit this block.',
    )
  }

  // Fragments provided by features can always be edited, others when they
  // have texts.
  if (isFragment(item)) {
    return isFeatureFragment(item) || hasTexts(item)
      ? false
      : $t('editFragmentNotEditable', 'This fragment cannot be edited.')
  }

  const definition = definitions.getBlockDefinition(
    item.bundle,
    item.fieldListType,
    item.parentBlockBundle,
  )

  // Editing is explicitly disabled via the definition, but still allow it if
  // the block has a complex option that can be opened.
  if (definition?.editor?.disableEdit && !getComplexOption(definition)) {
    return $t('editingDisabled', 'Editing is disabled for this block type.')
  }

  if (!permissions.checkBlockBundlePermission(item.bundle, 'edit')) {
    return $t(
      'noEditPermission',
      'You do not have permission to edit this block.',
    )
  }

  // For reusable blocks, editing is only possible if the adapter can build the
  // URL of the library item's page.
  if (item.library?.libraryItemUuid) {
    if (!userCanEditLibraryItems.value) {
      return $t(
        'editNoLibraryPermission',
        'You do not have permission to edit library items.',
      )
    }
    if (
      !getLibraryItemEditUrl(item) ||
      (state.editMode.value !== 'editing' &&
        state.editMode.value !== 'translating') ||
      item.isNew
    ) {
      return $t(
        'editLibraryNotAvailable',
        'This reusable block cannot be edited right now.',
      )
    }
    return false
  }

  if (state.editMode.value !== 'editing') {
    return false
  }

  return false
})

function onClick(items: RenderedFieldListItem[]) {
  if (items.length !== 1) {
    return
  }

  if (editDisabledReason.value) {
    return
  }

  const item = items[0]!

  // Because editing library items inside the current context is not (yet)
  // supported, editing has to happen in a separate window where the host
  // context is the library item entity.
  const libraryItemEditUrl = getLibraryItemEditUrl(item)
  if (item.library && libraryItemEditUrl) {
    eventBus.emit('library:edit-item', {
      url: libraryItemEditUrl,
      label: item.library.label,
      uuid: item.library.libraryItemUuid,
      blockUuid: item.uuid,
    })
    return
  }

  if (isFragment(item)) {
    if (isFeatureFragment(item)) {
      eventBus.emit('fragment:edit', {
        uuid: item.uuid,
        name: item.fragment!.name,
      })
    } else if (hasTexts(item)) {
      eventBus.emit('fragment:edit-texts', { uuid: item.uuid })
    }
    return
  }

  const definition = definitions.getBlockDefinition(
    item.bundle,
    item.fieldListType,
    item.parentBlockBundle,
  )

  if (definition?.editor?.disableEdit) {
    const complexOption = getComplexOption(definition)
    if (complexOption) {
      // Outside editing mode, its translation is edited with "Edit
      // translation…", which opens it too.
      if (state.editMode.value !== 'editing') {
        return
      }
      eventBus.emit('option:edit-complex', {
        uuid: item.uuid,
        key: complexOption.key,
        dataType: complexOption.dataType,
      })
      return
    }
  }

  eventBus.emit('item:edit', {
    uuid: item.uuid,
    bundle: item.bundle,
  })
}

onBlokkliEvent('item:doubleClick', function (block) {
  onClick([block])
})
</script>

<script lang="ts">
export default {
  name: 'Edit',
}
</script>
