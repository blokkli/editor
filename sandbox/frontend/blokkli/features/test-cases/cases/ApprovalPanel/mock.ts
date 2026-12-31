import type { BlokkliIcon } from '#blokkli-build/icons'

/**
 * A change of the approval panel's mockup: one thing that the user accepts or
 * rejects (a field, or a paragraph of a long text).
 */
export type MockChange = {
  id: string
  /** The field's label. */
  label: string
  /** The part of a long text. */
  part?: string
  before: string
  after: string
  /** The mockup opens with the change rejected. */
  rejected?: boolean
}

/**
 * The changes of one block, or of the page itself. They share a reason for
 * their rejection.
 */
export type MockGroup = {
  id: string
  /** The block's type. */
  label: string
  /** The block's bundle, for its icon. */
  bundle?: string
  /** The icon of what isn't a block. */
  icon?: BlokkliIcon
  /** Where the block is, when its type doesn't say. */
  place?: string
  /** Nothing on the page shows the block's fields while it's edited. */
  notShown?: boolean
  /** The reason that the mockup opens with. */
  reason?: string
  changes: MockChange[]
}

export const MOCK_GROUPS: MockGroup[] = [
  {
    id: 'page',
    label: 'Page',
    icon: 'bk_mdi_docs',
    changes: [
      {
        id: 'title',
        label: 'Title',
        before: 'Lakeside pool',
        after: 'Lakeside pool Blockingen',
      },
      {
        id: 'lead',
        label: 'Lead',
        before:
          'The lakeside pool is open from mid-May until mid-September, weather permitting.',
        after:
          'The lakeside pool is open every day from 15 May to 14 September.',
      },
    ],
  },
  {
    id: 'text',
    label: 'Text',
    bundle: 'text',
    reason: 'Keep the sentence about the dogs as it was.',
    changes: [
      {
        id: 'text-1',
        label: 'Text',
        part: 'Paragraph 1',
        before:
          'Our pool has a 50-metre basin, a diving tower and a separate area for small children, and the lawn offers plenty of space for sunbathing. In the high season, the kiosk sells drinks, ice cream and warm meals.',
        after:
          'The pool has a 50-metre basin, a diving tower and a paddling area for small children. The lawn has plenty of room for sunbathing. From June to August, the kiosk sells drinks, ice cream and warm meals.',
      },
      {
        id: 'text-3',
        label: 'Text',
        part: 'Paragraph 3',
        before:
          'Dogs are not allowed on the premises. Bicycles can be parked in front of the entrance.',
        after:
          'Dogs must stay outside. There are bicycle stands at the entrance.',
        rejected: true,
      },
      {
        id: 'text-4',
        label: 'Text',
        part: 'Paragraph 4',
        before: '',
        after:
          'Season tickets are sold at the entrance and at the town hall. Children under six swim for free.',
      },
    ],
  },
  {
    id: 'teaser',
    label: 'Teaser',
    bundle: 'teaser',
    reason: 'The teaser belongs to another office: leave it alone.',
    changes: [
      {
        id: 'teaser-title',
        label: 'Title',
        before: 'Swimming lessons',
        after: 'Swimming lessons for children',
        rejected: true,
      },
      {
        id: 'teaser-text',
        label: 'Text',
        before: 'Courses for all ages start in June.',
        after:
          'The courses for children from five years start in June. Adults can book single lessons.',
        rejected: true,
      },
    ],
  },
  {
    id: 'image',
    label: 'Image',
    bundle: 'image',
    place: 'Image 2 of 3 in the gallery',
    notShown: true,
    changes: [
      {
        id: 'caption',
        label: 'Caption',
        before: 'The diving tower',
        after: 'The diving tower, built in 1962 and renovated in 2019',
      },
    ],
  },
  {
    id: 'composition',
    label: 'Composition',
    bundle: 'blokkli_composition',
    place: 'In a closed dialog',
    notShown: true,
    changes: [
      {
        id: 'note',
        label: 'Note',
        before: 'Closed in bad weather.',
        after:
          'The pool stays closed when it rains or when it is colder than 15 °C. The kiosk is open in any weather.',
      },
    ],
  },
]
