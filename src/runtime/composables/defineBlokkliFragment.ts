import {
  INJECT_EDIT_CONTEXT,
  INJECT_FIELD_USES_PROXY,
  INJECT_FRAGMENT_CONTEXT,
  INJECT_FRAGMENT_TEXTS,
} from '../helpers/injections'
import { inject, computed } from '#imports'
import type {
  BlockDefinitionOptionsInput,
  DefineBlokkliContext,
  DefineBlokkliFragmentContext,
  FragmentDefinitionInput,
  FragmentTexts,
} from '#blokkli/types/definitions'
import type { GlobalOptionsKey } from '#blokkli-build/generated-types'
import type { FragmentTextsDefinition } from '../../global/types/definitions'
import { fragmentTextsField } from '#blokkli-build/config'
import {
  createFragmentTexts,
  type FragmentTextDefaults,
  type FragmentTextItem,
} from '../helpers/fragmentTexts'

const warnedUnprocessed = new Set<string>()

/**
 * Warns once per key about a stored markup text without its filtered HTML.
 */
function warnUnprocessed(key: string, item: FragmentTextItem) {
  if (warnedUnprocessed.has(key)) {
    return
  }
  warnedUnprocessed.add(key)
  console.warn(
    item.processed === undefined
      ? `[blökkli] The markup text "${key}" of a fragment has no filtered HTML: the fragment's GraphQL fragment has to query "processed" of its texts.`
      : `[blökkli] The backend doesn't know the text "${key}" of a fragment as markup: its schema file may be outdated, or its caches not cleared.`,
  )
}

export function defineBlokkliFragment<
  T extends BlockDefinitionOptionsInput = BlockDefinitionOptionsInput,
  G extends GlobalOptionsKey[] | undefined = undefined,
  X extends FragmentTextsDefinition = Record<never, never>,
>(
  _config: FragmentDefinitionInput<T, G, X>,
  // The build replaces the definition with its key, and passes the defaults
  // of its texts here.
  textDefaults?: FragmentTextDefaults,
): DefineBlokkliFragmentContext<T, G, X> {
  // Provided by the <BlokkliFragment> component.
  // All context logic is handled by its defineBlokkli.
  const ctx = inject(INJECT_FRAGMENT_CONTEXT, null)

  // Can be the case if the fragment component is rendered standalone: the
  // texts show their defaults.
  if (!ctx) {
    return {
      uuid: '',
      index: computed(() => 0),
      isEditing: false,
      parentType: computed(() => undefined),
      fieldListType: computed(() => 'default'),
      siblings: computed(() => []),
      rootBlocks: computed(() => []),
      options: computed(() => ({}) as any),
      provider: computed(() => null),
      texts: createFragmentTexts(
        textDefaults,
        fragmentTextsField,
        () => [],
        () => null,
      ) as FragmentTexts<X>,
    }
  }

  const editContext = inject(INJECT_EDIT_CONTEXT, null)

  // As a block registers (defineBlokkli): only where it's edited, not in a
  // preview, nor where a field in proxy mode renders it as on the site.
  if (
    editContext?.dom &&
    editContext.useBlockRegistration &&
    ctx.isEditing &&
    !inject(INJECT_FIELD_USES_PROXY, false)
  ) {
    editContext.useBlockRegistration(editContext.dom, ctx.uuid)
  }

  const items = inject(INJECT_FRAGMENT_TEXTS, null)
  const texts = createFragmentTexts(
    textDefaults,
    fragmentTextsField,
    () => items?.value ?? [],
    () => ctx.provider.value?.language,
    import.meta.dev ? warnUnprocessed : undefined,
  ) as FragmentTexts<X>

  return {
    ...(ctx as DefineBlokkliContext<T, G>),
    texts,
  }
}
