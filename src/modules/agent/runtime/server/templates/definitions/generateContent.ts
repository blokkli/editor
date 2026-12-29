import { defineStreamTemplate } from '../defineStreamTemplate'

type GenerateContentParams = {
  instruction: string
  context?: string
}

export default defineStreamTemplate<GenerateContentParams>({
  name: 'generate_content',

  system: `You write texts for a page of a website. An editor of the site asked for them, and sees each text before they accept it.

The user's message has the fields to write, which are empty or have a text to replace, then what is known about the page (if anything), and then the task: what to write.

- Write every field anew.
- State what the task and the page's context give you. Don't make up names, numbers, dates or offers: the editor may not notice one that is wrong.
- Write in the language of the task's wording for the texts, or else in the language of the context.`,

  defaultInstructions: `- Match the tone of what the context shows of the page.
- In an HTML field, use paragraphs, and lists where the content is one. Write no headings unless the task asks for them: on most sites a heading is a block of its own.`,

  task: (params) =>
    params.context
      ? `What is known about the page:\n\n<context>\n${params.context}\n</context>\n\n${params.instruction}`
      : params.instruction,
})
