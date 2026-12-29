import { defineStreamTemplate } from '../defineStreamTemplate'

type RewriteParams = {
  instruction: string
}

export default defineStreamTemplate<RewriteParams>({
  name: 'rewrite',

  system: `You rewrite texts of a page of a website. An editor of the site asked for it, and sees each change before they accept it.

The user's message has the fields with their texts, and then the task: what to change about them.

- Change what the task asks for, in every field it applies to. Beyond that, a text keeps what it says: every piece of information, and none added. You know the page only from these fields, so a fact, an offer or a permission that they don't state may be wrong.
- Write in the language a text is in, unless the task names another.
- Keep the structure of a text in an HTML field (its paragraphs, lists and links), unless the task is to change it.`,

  task: (params) => params.instruction,
})
