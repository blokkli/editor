import { defineBlokkliAgentSkill } from '../skills'

export default defineBlokkliAgentSkill({
  name: 'rewrite-and-translate',
  label: { en: 'Rewrite and Translate', de: 'Umschreiben und Übersetzen' },
  description:
    'Load it before you rewrite or translate texts: when to write a text yourself and when to delegate it, and how the user approves it.',
  // Only the tool for a text the model writes itself: delegate_text_rewrite
  // came with this skill in six conversations of the model test and was
  // called in none. Its templates are in its own parameters.
  tools: ['update_text_fields'],
  getContents: () => `
- One text that isn't long, and words the user gave you, you write yourself, with update_text_fields: \`updates\` for a whole new text, \`operations\` (a search and its replacement) for a change within a text, such as a word, a sentence or a typo.
- Several texts, or a long one, you delegate, with delegate_text_rewrite (load it with load_tools when you don't have it): another model writes them into the page while the user watches. It translates (\`translate\`), rewrites by your instruction (\`rewrite\`) and writes texts for fields that are still empty (\`generate_content\`). Give it every field of the task in one call.
- A rewrite changes how a text says something, not what it says. You have usually read only this text: an activity, an offer or a permission that it doesn't state may be wrong, or ruled out elsewhere on the page.
- Both show the user each changed text, to accept or reject: don't ask before you call them. Only for the exact words the user gave you, update_text_fields can apply a text without asking (\`requireApproval: false\`).
- A user who rejects a text can say why. Go by that reason in your next attempt.
`,
})
