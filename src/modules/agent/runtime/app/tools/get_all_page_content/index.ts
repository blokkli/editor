import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import type { MutatedField } from '#blokkli/editor/types/state'
import { findNotShownElement } from '#blokkli/helpers/notShown'
import { renderedText, showsMoreThan } from '../../helpers/rendered'
import { readBlockContentFields } from '../helpers'

export const paramsSchema = z.object({})

type PageParagraph = {
  uuid: string
  bundle: string
  text?: string
  referenceFields?: string[]
  hidden?: true
  translationOutdated?: true
  notRendered?: true
  rendered?: string
  children?: Record<string, PageParagraph[]>
}

/** Where a paragraph is: what holds for it since it holds for its parent. */
type Place = {
  /** The editor renders the parent. */
  rendered: boolean
  /**
   * Out of sight: the parent is, or the paragraph is one that its field
   * doesn't show at the moment.
   */
  notShown: boolean
  /** Visitors don't see the parent. */
  hidden: boolean
}

/**
 * A paragraph that visitors don't see, or one inside it: the editor's lists
 * mark its element (unpublished, or hidden by its options or by the page).
 */
const MUTED = '[data-bk-is-muted="true"]'

const paragraphSchema: z.ZodType<PageParagraph> = z.object({
  uuid: z.string().describe('The paragraph UUID'),
  bundle: z.string().describe('The paragraph type'),
  text: z
    .string()
    .optional()
    .describe(
      "The text of the paragraph's own editable fields, concatenated. Left out when it has none.",
    ),
  referenceFields: z
    .array(z.string())
    .optional()
    .describe(
      'Names of reference/link content fields on this paragraph (e.g., media fields)',
    ),
  hidden: z
    .literal(true)
    .optional()
    .describe(
      "Visitors don't see the paragraph: it is unpublished, or hidden by its options or by the page",
    ),
  translationOutdated: z
    .literal(true)
    .optional()
    .describe(
      "While a translation is edited: the editor marks the paragraph's translation as outdated, since its text changed in the page's source language",
    ),
  notRendered: z
    .literal(true)
    .optional()
    .describe(
      'Nothing renders the paragraph at the moment (its parent shows one paragraph at a time and renders no other), so nothing says what it shows',
    ),
  rendered: z
    .string()
    .optional()
    .describe(
      "What the paragraph shows on the page, as Markdown, without the paragraphs inside it. For a paragraph that shows more than its own text: one with a reference field, one without a text of its own, and one that shows words its text doesn't have. The rendered text, not a stored value: the backend changes text while it renders, and much of it belongs to no field of the paragraph.",
    ),
  children: z
    .record(z.string(), z.array(z.lazy(() => paragraphSchema)))
    .optional()
    .describe(
      'The paragraphs inside this one, by the name of the paragraph field they are in',
    ),
})

export const resultSchema = z.object({
  page: z
    .object({
      rendered: z
        .string()
        .describe(
          'What the page shows outside its paragraphs, as Markdown: its title and lead, the breadcrumb, what its template adds. The rendered text, not a stored value.',
        ),
    })
    .optional(),
  note: z
    .string()
    .optional()
    .describe(
      'Why nothing has `rendered`: the editor is in its structure view',
    ),
  content: z
    .record(z.string(), z.array(paragraphSchema))
    .describe(
      "Every paragraph of the page, by the name of the page's paragraph field it is in, nested as on the page",
    ),
})

export default defineBlokkliAgentTool({
  name: 'get_all_page_content',
  // A line of the system prompt's list: under 180 characters with its name.
  // It names what a review reads with (get_page_issues' line and
  // get_readability_issues' say why not there).
  summary:
    'Every paragraph with its UUID and what it says: for a summary, an answer or a review, and to find those to change. A review also takes get_page_issues.',
  description:
    'Get the whole page: every paragraph with its uuid, its bundle and the ' +
    'concatenated text of its own editable fields (`text`, the stored ' +
    'value). They come by the paragraph field they are in, in its order, ' +
    'and a paragraph inside another one (an image in a gallery) is in that ' +
    "one's `children`.\n" +
    'A paragraph that shows more than that text also has `rendered`: what ' +
    'it shows on the page, as Markdown, an image as its alt text. That is ' +
    "one that references something (a teaser's page, an image, a link's " +
    'target), one without a text of its own, and one that shows words its ' +
    "text doesn't have (a list of other pages, a date). Without " +
    '`rendered`, a paragraph shows the words of its `text` and no others. ' +
    '`page.rendered` is what the page shows outside its paragraphs: its ' +
    'title and lead, the breadcrumb, a list of other pages.\n' +
    'For what the page says (a summary, a review, a question about its ' +
    'content), and for finding the paragraphs to act on (translate, ' +
    'rewrite, delete) by their uuids.\n' +
    '`rendered` is what the page shows, not a stored value: never write it ' +
    'into a field. To change a text, read its field with ' +
    '`get_content_fields`.\n' +
    "`hidden: true`: visitors don't see the paragraph (it is unpublished, " +
    'or an option hides it). `notRendered: true`: nothing renders it at ' +
    'the moment (its parent shows one paragraph at a time and renders no ' +
    'other), so it has no `rendered`. `translationOutdated: true`, while a ' +
    "translation is edited: the editor marks the paragraph's translation " +
    "as outdated, since its text changed in the page's source language.",
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetAllPageContentRunning', 'Getting all page content', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  async execute(ctx) {
    const { blocks, state, dom, pager, ui, context, $t } = ctx.app
    let count = 0
    // The language that is edited: a translation's can be marked as outdated.
    const language = context.value.language

    // The structure view has a proxy as every paragraph's element: nothing of
    // what the page shows.
    const pageIsRendered = !ui.isProxyMode.value

    // The paragraph fields of each entity: the page's, and each container's.
    const fieldsOf = new Map<string, MutatedField[]>()
    for (const field of state.mutatedFields.value) {
      const fields = fieldsOf.get(field.entityUuid)
      if (fields) {
        fields.push(field)
      } else {
        fieldsOf.set(field.entityUuid, [field])
      }
    }

    /** An entity's paragraphs by field, without the fields that have none. */
    async function paragraphsOf(
      entityUuid: string,
      place: Place,
    ): Promise<Record<string, PageParagraph[]> | undefined> {
      const byField: Record<string, PageParagraph[]> = {}
      for (const field of fieldsOf.get(entityUuid) ?? []) {
        // A field in proxy mode (a gallery as a slider) shows one of its
        // paragraphs. Each other one's element is its page in the field's
        // band, the type's name and a number: what it shows is what the
        // editor, or the field's slot, renders of it out of sight.
        const shown = dom.getRegisteredField(entityUuid, field.name)?.isPager
          ? pager.getShown(
              entityUuid + ':' + field.name,
              field.list.map((item) => item.uuid),
            )
          : undefined

        const paragraphs: PageParagraph[] = []
        for (const item of field.list) {
          const paragraph = await readParagraph(item.uuid, {
            rendered: place.rendered,
            notShown:
              place.notShown || (shown !== undefined && shown !== item.uuid),
            hidden: place.hidden,
          })
          if (paragraph) paragraphs.push(paragraph)
        }
        if (paragraphs.length) byField[field.name] = paragraphs
      }
      return Object.keys(byField).length ? byField : undefined
    }

    // Every paragraph is listed, also one without a text or a reference: a
    // container that was left out had its paragraphs look like the page's.
    async function readParagraph(
      uuid: string,
      place: Place,
    ): Promise<PageParagraph | undefined> {
      const block = blocks.getBlock(uuid)
      if (!block) return undefined
      count++

      const paragraph: PageParagraph = { uuid, bundle: block.bundle }

      const fields = readBlockContentFields(
        ctx.app,
        uuid,
        ctx.itemEntityType,
        block.bundle,
      )
      const text = fields
        .map((field) => field.value.trim())
        .filter(Boolean)
        .join('\n\n')
      if (text) paragraph.text = text

      const referenceFields = ctx.app.types.droppableFieldConfig
        .forEntityTypeAndBundle(ctx.itemEntityType, block.bundle)
        .map((field) => field.name)
      if (referenceFields.length) paragraph.referenceFields = referenceFields

      // Its element in the editor: for a paragraph that its field doesn't
      // show, its page in the field's band.
      const registered = dom.registeredBlocks.value[uuid]
      const hidden =
        place.hidden || !block.isPublished || !!registered?.closest(MUTED)
      if (hidden) paragraph.hidden = true

      if (block.outdatedTranslations.includes(language)) {
        paragraph.translationOutdated = true
      }

      // What renders it: its element, or what is rendered of it out of sight.
      // Nothing is, where a field's slot only renders the paragraph it shows.
      const element = place.rendered
        ? place.notShown
          ? findNotShownElement(ui.providerElement, uuid)
          : registered
        : undefined
      const rendered = !!element

      if (pageIsRendered && !rendered) {
        paragraph.notRendered = true
      } else if (
        pageIsRendered &&
        (referenceFields.length || !text || showsMoreThan(element!, fields))
      ) {
        // What the text of its own doesn't say: the referenced page, image or
        // address, and the words that its type takes from elsewhere (a list's
        // pages, a date from an option, a fragment's content). A paragraph
        // that shows only its text has that text, as stored.
        const shows = await renderedText(element!)
        if (shows) paragraph.rendered = shows
      }

      const children = await paragraphsOf(uuid, {
        rendered,
        notShown: place.notShown,
        hidden,
      })
      if (children) paragraph.children = children

      return paragraph
    }

    const content =
      (await paragraphsOf(ctx.app.context.value.entityUuid, {
        rendered: pageIsRendered,
        notShown: false,
        hidden: false,
      })) ?? {}

    // The page's own part: its element without the paragraphs.
    const pageShows = pageIsRendered
      ? await renderedText(ui.providerElement)
      : ''

    return {
      label:
        count === 1
          ? $t('aiAgentGetAllPageContentDoneOne', 'Got content from 1 block')
          : $t(
              'aiAgentGetAllPageContentDone',
              'Got content from @count blocks',
            ).replace('@count', String(count)),
      result: {
        ...(pageShows ? { page: { rendered: pageShows } } : {}),
        ...(pageIsRendered
          ? {}
          : {
              note: "The editor is in its structure view, which doesn't render the page: nothing here has `rendered`. For what the page shows, ask the user to leave the structure view.",
            }),
        content,
      },
    }
  },
})
