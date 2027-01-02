# Token descriptions out of the page's bundle

The renderer imports the whole project `tokens.ts` (`composition-definitions`,
built in `src/modules/composition/build/templates/components.ts`): every
visitor's bundle gets the tokens' labels, descriptions and `cssValue`s and the
site classes' descriptions, which only the agent's guide and the compiler read.
Moved here on 2026-12-14 from the composition plan.

## Idea

Split the template: the page gets what rendering needs (the groups' `property`
and `propertyValue`, the tokens' `value`, the breakpoints, the layout); the
guide and the compile route get the rest.
