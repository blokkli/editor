# getAnalyzers

Get content analyzers for the editor.

## Signature

```typescript
getAnalyzers?: () =>
  | Analyzer
  | Analyzer[]
  | Promise<Analyzer>
  | Promise<Analyzer[]>
```

## Returns

An analyzer, array of analyzers, or a promise that resolves to analyzer(s).

## Description

Analyzers are tools that check content for accessibility, SEO, or other quality
issues. This method returns analyzer definitions that the editor will use to
validate content.

Analyzers can be either:

- **Manual**: Run when the user explicitly triggers them
- **Continuous**: Run automatically as content changes

## Example

Define an analyzer with `defineAnalyzer` and return it next to the built-in
ones:

```typescript
import { defineAnalyzer, headingStructureAnalyzer } from '#blokkli/analyzer'

const emptyGridAnalyzer = defineAnalyzer(() => ({
  id: 'project:empty-grid',
  label: (_langcode, $t) => $t('projectEmptyGridLabel', 'Empty grids'),
  continuous: true,
  run(context) {
    const empty = context
      .getAllUuids('grid')
      .filter((uuid) => context.getChildBlocks(uuid).length === 0)

    return {
      id: 'project:empty-grid',
      title: context.$t('projectEmptyGrid', 'Empty grid blocks'),
      category: 'content',
      description: 'Grid blocks should contain at least one block.',
      status: empty.length ? 'violation' : 'pass',
      impact: 'moderate',
      nodes: empty.map((uuid) => ({
        targets: { uuid },
        // Makes the finding ignorable.
        identifier: uuid,
      })),
    }
  },
}))

getAnalyzers: () => [headingStructureAnalyzer(), emptyGridAnalyzer()]
```

## The analyzer context

`run()` and `init()` receive an `AnalyzerContext` with everything an analyzer
needs about the current state:

- `providerRootElement` — the root element of the rendered page
- `langcode` / `interfaceLangcode` — the content and editor UI language
- `entity` — the edited host entity (`type`, `uuid`, `bundle`)
- `mutatedFields` — the current block tree
- `violations` — backend-reported validation errors
- `analyzerIds` — the ids of the page's analyzers. With them an analyzer can
  leave to another what both would report
- `getTextElements()` — the lowest block elements that contain text
- `getTextFieldValues()` — the stored (unrendered) values of all text fields.
  The host entity's own fields are listed under `entity.uuid`. Use this when an
  analyzer must know what the editor actually stores, e.g. because backend text
  filters rewrite links or markup while rendering. Pass `{ processed: true }` to
  get the same fields with their rendered values instead.
- `readRawValue(host, fieldName)` — the stored value of a single text field
- `getFieldListItem(uuid)` — the block for a UUID. Its `options` are the saved
  ones, without the edit state's changes: use `getBlockOptions()` for those.
- `getAllUuids(bundle?)` — all block UUIDs, optionally of one bundle
- `getChildBlocks(uuid, fieldName?)` — the blocks directly inside a block or the
  host entity, without grandchildren
- `getBlockOptions(uuid)` — the resolved option values of a block, the same
  values its component receives from `defineBlokkli()`
- `getBlockElement(uuid)` — the rendered root element of a block. For a block
  that a field in [proxy mode](/define-blokkli/proxy-mode) doesn't show, that's
  its page in the field's band.
- `getBlockUuid(element)` — the UUID of the innermost block rendering an
  element, or undefined if it belongs to the host entity
- `isSkipped(element)` — whether the element is inside a `bk-skip-analyze`
  element
- `querySelectorAll(selector)` — like the DOM method on the root element, but
  without skipped elements
- `$t` — the translation function, in the editor's language. Pass the English
  text as the default, and the other languages through the module's
  [`translations`](/editor/translations) option.
- `signal` — an `AbortSignal` that fires when the run is cancelled

A field in [proxy mode](/define-blokkli/proxy-mode) shows one of its blocks
while editing and renders the other ones out of sight. They are part of the page
an analyzer reads: `querySelectorAll()` returns their elements, and
`getBlockUuid()` names their blocks. An element in one has no place on the page,
so the panel shows a target in it on the block's page in the field's band.

A library an analyzer needs (e.g. for language detection) belongs in a dynamic
`import()` in `run()` or `init()`, so that it only loads when the analyzer runs.
In development, list it in `vite.optimizeDeps.include`: Vite otherwise reloads
the editor when it discovers the import.

## Built-in analyzers

blökkli ships a few analyzers you can return from `getAnalyzers`. They are
exported from `#blokkli/analyzer`:

- `headingStructureAnalyzer` — checks the heading hierarchy (exactly one H1, no
  skipped levels), and reports what the content decides (see below)
- `altTextAnalyzer` — checks that images have alt text
- `readabilityAnalyzer` — scores text readability, of the blocks' texts and of
  the page's own (its title, its lead)
- `axeAnalyzer` — runs axe-core accessibility rules, and reports what can be
  changed in the editor (see below)

### What the heading structure reports

The check reads every heading (`h1` to `h6`) in the page's root element, the
ones of your template too: all of them count for the order.

- **A heading that skips a level** (an H4 right below an H2) is reported where
  the content decides it: in a paragraph, a field of the page or markup that is
  content (the same places as for axe, below). A heading of your template keeps
  its level whatever the content is, so it isn't reported: the H3s of a list
  below a page's H1, a sidebar's heading. `axeAnalyzer({ scope: 'page' })` has
  those, for the site's developers.
- **A page needs no H2.** Headings are for the sections of a page that has
  sections; a short page is correct with its H1 alone.
- The row "Correct heading structure" only appears when no heading skips a
  level, the template's included.

### What axe reports

axe checks the whole document with every rule. Most of what it flags is the
site's: its template, its design, its components. Nobody can change that in the
editor, and it's the same on every page. So `axeAnalyzer()` reports a finding by
where its element is:

| Where                                                                             | Reported                      |
| --------------------------------------------------------------------------------- | ----------------------------- |
| Markup that is content: inside an element with the class `bk-analyze-full`        | every rule                    |
| A paragraph, or a field of the page (`v-blokkli-editable`, `v-blokkli-droppable`) | the rules the content decides |
| The rest of the document                                                          | nothing                       |

- **Markup that is content** is written for the page, not by the site's
  developers, so its colours and its ARIA can be fixed where it's written. The
  [composition module](/modules/composition/) marks every composition. Add the
  class to markup of your own that is content, such as an HTML embed.
- **The rules the content decides** are axe's categories of what an editor
  enters: alt texts (`cat.text-alternatives`), the names of links, buttons and
  headings (`cat.name-role-value`), tables, lists and the order of headings
  (`cat.tables`, `cat.structure`, `cat.semantics`), the language of a passage
  (`cat.language`) and captions (`cat.time-and-media`). And the rules of
  `cat.aria` for a missing name, such as a tab without a label.
- **A table without header cells** is reported too (`td-has-header`). axe marks
  that rule as experimental and leaves it out by itself; the analyzer asks for
  it, since an editor sets a table's header row. axe applies it to a table of
  three columns and three rows or more. To leave it out:
  `runOptions: { rules: { 'td-has-header': { enabled: false } } }`.
- **What another analyzer of the page covers** is left out, so that an element
  isn't reported twice: the order of headings (`heading-order`) on a page with
  `headingStructureAnalyzer`, and an image without an `alt` attribute
  (`image-alt`) on a page with `altTextAnalyzer`. Their findings say more (which
  levels a heading skips), and the user can ignore them. The heading structure
  reads `h1` to `h6`: if your components make headings with `role="heading"`,
  keep axe's rule with
  `runOptions: { rules: { 'heading-order': { enabled: true } } }`.
- `frame-tested` is never reported: axe can't look into another site's frame.
- **The whole audit,** every rule on the whole document, is
  `axeAnalyzer({ scope: 'page' })`: for the site's developers.

### Result and node fields

Descriptions of results and nodes are rendered as HTML. Escape anything you take
from the page, such as a heading's text or an attribute's value: an editor can
write markup into it. A result can carry a `link` to documentation, and a node
can carry a `link` that helps resolving the finding directly, e.g. the edit form
of a referenced media entity.

### Analyzers and the agent

The [agent](/modules/agent/) runs every analyzer with its `get_page_issues`
tool, the ones that aren't `continuous` too, and reports the results with the
status `violation` or `incomplete`. For each node it tells the model the
paragraph and the field it found the target in, and the target's first words (an
image's file name). So that the agent can say where a finding is:

- give a node an element as its target: one inside the block, or the element of
  a field of the page itself (its title, its lead). A node without a target is
  reported in the block of its `uuid`, or of the page as a whole without one;
- write descriptions that say what is wrong without the highlight on the page;
- say in a node's description what holds for that node. A result's description
  ("2 images have no alt text") is only passed on with all of the result's
  nodes: a report about some paragraphs leaves it out.

A finding the user ignored isn't reported.

The agent's tools that write a [composition](/modules/composition/) return the
same for the composition they wrote, with the write's result: after a change,
only the findings the change brought.

### Excluding content

- Add the class `bk-skip-analyze` to any element to exclude it and its children
  from the analysis: the heading structure, the alt texts, readability and axe.
  It's for what a visitor doesn't get, such as the element of an
  [empty field](/define-blokkli/editable#a-field-that-is-empty) that is only
  there while editing. `axeAnalyzer({ exclude: ['.my-embed'] })` leaves out more
  for axe alone.
- Add the class `bk-skip-heading-structure` to the provider root element to
  disable the heading structure analyzer for the whole page.
