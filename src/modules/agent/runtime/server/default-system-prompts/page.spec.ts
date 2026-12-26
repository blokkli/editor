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
  analyzers: [
    {
      id: 'readability',
      label: 'Readability',
      description: 'Flags hard-to-read text blocks.',
    },
    { id: 'blokkli:image-alt-text', label: 'Image Alt Texts' },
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
  it('say which page it is, how to add to it, and which fields it has', () => {
    expect(text(pageContext)).toBe(
      [
        'The page in the editor has the UUID "aaaaaaaa-1111-2222-3333-444444444444". Its entity type is "node" and its bundle "page"; the user knows this kind of page as "Detail page".',
        '',
        'To add a paragraph directly to the page, its parent is:',
        '{"type": "node", "uuid": "aaaaaaaa-1111-2222-3333-444444444444", "field": "<field_name>"}',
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
  })

  // What changes while the editor is open comes with the messages.
  it('say nothing that changes while the editor is open', () => {
    expect(text(pageContext)).not.toMatch(/edit mode|language|published/)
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

  // The page's context has the editor's analyzers. `get_readability_issues`
  // runs one of them, and no tool runs the others: a list of them under that
  // tool's name made the model say that "the automatic checks" found nothing,
  // of a page with an image that the editor's own check flags.
  it('name no check that no tool runs', () => {
    for (const section of [pageContext, paragraphBundles, fragments, search]) {
      const rendered = text(section) ?? ''
      expect(rendered).not.toContain('image-alt-text')
      expect(rendered).not.toContain('get_readability_issues')
    }
  })
})
