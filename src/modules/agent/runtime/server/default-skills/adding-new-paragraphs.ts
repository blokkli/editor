import pageContext from '../default-system-prompts/page-context'
import paragraphBundles from '../default-system-prompts/paragraph-bundles'
import { defineBlokkliAgentSkill } from '../skills'

export default defineBlokkliAgentSkill({
  name: 'adding-new-paragraphs',
  label: { en: 'Adding new paragraphs', de: 'Neue Blöcke hinzufügen' },
  description:
    'Load it before you add paragraphs for the first time in a conversation: how to nest them, fill their fields and place them.',
  // The parent of a new paragraph is in the system prompt: this text sends
  // the model to no read for it (it once said to call get_child_paragraphs
  // first, which cost a request before every add to the page).
  getContents: () => `
- Choose the bundle from "${paragraphBundles.title}" in the system prompt, by what it is for. A bundle with paragraph fields ("Paragraphs in: …") is a container: what belongs to it goes into its fields, not next to it. A section's title goes into the section when one of its fields takes titles.
- Add a container with what it holds in one add_paragraphs call, with \`children\`: the container's paragraph fields by name, each with its paragraphs. A child can have children of its own.
- Give each new paragraph its content in the same call (\`contentFields\`), and with \`options\` the options that shouldn't be the defaults.
- Write the parent yourself: "${pageContext.title}" in the system prompt has it for the page and for a paragraph. A position of "start" or "end" needs nothing more; one before or after a paragraph needs that paragraph's UUID.
- get_bundle_info has what the system prompt's lists leave out: the bundles a paragraph's field takes, the kind of each content field (plain, markup, reference, link), and a bundle's options when you ask it for one or two bundles. Call it when you need one of these, for the bundles you are about to add.
- A paragraph that ended up in the wrong place is moved with move_paragraphs, not added again.
`,
})
