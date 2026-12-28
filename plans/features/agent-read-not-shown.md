# The agent's read and checks: a paragraph that the editor doesn't show

**State: decided, built and checked with the model on 2026-12-28.** From the
follow-ups ("A paragraph that the editor doesn't show has no `rendered`"). The
first proposal showed each paragraph in turn. Jan: "can't we still render all of
them just hidden? Also there's modals and other things and these would not be
considered now?" Both are answered below, and the first changed the
recommendation. Jan: "I agree with your recommendations". What was built, what
it measured and the check with the model: "Decided and built", at the end.

## The problem

A field in proxy mode (a gallery as a slider, a story's sections) renders one of
its paragraphs while editing. The docs: "While editing, the slot doesn't render:
the editor renders the band and the block the field shows", and "On the site and
in the preview, the field's default slot renders the blocks"
(`docs/define-blokkli/proxy-mode.md`). So a visitor gets every slide, and the
editor's page has one. What reads the editor's page doesn't see the others:

- **The read** (`get_all_page_content`): such a paragraph has
  `notRendered: true` and no `rendered`. Its own stored texts are there
  (`text`).
- **The checks that read the rendered page:** the alt texts, axe and the heading
  structure, in the "Analyze" panel and in `get_page_issues`. They say nothing
  of such a paragraph, and nothing says that they didn't look.

The checks of stored values (readability, the validations, the texts' language)
cover every paragraph.

## Measured

A throwaway sandbox of the German template, 2026-12-28.

- **Who:** 9 of the 901 paragraphs of the 80 pages, on 2 pages, in 3 fields. The
  Strandbad's gallery: 2 images. Two stories of "Blöcke": 2 images, a teaser, 2
  accordions and the text in each. 7 of the 9 are in the field itself, the 2
  texts are inside the accordions.
- **What they show** (each shown in turn, and read again): 5 of the 9 get
  `rendered`, 835 characters together. The four images: the alt text, the
  credit, the caption. The teaser: its image and its text. The accordions and
  their texts show their own text and nothing else.
- **The alt texts' verdict depends on the slide.** The Strandbad's gallery has
  an image without alt text, in the content "on purpose … for the analyzer"
  (`media.yml`). With its slide shown, `get_page_issues` has "Bilder ohne
  Alternativtext: image jetty-view.jpg". With the second or the third slide
  shown, the check is under `nothingFlagged`, and the read has that image as
  `notRendered`: nothing the agent reads says that an alt text is missing.
- On "Blöcke" no slide has a finding that the first one lacks.
- **Showing one takes a frame.** `pager.show(uuid)`, and the paragraph's element
  is there with the next frame: 29 images of a slider with 30 in 475 ms. With
  the field's first paragraph shown again, the read is the same as before, on
  both pages and with the 30.
- **A run of all checks:** 339 ms on the Strandbad, 756 ms on "Blöcke".
- **An inline editor that is open** in the shown paragraph keeps what was typed
  when another paragraph is shown and then this one again, but the page no
  longer shows it: the paragraph's element is a new one.

## What is hidden, and who sees it

Two kinds, and they fare differently:

- **In the page, not shown:** a composition's inactive panel (a tab that isn't
  open), its closed dialog and its closed popover. The mechanics render all of
  it ("every panel is already there", `Tabs/render.vue`) and the composition's
  styles hide it (`display: none`, `runtime/shared/styles.ts`).
  - **The read has it:** it converts the markup, whatever is shown, and a
    composition's texts are stored. On the jubilee page the closed dialog's
    texts are in the composition's `text`, and the link placed in that dialog
    has its `rendered`.
  - **The alt texts and the heading structure have it:** both query the page
    (`context.querySelectorAll`, `root.querySelectorAll`).
  - **axe doesn't:** "Axe does not test hidden regions, such as inactive menus
    or modal windows." Noted as a limit when axe's scope was decided
    (`axe-content-scope.md`), and still one.
- **Not in the page:** the other paragraphs of a field in proxy mode. Nothing
  sees them.

So a paragraph out of sight is worse off than a closed dialog, and showing each
in turn would have checked the slides with axe and left the dialogs unchecked.

## What the code has

- `pager.getShown(fieldKey, uuids)` and `pager.show(uuid)`
  (`editor/providers/pager.ts`), and `RegisteredField.isPager`. The read's walk
  (`paragraphsOf` in `get_all_page_content`) asks both for every field.
- **A block rendered "as on the site" inside the editor exists:** in a field
  whose slot renders the shown block (`proxy-mode="slot"`), every other block
  that the slot renders gets `INJECT_IS_EDITING` false and
  `INJECT_IS_OUTSIDE_STATE` (`PagerList/SlotItem`): "nothing in it is registered
  or edited". Its element has a mark with its UUID (`data-bk-slot-item`).
- `runPageChecks` (`helpers/pageChecks`) runs every analyzer once, and resolves
  a finding's paragraph from the element's closest `[data-bk-uuid]`.
- The editor knows the ids of what a paragraph references
  (`droppableFieldValues`), and the adapter their label and edit URL
  (`getReferencedEntities`). No alt text.

## Sources

- axe's API documentation: "Only checks rendered content to minimize false
  positives (that includes visually-hidden content)", and "Axe does not test
  hidden regions, such as inactive menus or modal windows. To test those for
  accessibility, write tests that activate or render the regions visible and run
  the analysis again."
- Deque's rule `hidden-content` (experimental, minor, a best practice): "Informs
  users about hidden content that cannot be analyzed for accessibility
  violations." "You need to trigger the display of this content to analyze it."
- The WAI's carousel tutorial was read for what it says of slides that aren't
  shown: nothing.

## The ways

### A, the field renders its other paragraphs out of sight (Jan)

Below the band and the shown paragraph, the field renders each other one as on
the site, in an element with `hidden`. They are then in the page like a closed
dialog's content.

A prototype (the field, and two lines each in the read and the checks), measured
in a throwaway sandbox:

- **The Strandbad's gallery:** the two other images have the `rendered` they
  have when shown. The read is 7,846 characters (7,547 today), in 3.6 ms.
- **With the second image shown,** the alt texts' check still has the image
  without alt text, with its paragraph, and the read has "(image without alt
  text)" for it. No paragraph is shown for it, so nothing flickers and nothing
  has to wait for the user.
- **A slider with 30 images:** no `notRendered`, the read takes 14 ms. The 29
  out of sight are 203 elements (7 an image; the page has 534). Showing another
  one still takes a frame.
- **Nothing in it is registered:** no `data-bk-uuid`, no editable field. A
  paragraph's element for the editor stays its page in the band.
- **An image out of sight isn't fetched** when it's lazy, as the sandbox's are:
  the one that nothing else on "Blöcke" uses was never requested.
- **The stories of "Blöcke"** (their slot renders the shown section): the
  accordions and one image are as when shown. The teaser and the other image
  differ: the prototype renders the type's own component (the teaser as a card
  with its link, a date and its title), and the story shows a section in a
  layout of its own. The two texts inside the accordions stay `notRendered`: a
  paragraph inside such a render has no mark to find it by.

What it costs: the other paragraphs are mounted for every editor of such a page,
not only when the agent reads. A component that measures itself has no size out
of sight (a chart: not tried, no gallery or story here holds one), and an image
that isn't lazy, an embed or a video would load.

axe doesn't test them, as it doesn't test a closed dialog: one limit for all
that is hidden.

### B, show each in turn (the first proposal)

The read and the checks show each other paragraph for a frame (`pager.show`).
Measured: a frame each, 29 images in 475 ms, the field as before afterwards. A
run of all checks per paragraph: +0.7 s on the Strandbad, +3.8 s on "Blöcke",
+10 s for 30 images, so with a limit.

Against it: the field flickers; it can't run while the user drags or types (an
inline editor keeps what was typed, but the page stops showing it); the panel
gets nothing from it; and it's a way for sliders only.

### C, the alt text from the media (the entry's own thought)

The backend would have to provide it (Drupal: a field in the module's schema),
it covers images only, and it isn't what the page shows: a component can render
an image with an empty alt on purpose, or not render it.

### D, leave it

`notRendered: true`, and checks whose verdict depends on the slide.

## Recommended

**A.**

- **A field that the editor renders** (a gallery as a slider): the editor
  renders the other paragraphs out of sight, in the context that the slot mode
  has for them, each with the mark.
- **A field whose slot renders the shown one** (a story): the slot decides, as
  the docs have it ("A slider that renders every slide can keep doing so"). The
  read and the checks take another paragraph where the slot renders it, by the
  mark. The sandbox's story renders all its sections while editing and hides the
  others; the docs say why. A slot that renders the shown one only leaves the
  others `notRendered`, as today.
- **A paragraph inside one out of sight** gets the mark too.
- **The read** takes such a paragraph's element by the mark. `notRendered` stays
  for a slot that doesn't render the others.
- **The checks** need no change to see them. A finding's paragraph is resolved
  by the mark, in `get_page_issues` and in the panel: a finding of a paragraph
  out of sight points to its page in the band.
- **axe and what is hidden** (a closed dialog, an inactive tab, a slide out of
  sight) gets an entry in the follow-ups. axe's documentation names the way:
  make it visible and run again. The run already has a moment without the
  editor's interface.

## Open points

1. **The way:** A. Recommended.
2. **A field whose slot renders the shown one:** the slot's own render of the
   others (recommended), or the type's component by the editor. The second needs
   nothing from a site, and says of a story's section what the story doesn't
   show.
3. **axe and what is hidden:** an entry of its own, not part of this.
   Recommended.
4. **A check with the model:** case 9 on the Strandbad with the gallery's second
   image shown: the review names the image without alt text. Today nothing it
   reads has it. Both tools are called in that case with today's routing (the
   runs `content-read` and `check-3`).

Not known here: whether the production project has such fields, how many
paragraphs they hold, and whether their images are lazy.

## Seen on the way

- `search_text`'s fallback to the rendered page and `find_paragraphs` read
  elements too. Not looked at.
- The thirty images of the measurement are duplicates of the three: adding an
  image without a media to the slider is refused.

## Decided and built (2026-12-28)

Way A, with the open points as recommended.

- **The mark** is `data-bk-not-shown="<uuid>"` (`NOT_SHOWN_ATTRIBUTE`,
  `src/runtime/helpers/notShown`): on the elements of a block that the editor
  renders out of sight, and of every block inside it. One attribute for both
  kinds of field, beside `data-bk-uuid` for a block the editor shows. The
  helpers there find a block's element out of sight, the innermost block around
  an element, and the field's block that has a page in the band.
- **A field that the editor renders:** `PagerList/Others` renders the other
  blocks after the shown one, in an element with `hidden` and
  `display: none !important` (a site's style for the children of the field's
  element would show it), outside the edit state. `<BlokkliItem>` puts the mark
  on its type's component wherever a block is out of sight
  (`INJECT_IS_NOT_SHOWN`), so the blocks inside one have it too.
- **A field whose slot renders the shown one:** the editor renders nothing.
  `SlotItem` marks the blocks that aren't shown. The sandbox's story renders
  every section in its split and tabs layouts and hides the others (the images
  layout did already); a section that a layout has no place for is rendered only
  while it's shown, and stays `notRendered`.
- **Found while building: a block out of sight had no nested blocks.** While
  editing, a block's props have its nested fields empty: the blocks are in the
  edit state. A field in a block out of sight now reads them from there
  (`BlokkliField`), as the field of a shown block does. The docs' line "render
  their nested fields from their props" was never true for a block of the edit
  state.
- **The read** takes the element by the mark, and leaves marked elements out of
  the `rendered` of what is around them. `hidden` still comes from the band's
  page. The description's line on `notRendered` changed: "nothing renders it at
  the moment (its parent shows one paragraph at a time and renders no other)".
- **The checks:** `resolveTarget` and the analyzers' `getBlockUuid()` take the
  innermost block by either attribute. In the panel, a highlight of a target out
  of sight is drawn on the block's page in the band, and pressing its row
  selects the block, which shows it.
- **Docs:** `define-blokkli/proxy-mode.md` (the editor renders the others; a
  slot should render and hide them, with the example changed to do so) and
  `adapter/getAnalyzers.md`.

### Measured after the build

A throwaway sandbox of the German template.

- **The Strandbad:** no paragraph is `notRendered`. The read has 7,846
  characters whichever image the gallery shows (7,547 before, with the first one
  shown), in 14 to 22 ms. "Bilder ohne Alternativtext" has the image 33bf3146…
  with its paragraph whether its slide is shown or not: with its field while
  shown, without it out of sight. 10 elements are inside the two images out of
  sight, of 1,188.
- **"Blöcke":** none of the 45 paragraphs is `notRendered`, the accordions'
  texts included. 12,446 characters with either section of the first story
  shown. 24 elements inside 7 blocks out of sight, of 1,369.
- **A chart inside a section out of sight** (put into the E2E story's accordion,
  bound to a data source): it renders, with a drawing of no size, and ECharts
  warns once in the console ("Can't get DOM width or height"). Shown, it is
  drawn as ever: the shown block is a new element.

### Checked

- `bun run verify`: all twelve gates. The whole E2E suite, since the field's and
  the block's components changed: 930 cases pass, and one of the two known flaky
  ones failed once (`features/editable-field/open`, "with Ctrl held, a double
  click opens the block's form"; its file passes alone).
- Specs first, seen failing (seven cases), then passing:
  `features/agent/tools/get_all_page_content` (a slide out of sight, a story's
  section and what is inside it, a section that nothing renders),
  `get_page_issues` (the image without an alt text in a slide that isn't shown),
  `features/pager/pager` (rendered out of sight, nothing registered or tied to a
  field), `features/analyze/not-shown` (the highlight on the page in the band,
  and the row), and a unit spec of the helpers. `features/pager/scene` counted
  the split story's sections: they are there now, and not visible.

### Checked with the model (run `not-shown`)

Case 9 on the Strandbad, with the gallery's second image shown
(`092256-c09.json`; Sonnet 5.6, medium effort).

- **The image was out of sight:** its finding comes without a `field`. In
  `check-3`, with its slide shown, the same finding had `field_media`.
- **The review names it:** "Alt-Text fehlt beim Bild «Blick vom Steg auf die
  Altstadt». Du kannst ihn beim Bild in der Mediathek ergänzen", with the
  paragraph 33bf3146…. The caption it names the image by is from the read's
  `rendered` of that paragraph.
- Two requests, as before: `load_tools`, then both tools in one response. The
  read has 7,846 characters and no `notRendered`; the checks' result 1,163.
  Nothing wrong said of the gallery.

### Limits

- **A slot that renders its blocks without a `<BlokkliItem>`** (the sandbox's
  slider on the site) gives them no element. Inside a block out of sight they
  are part of what the gallery shows: the gallery's `rendered` has both images,
  and the two image paragraphs are `notRendered`.
- **A block inside one out of sight that visitors don't see** is rendered like
  the others, since the list comes from the edit state. Its `hidden` only says
  that it is unpublished: the option that hides one isn't read out of sight.
- **A page that is cut off in the band** has no element, so a highlight on it
  has none either. Its row in the panel still shows the block.
- **A finding's `field`** is missing for a paragraph that the editor renders out
  of sight: the directives tie nothing there to a field. A slot's own markup of
  a section has it.
- Images that aren't lazy, embeds and videos load in a block out of sight.
