import { defineBlokkliAgentSkill } from '../skills'

export default defineBlokkliAgentSkill({
  name: 'assess-and-fix-readability',
  label: { en: 'Fix Readability', de: 'Lesbarkeit verbessern' },
  description:
    "Load it when the user asks to check or improve how readable the page's texts are.",
  tools: [
    'get_readability_issues',
    'check_readability_for_texts',
    'delegate_text_rewrite',
  ],
  getContents: () => `
1. get_readability_issues finds the texts of the page that are hard to read, each with what was flagged in it. When it finds none, there is nothing to fix: say so.
2. Fix the flagged texts with one delegate_text_rewrite call: \`request\` is \`{ "template": "fix_readability" }\`, and \`fields\` has every field with an issue, each as \`{ "uuid": "…", "fieldName": "…" }\`. The tool does the rest: it rewrites each text, scores the result, tries again for a text that is still hard to read, and shows the user the scores before and after, to accept or reject. Don't pass it the issues, and don't check its results yourself.
3. check_readability_for_texts scores a text that isn't on the page: one you are about to write yourself, or two wordings to compare.
`,
})
