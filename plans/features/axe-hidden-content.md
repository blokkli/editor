# axe and what is hidden

**State: proposed on 2026-12-28; left for later, undecided.** Jan, 2026-12-28:
compositions exist only on this branch and were never released, so it isn't
urgent. From the follow-ups ("axe doesn't test what is hidden"), left behind
when the blocks out of sight were built (2026-12-28: a field in proxy mode
renders its other blocks hidden, for the agent's read and the checks). Jan,
then: "Also there's modals and other things and these would not be considered
now?", and earlier: "compositions are the thing where axe is most useful".

## The problem

axe tests what is rendered and visible. Two kinds of content are in the editor's
page and hidden:

- **A composition's parts:** the panel of a tab that isn't active, a closed
  dialog, a closed popover. Its mechanics render every part and hide the
  inactive ones by CSS (`runtime/shared/styles.ts`).
- **A paragraph out of sight:** a slide or a section of a field in proxy mode
  that the field doesn't show (since `a58a0a807` they are rendered, hidden).

The read, the alt texts and the heading order take all of it: they read the
markup. axe says nothing of it, and nothing says that it didn't look. That holds
for the "Analyze" panel, for `get_page_issues`, and for what a composition's
write tools return (`issues`): the agent is told of a contrast mistake in the
first tab, and not of the same one in the second.

## Measured

A throwaway sandbox of the German template, 2026-12-28.

- **What is hidden:** on the jubilee page two panels, a dialog and a popover
  (about 60 of the page's 387 elements, 1,000 characters). Two more panels are
  marked inactive and shown by the composition's own CSS. On the Strandbad two
  images out of sight (12 elements), on "Blöcke" five blocks (28 elements).
- **Everything shown at once** (the composition's parts, the pager's holder and
  the story's sections forced visible by CSS), and the checks run again: the
  Strandbad and "Blöcke" have the same findings. The jubilee page has one more:
  the contrast of a text is "to review, partially covered by other elements".
  That text is beside the dialog, not in it: the dialog forced into the flow
  covers it. A finding made by the forcing.
- **The jubilee's dialog opened as the editor opens it** (its link selected):
  the same findings as closed.
- **A composition made for this:** the same faint text (#cccccc on white, 1.6
  to 1) in its first tab, in its second tab and in its dialog.
  - `create_composition` returns one finding: the first tab's text.
  - With the second tab pressed, `get_page_issues` has the second tab's text,
    and no longer the first's.
  - With the dialog opened by its trigger, its text still isn't reported.
- **How axe tests an open part:** axe's contrast rule run on the part alone, on
  the page without the editor's interface (the same composition, with a popover
  too).
  - The second tab's panel, its tab pressed: the violation (1.6 to 1), 37 ms.
  - The dialog and the popover as the editor opens them (`position: fixed`
    inside the composition, `mechanics/overlay.ts`): below the window
    "inapplicable"; scrolled into the window "to review, the background could
    not be determined, covered by another element".
  - The dialog as a modal in the top layer, as on the page: "to review" too.
  - The open dialog and the open popover in the flow (`position: static`): the
    violation (1.6 to 1), in the window or below it, 32 to 34 ms.
- **axe told to take hidden elements** (`excludeHidden: false` on every rule),
  the jubilee page as it is: inside the hidden parts a violation, `link-name`
  for the link "Als Helferin oder Helfer melden" in the closed dialog ("Element
  does not have text that is visible to screen readers"), and the heading order
  of its heading "to review". The link has its text. With the parts visible and
  axe's defaults, neither is there.
- **A run costs little:** axe on the jubilee page's element alone 59 to 73 ms;
  `get_page_issues` as a whole 150 to 420 ms there, 125 to 340 ms on the
  Strandbad, 560 to 770 ms on "Blöcke".
- **No stored conversation has a case.** Four conversations of the model test
  wrote compositions (cases 12 and 24, eight writes): none with a tab, a dialog
  or a popover, and none came back with a contrast finding. How often a hidden
  part of the agent's has a finding isn't known.

## Sources

axe-core's documentation (`doc/API.md`, `doc/rule-development.md`,
`lib/core/base/rule.js`, read 2026-12-28):

- "Only checks rendered content to minimize false positives (that includes
  visually-hidden content)"
- "Axe does not test hidden regions, such as inactive menus or modal windows. To
  test those for accessibility, write tests that activate or render the regions
  visible and run the analysis again."
- "Repeat for any inactive or non-rendered content after making it visible"
- A rule's `excludeHidden`: "boolean(optional, default `true`). This indicates
  whether elements that are hidden from all users are to be passed into the rule
  for evaluation." No option of `axe.run` does the same for a run. The filter is
  `isVisibleToScreenReaders(element)`.
- The rule `hidden-content` ("Inform users about hidden content.") is
  experimental, "disabled by default", of minor impact.

## What the code has

- The axe analyzer runs once, on the page without the editor's interface
  (`requireRawPage`, `ui.isAnalyzing`), and maps what it gets.
- A mechanic shows the part that holds a selected block (`onReveal`,
  `mechanics/reveal.ts`): a tab becomes active, a dialog or a popover opens as
  the editor opens them. There is no call for "show this part", and none that
  puts a part back as it was.
- A part's open state has styles of its own, written with the composition: the
  jubilee's dialog is a grid only with `[data-state='open']`. A part forced
  visible by CSS, without its state, isn't the part a visitor sees.
- A field in proxy mode shows another block with `pager.show(uuid)`; the block's
  element is there with the next frame.
- A finding's paragraph is resolved after the analyzer has returned
  (`resolveTarget`), from the element it points at.

## The ways

### A, show each hidden part in turn, and run axe on it alone

axe's own way. After the run of the page: for each hidden part, show it, run axe
with that part as the only one to test (`include`), put it back. The findings
join the page's.

- **A run on the part alone** keeps what showing it does to its neighbours out
  of the result (the covered text above).
- **What it takes:** a way for whatever hides content to name its hidden parts
  and to show one for a run and put it back. The mechanics have the first half
  for a selected block. A dialog and a popover are open in the flow for the run:
  axe doesn't tell the contrast in a fixed one (measured).
- **The cost:** a frame and a run on a small part each, 32 to 37 ms a run. The
  jubilee page has four.
- **What the user sees:** the tabs change for a moment while the editor's
  interface is gone.

### B, tell axe to take hidden elements

`excludeHidden: false`, no showing. It reports a link with a text as one without
a name, and can't tell a contrast without a rendering. False findings in place
of none.

### C, say what wasn't tested

The result names the hidden parts that axe left out ("not tested: 2 tabs, a
dialog"). Honest and cheap. The agent can't act on it, other than by telling the
user.

### D, leave it

## Recommended

**A, for a composition's parts first.**

- That is where axe applies every rule (`bk-analyze-full`), where the agent
  writes the markup and the colours, and where its write tools hand the findings
  back to it. A tab or a dialog is what a mechanic is for.
- **Not for the paragraphs out of sight, for now.** In a paragraph axe only
  checks what the content decides (names, tables), their alt texts and headings
  are read by the other checks since `a58a0a807`, and the measurement found
  nothing on either page. Showing a slide in turn would also flip the page for
  the user. An entry stays: a table or a link without a name in a section out of
  sight isn't reported.
- **B is out,** by the measurement.
- **C only for what A can't show:** a part that fails to show is named, in place
  of being left out silently.

## Open points

1. **The way:** A for the composition's parts. Recommended.
2. **The paragraphs out of sight:** left for later, with an entry. Recommended.
3. **Who knows the hidden parts:** the mechanics name theirs, through a contract
   of the analyzers that a project's own component can use too (recommended), or
   the analyzer looks for elements without a box in content markup and asks the
   composition to show what holds each. The second needs no list, and can't put
   a tab back.
4. **A check with the model:** a brief for a section with tabs and a dialog (the
   composition's model test has four briefs): what the write returns, and
   whether the agent fixes a finding in a part it can't see.

## Not known

- How often the agent's compositions have a finding in a hidden part: no stored
  run has one with a tab or a dialog.
