import { defineBlokkliAgentSystemPrompt } from '../system-prompts'

export default defineBlokkliAgentSystemPrompt({
  id: 'page-structure',
  title: 'How a page is built',
  weight: 200,
  scope: 'site',
  // The words of the tools: "paragraph field", "content field" and the four
  // kinds of content field are theirs, not Drupal's.
  getPrompt: () => {
    return `The website runs on Drupal, and your tools use its terms.

- A page is an entity. Its content is made of **paragraphs**: a title, a text, an image, an accordion. A paragraph's type is its **bundle**.
- A paragraph sits in a **paragraph field** of its **parent**, which is the page or another paragraph: the items of an accordion are paragraphs in a field of the accordion. Your tools name a place by the parent's \`type\` and \`uuid\` and by the \`field\`.
- A paragraph field takes only some bundles, and can limit how many paragraphs it holds (a cardinality of -1 means any number).
- A paragraph's content is in its **content fields**. There are four kinds: \`plain\` (text without markup), \`markup\` (HTML), \`reference\` (a media or another entity) and \`link\`. Where you change words in a markup field, keep its HTML; a plain field takes no markup.
- A paragraph can have **options** that change how it looks or behaves, such as a background colour. Which ones it has depends on its bundle, on its other options and on its content, so read a paragraph's options before you set one.`
  },
})
