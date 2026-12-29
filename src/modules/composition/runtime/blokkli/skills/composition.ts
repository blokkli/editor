import { models } from '#blokkli-build/agent-server'
import { defineBlokkliAgentSkill } from '#blokkli/agent/server/skills'
import { takesImages } from '#blokkli/agent/shared/models'

/**
 * The numbered steps of the workflow, after the ones that are always there.
 *
 * Whether the model can look at what it built is read when a conversation
 * begins, not when this file loads: the build's values import the skills.
 * Where the model takes no images, take_screenshot isn't one of its tools,
 * and the text doesn't name it.
 */
function lastSteps(): string {
  return [
    ...(takesImages(models)
      ? [
          "**take_screenshot** shows you the composition as a visitor sees it. It's loaded with this skill. Look at a composition after you created it and after a change to its layout or its look: one call with the composition as `paragraph` and the devices `desktop` and `phone`. Then fix what the screenshots show: elements that overlap or are cut off, a text that is hard to read, uneven spacing, a layout that doesn't work on the phone. Look again after a fix that changed the layout, but not more than three times for one request of the user: tell them what is left.",
        ]
      : []),
    'A long composition (a timeline, many cards) is written in parts: create it with its first parts and their CSS, then add the rest with edit_composition. One tool call has to fit in one response.',
  ]
    .map((step, index) => `${index + 6}. ${step}`)
    .join('\n')
}

export default defineBlokkliAgentSkill({
  name: 'composition',
  label: { en: 'Building compositions', de: 'Kompositionen bauen' },
  description:
    'Load it before you create a composition: a bespoke, custom-designed section (a campaign hero, a landing page section, a custom layout, an animated section) that no paragraph type offers. Also before you change a paragraph that is one ("blokkli_composition").',
  // What writing a new one takes, and what fixing it after a look takes:
  // without edit_composition, that fix was a response that only loaded it.
  // The other tools that the text names came with this skill once, and the
  // model test's conversations never called them. The text says which of
  // them a task needs. take_screenshot is only loaded where it's one of the
  // conversation's tools.
  tools: [
    'get_composition_guide',
    'create_composition',
    'edit_composition',
    'take_screenshot',
  ],
  getContents: () => `
# Compositions

A composition is a paragraph that holds a bespoke section you design: markup that looks like a Vue single-file component, with a \`<style>\` block. Use it when the regular paragraph types can't express what the user wants; prefer them for ordinary content.

Writing a composition needs a permission that not every user has. Without it, get_composition_guide and the tools that write refuse and say so: tell the user, and offer the regular paragraph types. Reading one (get_composition, get_composition_html) works for everyone.

## Workflow

get_composition_guide, create_composition and edit_composition are loaded with this skill. Load the other tools named here with load_tools when a step needs them, all of a step's in one call.

1. Call **get_composition_guide** once in a conversation, and again after the conversation was replaced by a summary: the guide is gone with its messages then. It has everything: what the markup may hold, the site's paragraphs (images, links) and how to place them, the CSS rules, the design tokens, the breakpoints and the site's conventions. Follow it.
2. Find images with **search_media** and pages with **search_content**.
3. To add one: **create_composition** with the source, its texts, the values of the paragraphs it places (\`paragraphs\`) and the parent field. Running text with paragraphs, lists or links is a markup text (\`v-html\`), given as HTML, where the guide offers them.
4. To change one: **get_composition** (its source, texts and paragraphs' values), then **edit_composition** to replace snippets of it (the usual way: every change in one call, as \`edits\`), or **update_composition** to replace it all. To change only an image or a link, give edit_composition just \`paragraphs\`. **get_composition_html** shows how its images and links render, to style them. To change only a wording, use **update_text_fields**: it changes in every place that shows the text. For one place only, edit_composition gives that place a key of its own. Read a composition once: an edit's result shows the lines it changed (\`changed\`), and every write returns the source's new \`version\`, so the next edit or update_composition follows from what you have. Read again when an \`old_string\` isn't found or a version is refused.
5. A refused source lists every problem with its line and the line's text: fix them all and send it again. A written one may come back with warnings (raw values, CSS the browser doesn't understand): fix those worth fixing. It may also come back with \`issues\`: what the editor's checks flag in the composition as it renders (a text with too little contrast, a skipped heading level), after a change only what the change brought. Fix what the source decides. Tell the user what it doesn't (an image's alt text belongs to its media) and what is \`to_review\`: the check couldn't decide, like the contrast of a text over a photo, so someone has to look.
${lastSteps()}

## IMPORTANT

- Don't use add_paragraphs, set_paragraph_options or delete_paragraphs for a composition or the paragraphs it places: use the tools above.
- In a translation, the composition tools don't write. Its texts and a link's label are translated with update_text_fields, like any field. Literal text in its markup is the same in every language.
`,
})
