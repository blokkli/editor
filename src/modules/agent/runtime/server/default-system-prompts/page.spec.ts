import { describe, expect, it } from 'vitest'
import type { StablePageContext } from '../../shared/types'
import type { SystemPromptContext } from '../system-prompts/types'
import fragments from './fragments'
import pageContext from './page-context'
import paragraphBundles from './paragraph-bundles'
import search from './search'

const page: StablePageContext = {
  entityType: 'node',
  entityUuid: 'aaaaaaaa-1111-2222-3333-444444444444',
  entityBundle: 'page',
  bundleLabel: 'Detail page',
  itemEntityType: 'paragraph',
  interfaceLanguage: 'en',
  bundles: [
    {
      id: 'accordion',
      label: 'Accordion',
      contentFields: [{ name: 'field_title', label: 'Title', type: 'plain' }],
      paragraphFields: [
        {
          name: 'field_paragraphs',
          label: 'Items',
          allowedBundles: ['step'],
          cardinality: -1,
        },
      ],
    },
    { id: 'chart', label: 'Chart', contentFields: [], paragraphFields: [] },
    {
      id: 'from_library',
      label: 'Aus der Bibliothek',
      contentFields: [],
      paragraphFields: [],
    },
    {
      id: 'step',
      label: 'Step',
      // Without a full stop: the line's facts follow it.
      description: 'One step: a title and a text',
      contentFields: [
        { name: 'field_text', label: 'Text', type: 'markup' },
        { name: 'field_title', label: 'Title', type: 'plain' },
      ],
      paragraphFields: [],
    },
    {
      id: 'columns',
      label: 'Columns',
      contentFields: [],
      paragraphFields: [
        {
          name: 'field_left',
          label: 'Left',
          allowedBundles: ['step'],
          cardinality: -1,
        },
        {
          name: 'field_right',
          label: 'Right',
          allowedBundles: ['step'],
          cardinality: -1,
          readOnly: true,
        },
      ],
    },
  ],
  fragments: [
    {
      name: 'office_pages',
      label: 'Pages of the office',
      description: 'The detail pages this office is responsible for.',
    },
    { name: 'today', label: 'Today' },
  ],
  entityParagraphFields: [
    {
      name: 'field_paragraphs',
      label: 'Content',
      // `teaser` isn't a type of this page's list.
      allowedBundles: ['accordion', 'chart', 'teaser', 'columns'],
      cardinality: -1,
    },
    {
      name: 'field_aside',
      label: 'Sidebar',
      allowedBundles: ['chart'],
      cardinality: 3,
    },
  ],
  entityContentFields: [
    { name: 'title', label: 'Title', type: 'plain' },
    {
      name: 'uid',
      label: 'Author',
      type: 'reference',
      readOnly: true,
      allowed: [{ type: 'user', bundles: [] }],
    },
    {
      name: 'field_office',
      label: 'Office',
      type: 'reference',
      allowed: [{ type: 'node', bundles: ['office'] }],
    },
  ],
  contentSearchTabs: [
    {
      id: 'content',
      title: 'Content',
      types: [{ type: 'node', bundles: ['event', 'news'] }],
    },
  ],
}

const text = (
  section: typeof pageContext,
  of: Partial<StablePageContext> = {},
): string | null =>
  section.getPrompt({
    pageContext: { ...page, ...of },
  } as unknown as SystemPromptContext)

describe("the page's sections of the system prompt", () => {
  // The pages of a type read the lists from the provider's cache: only the
  // section that names the page is the page's own, and it stands last.
  it('are written from the type of page, but for the one that names the page', () => {
    expect(
      [paragraphBundles, fragments, search].map((section) => section.scope),
    ).toEqual(['pageType', 'pageType', 'pageType'])
    expect(pageContext.scope).toBe('page')
  })

  // A paragraph for the page needs the name of one of the page's fields. The
  // section had a placeholder for it, and the model listed the page's
  // paragraphs before every add to learn it (the model test).
  it('say which page it is, which fields take paragraphs, and which fields it has', () => {
    expect(text(pageContext)).toBe(
      [
        'The page in the editor has the UUID "aaaaaaaa-1111-2222-3333-444444444444". Its entity type is "node" and its bundle "page"; the user knows this kind of page as "Detail page".',
        '',
        'Paragraphs go directly into these fields of the page:',
        '',
        '- `field_paragraphs` (Content): takes accordion, chart, columns.',
        '- `field_aside` (Sidebar): takes chart. At most 3 paragraphs.',
        '',
        'You name where a paragraph goes by its parent, and need no call to look one up. Directly in the page, the parent is the page with one of these fields:',
        '{"type": "node", "uuid": "aaaaaaaa-1111-2222-3333-444444444444", "field": "field_paragraphs"}',
        "Inside another paragraph, it's that paragraph with one of its bundle's paragraph fields:",
        '{"type": "paragraph", "uuid": "<the paragraph\'s UUID>", "field": "<field_name>"}',
        '',
        "The page has content fields of its own. Read and change them as a paragraph's, with the page's UUID:",
        '',
        '- title (plain)',
        '- uid (reference, read-only): user []',
        '- field_office (reference): node [office]',
      ].join('\n'),
    )
  })

  it('say nothing of fields for a page without any', () => {
    expect(text(pageContext, { entityContentFields: [] })).not.toContain(
      'content fields',
    )
    const withoutFields = text(pageContext, { entityParagraphFields: [] })
    expect(withoutFields).not.toContain('Paragraphs go')
    expect(withoutFields).not.toContain('parent')
  })

  it('mark a field that the user may not change, and show the parent of one they may', () => {
    const [content, aside] = page.entityParagraphFields
    const marked = text(pageContext, {
      entityParagraphFields: [{ ...content!, readOnly: true }, aside!],
    })
    expect(marked).toContain(
      '- `field_paragraphs` (Content), read-only: takes accordion, chart, columns.',
    )
    expect(marked).toContain('"field": "field_aside"}')
    expect(marked).not.toContain('"field": "field_paragraphs"}')

    // No field of the page to add to: only a paragraph is a parent.
    const none = text(pageContext, {
      entityParagraphFields: [{ ...content!, readOnly: true }],
    })
    expect(none).toContain('- `field_paragraphs` (Content), read-only')
    expect(none).not.toContain('"type": "node"')
    expect(none).toContain('"type": "paragraph"')
  })

  // What changes while the editor is open comes with the messages.
  it('say nothing that changes while the editor is open', () => {
    expect(text(pageContext)).not.toMatch(/edit mode|language|published/)
  })

  // The content language comes with the messages. With the page's source
  // language beside it, the model knows whether a translation is open, also
  // in an edit mode that doesn't say (a user who can't edit).
  it("name the page's source language, for a page with translations", () => {
    expect(text(pageContext, { sourceLanguage: 'de' })!.split('\n')[0]).toBe(
      'The page in the editor has the UUID "aaaaaaaa-1111-2222-3333-444444444444". Its entity type is "node" and its bundle "page"; the user knows this kind of page as "Detail page". Its source language is "de": with another content language, a translation of the page is open.',
    )
  })

  it('say nothing of a source language for a page without translations', () => {
    expect(text(pageContext)).not.toContain('source language')
  })

  it('list a bundle in a line, with its fields', () => {
    expect(text(paragraphBundles)).toBe(
      [
        "The bundles that can be used on this page. get_bundle_info says which of them a field takes, and has a bundle's fields in full.",
        '',
        '- `accordion` (Accordion). Paragraphs in: field_paragraphs. Content: field_title.',
        '- `chart` (Chart).',
        "- `from_library` (From Library): A reusable paragraph from the library. Its content can't be changed on this page; it can be moved, deleted or detached.",
        '- `step` (Step): One step: a title and a text. Content: field_text, field_title.',
        '- `columns` (Columns). Paragraphs in: field_left, field_right (read-only).',
      ].join('\n'),
    )
  })

  it('list the fragments, each in a line', () => {
    const list = text(fragments)!
    expect(list.split('\n').slice(-2)).toEqual([
      '- `office_pages` (Pages of the office): The detail pages this office is responsible for.',
      '- `today` (Today)',
    ])
    expect(text(fragments, { fragments: [] })).toBeNull()
  })

  it('list the tabs to search', () => {
    expect(text(search)).toBe(
      [
        'search_content searches one of these tabs:',
        '',
        '- `content` (Content): node (event, news)',
      ].join('\n'),
    )
    expect(text(search, { contentSearchTabs: undefined })).toBeNull()
  })

  // `get_page_issues` names the checks it ran in its result. A list of them
  // under a tool's name once made the model say that "the automatic checks"
  // found nothing, when the tool had run one of them.
  it('name no check and no tool that runs them', () => {
    for (const section of [pageContext, paragraphBundles, fragments, search]) {
      const rendered = text(section) ?? ''
      expect(rendered).not.toContain('get_readability_issues')
      expect(rendered).not.toContain('get_page_issues')
    }
  })
})
