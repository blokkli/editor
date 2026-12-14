# Dropping paragraphs into a composition

Editors can't add, move or remove a composition's placed paragraphs: only the
source changes its structure, through the agent (decided on 2026-11-15, as
Gutenberg's `templateLock: 'contentOnly'`). Dropping media onto a placed
paragraph's own field works. Moved here on 2026-12-14 from the composition plan.

## Idea

Either can come on top of today's model:

- **Open places:** a tag without its paragraph becomes a drop target
  (`defineDropAreas`), so a paragraph dragged out can come back, or an editor
  fills an empty place.
- **Swapping** two placed paragraphs of one type by exchanging their keys.
