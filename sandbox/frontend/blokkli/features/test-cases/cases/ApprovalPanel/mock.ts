/**
 * A change of the approval panel's mockup: one thing that the user accepts or
 * rejects (a field, or a paragraph of a long text).
 */
export type MockChange = {
  id: string
  /** The field's label. */
  label: string
  /** What the field belongs to: the block's type, the paragraph of a text. */
  context: string
  before: string
  after: string
  /** Nothing on the page shows the field while it's edited. */
  notShown?: boolean
  /** The mockup opens with the change rejected, for this reason. */
  rejectedFor?: string
}

export const MOCK_CHANGES: MockChange[] = [
  {
    id: 'title',
    label: 'Title',
    context: 'Page',
    before: 'Lakeside pool',
    after: 'Lakeside pool Blockingen',
  },
  {
    id: 'lead',
    label: 'Lead',
    context: 'Page',
    before:
      'The lakeside pool is open from mid-May until mid-September, weather permitting.',
    after: 'The lakeside pool is open every day from 15 May to 14 September.',
  },
  {
    id: 'text-1',
    label: 'Text',
    context: 'Paragraph 1',
    before:
      'Our pool has a 50-metre basin, a diving tower and a separate area for small children, and the lawn offers plenty of space for sunbathing. In the high season, the kiosk sells drinks, ice cream and warm meals.',
    after:
      'The pool has a 50-metre basin, a diving tower and a paddling area for small children. The lawn has plenty of room for sunbathing. From June to August, the kiosk sells drinks, ice cream and warm meals.',
  },
  {
    id: 'text-3',
    label: 'Text',
    context: 'Paragraph 3',
    before:
      'Dogs are not allowed on the premises. Bicycles can be parked in front of the entrance.',
    after: 'Dogs must stay outside. There are bicycle stands at the entrance.',
    rejectedFor: 'Keep the sentence about the dogs as it was.',
  },
  {
    id: 'text-4',
    label: 'Text',
    context: 'Paragraph 4',
    before: '',
    after:
      'Season tickets are sold at the entrance and at the town hall. Children under six swim for free.',
  },
  {
    id: 'caption-2',
    label: 'Caption',
    context: 'Image 2 of 3',
    before: 'The diving tower',
    after: 'The diving tower, built in 1962 and renovated in 2019',
    notShown: true,
  },
  {
    id: 'dialog-note',
    label: 'Note',
    context: 'Composition',
    before: 'Closed in bad weather.',
    after:
      'The pool stays closed when it rains or when it is colder than 15 °C. The kiosk is open in any weather.',
    notShown: true,
  },
]
