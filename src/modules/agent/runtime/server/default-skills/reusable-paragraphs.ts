import { defineBlokkliAgentSkill } from '../skills'

export default defineBlokkliAgentSkill({
  name: 'from-library-reusable-paragraphs',
  label: { en: 'Reusable paragraphs', de: 'Blöcke aus der Bibliothek' },
  description:
    'The library of reusable paragraphs: paragraphs that several pages share. Load it before you search that library, or change or detach a paragraph that comes from it ("from_library"). The texts and media of such a paragraph can\'t be changed on the page: that is done in the library.',
  // No tools: which of the library's three a task takes depends on the task.
  getContents: () => `
- A paragraph of the type "from_library" shows a paragraph of the library: one original, shared by every page that shows it. A change to the original changes all of those pages.
- Its texts, its media and the paragraphs inside it can't be changed on this page. The user changes them in the original: a double click on the paragraph opens it in an editor of its own. Tell them so when they ask for such a change.
- Its options can be changed here, with set_paragraph_options, and only for this page: they belong to the "from_library" paragraph and take the place of the original's.
- detach_reusable_paragraph makes it a paragraph of this page: a copy that can be changed like any other, and that no longer gets the original's changes. Ask before you detach one.
- search_reusable_paragraphs finds paragraphs in the library, and add_reusable_paragraph adds one to the page.
- Load the tools you need of these with load_tools.
`,
})
