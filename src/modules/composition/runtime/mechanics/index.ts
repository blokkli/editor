// The mechanics a project's own composition components can use
// (#blokkli/composition/mechanics): while editing, show the selected block
// that an inactive panel, a closed overlay or another step holds, as blökkli's
// own components do.
export { onSelection, onReveal, holderIndex } from './reveal'
export type { SelectionHandler } from './reveal'
export { useOneAtATime } from './useOneAtATime'
