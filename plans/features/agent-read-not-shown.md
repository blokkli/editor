# The agent's read and checks: a paragraph that the editor doesn't show

**State: proposed on 2026-12-28; to decide.** From the follow-ups ("A paragraph
that the editor doesn't show has no `rendered`").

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

## What the code has

- `pager.getShown(fieldKey, uuids)` and `pager.show(uuid)`
  (`editor/providers/pager.ts`), and `RegisteredField.isPager`. The read's walk
  (`paragraphsOf` in `get_all_page_content`) asks both for every field.
- `runPageChecks` (`helpers/pageChecks`) runs every analyzer once. A finding's
  key is its check, its result, its paragraph, its field and its excerpt
  (`keyOf`): the same finding from two runs is one.
- One response's calls run one after the other: the server waits for each result
  (`Session`). A read and a check never show paragraphs at the same time.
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

### The read

- **R1, leave it.** `notRendered: true`, as today.
- **R2, show each in turn.** On its walk, the read shows each other paragraph of
  such a field for a frame, reads it, and shows the first one again. 7 frames
  over the 80 pages, half a second for a slider with 30 images. The 80 reads get
  835 characters longer (313,414 today). The field flickers for those frames if
  it's in view.
- **R3, the alt text from the media** (the entry's own thought). The backend
  would have to provide it (Drupal: a field in the module's schema), it covers
  images only, and it isn't what the page shows: a component can render an image
  with an empty alt on purpose, or not render it.

### The checks, for the agent

- **C1, leave it.**
- **C2, say it:** the report names the paragraphs that the checks didn't see.
  Cheap, and the user then has to show each slide and ask again.
- **C3, check each in turn,** as axe's documentation says: after the run as it
  is, each other paragraph of such a field is shown and the checks run again;
  what is new joins the report. A whole run each: +0.7 s on the Strandbad, +3.8
  s on "Blöcke", +10 s for a slider with 30 images. So with a limit, and beyond
  it the report names what it didn't get to (C2's line).

### The panel

"Analyze Page" has the same limit. Its results point at elements, and a finding
in a slide that isn't shown has none to point at: that needs a design of its
own.

## Recommended

**R2 and C3,** built on one helper (show a field's other paragraphs one by one,
call back, put the field back), since both have the one cause.

- **Not while the user is at it:** no paragraph is shown for the read or the
  checks while a drag is going on or an inline editor is open. Then it is as
  today: `notRendered`, and the report names what wasn't checked.
- **`notRendered` stays** for that case, and its line in the description says so
  in place of "a gallery shows another image".
- **The limit for the checks:** 10 further runs, 3 to 8 seconds at the times
  measured.
- **The panel** gets an entry in the follow-ups.

## Open points

1. **The read:** R2. Recommended.
2. **The checks:** C3 with the limit. Recommended. The other ways: C2 alone, or
   nothing until the panel is decided.
3. **The limit:** 10 further runs.
4. **The panel:** an entry in the follow-ups, not now.
5. **A check with the model:** recommended, since a description changes and the
   review is what this is for. Case 9 on the Strandbad with the gallery's second
   image shown: the review names the image without alt text. Today nothing it
   reads has it. Both tools are called in that case with today's routing (the
   runs `content-read` and `check-3`).

Not known here: whether the production project has such fields, and how many
paragraphs they hold.

## Seen on the way

- `search_text`'s fallback to the rendered page and `find_paragraphs` read
  elements too. Not looked at.
- The thirty images of the measurement are duplicates of the three: adding an
  image without a media to the slider is refused.
