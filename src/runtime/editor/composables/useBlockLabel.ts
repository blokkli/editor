import { useBlokkli } from '#imports'
import {
  fragmentBlockBundle,
  fromLibraryBlockBundle,
} from '#blokkli-build/config'

/**
 * What a block is called: its fragment's label, its library item's, or its
 * type's.
 *
 * Returns the function that names a block by its bundle and its props (a
 * fragment's name and a library item are props of the block).
 */
export function useBlockLabel(): (
  bundle: string,
  props?: Record<string, any>,
) => string {
  const { definitions, types } = useBlokkli()

  return (bundle, props) => {
    if (bundle === fragmentBlockBundle && props?.name) {
      const label = definitions.getFragmentDefinition(props.name)?.label
      if (label) {
        return label
      }
    }

    if (bundle === fromLibraryBlockBundle && props?.libraryItem?.label) {
      return props.libraryItem.label
    }

    return types.getBlockBundleDefinition(bundle)?.label || bundle
  }
}
