# What a chart shows in the content read

**State: decided, built and checked with the model on 2026-12-27.** Jan: way A;
the charts module's own label is left for later and noted (the follow-ups); the
one conversation with the model, yes. "Decided and built" and "Checked with the
model", at the end. From the follow-ups ("The rendered text means to leave SVGs
out and doesn't").

## The problem

`get_all_page_content` has what a paragraph shows as `rendered`
(`agent-page-text-paragraphs.md`). For a chart that is its title, its footnotes,
and between them the texts of its drawing, run together:

```
Wohnbevölkerung nach Nationalität

Einwohnerinnen und Einwohner03'0006'0009'00012'00015'00018'0002016201720182019202020212022202320242025SchweizAusland

1.  ¹ Ständige Wohnbevölkerung am Jahresende.
```

For a bar chart those are the axis, the years and the legend: no value. For a
pie they are its shares and names ("58.0%34.0%8.0%DeutschFranzösischAndere").

Two things cause it:

1. **The conversion means to leave SVGs out and doesn't**
   (`app/helpers/rendered/markdown.ts`). `REMOVED_TAGS` has `SVG`, compared with
   `node.nodeName`. In the browser an svg's `nodeName` is `svg` (measured). So
   every text of a drawing stays.
2. **Nothing reads the chart's own label.** The chart is
   `<div class="echarts-host" role="img" aria-label="…">` around the svg. The
   label has the title and every value. The conversion reads no attribute.

## Measured

All 80 pages of the German content, in a throwaway sandbox (2026-12-27):

- **338 SVGs.** 332 are hidden (the site's icons, `aria-hidden`): the read
  leaves them out already. The other 6 are the six charts, and all six have
  text: 667 characters.
- **6 elements with `role="img"`:** the six charts, each a `div` with an
  `aria-label`, 1,237 characters together. None with `aria-labelledby`. No svg
  has a `<title>` or a label of its own.
- **`get_chart_data` has none of the values** for these six: each chart is bound
  to a data source, so the tool returns `categories: []`, `series: []` and the
  source's name. The rendered page is the only place the model can read them
  (the sandbox's own `get_town_data` aside).

The four different charts, now and with the label:

| Chart                                   | `rendered` now | With the label |
| --------------------------------------- | -------------- | -------------- |
| Wohnbevölkerung nach Nationalität (bar) | 198            | 393            |
| Abfall pro Kopf (bar)                   | 162            | 329            |
| Aufwand nach Aufgabenbereich (pie)      | 208            | 278            |
| Hauptsprache der Bevölkerung (pie)      | 117            | 169            |

```
Wohnbevölkerung nach Nationalität

(image: Wohnbevölkerung nach Nationalität. Schweiz: 2016 11'520, 2017 11'560, … 2025 11'860. Ausland: 2016 2'710, 2017 2'790, … 2025 3'380.)

1.  ¹ Ständige Wohnbevölkerung am Jahresende.
```

The label is the site's: the sandbox writes it in its chart transform
(`chartTransform.ts`: the title, then each series with its values). It can
differ from the drawing: the pie of the budget draws shares ("32.5%"), its label
has the amounts ("Bildung 22'100").

## What the sources say

**WAI-ARIA 1.2**, the role `img` (https://www.w3.org/TR/wai-aria-1.2/#img):

> A container for a collection of elements that form an image.

> In order for elements with a role of img to be perceivable, authors MUST
> provide a label using the aria-label or aria-labelledby attribute.

Its characteristics: "Children Presentational: True". And what that means
(§5.2.9, `#childrenArePresentational`):

> The DOM descendants are presentational. User agents SHOULD NOT expose
> descendants of this element through the platform accessibility API. If user
> agents do not hide the descendant nodes, some information may be read twice.

So a screen reader gets the label, and nothing of what is inside.

**ECharts**, the handbook's page on accessibility
(https://echarts.apache.org/handbook/en/best-practices/aria/):

> After importing the AriaComponent and setting aria.show to true, ECharts will
> automatically generate a description of the chart according to the title,
> chart, data, etc.

> Enabling aria with add an aria-label attribute on the Chart HTML.

Its code (6.1.0, `lib/visual/aria.js`), when the label is enabled:
`dom.setAttribute('role', 'img')`, then `aria-label` with the site's description
if it has one, else the generated one. So every ECharts chart with that option
on is an element with `role="img"` and a label. blökkli's charts module doesn't
turn it on itself: the sandbox does, in its transform.

**The DOM Standard** (https://dom.spec.whatwg.org/, "Interface Element"), on an
element's "HTML-uppercased qualified name", which `nodeName` returns:

> If this is in the HTML namespace and its node document is an HTML document,
> then return qualifiedName in ASCII uppercase.

An svg is in the SVG namespace: its name stays `svg`.

## The ways

- **A. An element with `role="img"` is an image: its label, and nothing of what
  is inside it.** As an `<img>` is its alt text: `(image: <label>)`, or
  `(image without alt text)`. And the filter is repaired, so that a drawing's
  texts never reach the read. It's what a screen reader gets, and it isn't about
  charts: any element a site marks as an image is read that way.
- **B. Only repair the filter.** A chart is its title and its footnotes. The
  values are nowhere for the model.
- **C. Keep a drawing's texts, each apart.** Readable, but an axis and a legend
  are no values, and nothing says which number belongs to which name.
- **D. Leave it.**

**Recommended: A.** The label is what the site wrote to say what the chart
shows, with its values, and the rule is the standard's.

## Limits

- **A chart without a label is its title and its footnotes.** That is a site
  that doesn't turn ECharts' option on. Its charts say nothing to a screen
  reader either.
- **`aria-labelledby` isn't followed:** the element it names can be outside the
  part that is converted. None on the 80 pages.

## Open points

1. **A, B, C or D.** Recommended: A.
2. **Whether the charts module turns the label on by itself,** so that a site
   has it without writing a transform. Recommended: not with this, a follow-up
   of its own: ECharts' own description is English unless the chart has a
   locale, and the sandbox's comment says it "garbles stacks".
3. **The check with the model:** one conversation on "Blockingen in Zahlen"
   ("Fasse diese Seite in drei Punkten zusammen."), to see that the numbers in
   the reply are the charts'. Recommended: that one, no new case.

## What it takes

- `markdown.ts`: a rule for `[role="img"]` beside the one for `img`, and the
  filter by the name in upper case. Its unit spec: both, seen failing first.
- The content read's E2E spec: a chart with a label has it as `rendered`.

## Decided and built

Jan, 2026-12-27: "1. A 2. let's skip and note it 3. yes".

- **An image is its name** (`app/helpers/rendered/markdown.ts`): an `<img>`, or
  an element with `role="img"`. The name is its `aria-label`, else its `alt`.
  Nothing of what is inside it. Also when it has no text inside at all (an icon
  that the site marks as an image): turndown asks no rule about such an element,
  so its `blankReplacement` does the same.
- **A drawing is left out:** the filter compares the name in upper case. An svg
  that is marked as an image itself (`role="img"`) is its label.
- **The charts' docs** (`docs/modules/charts/agent.md`) say that the agent reads
  a chart by its label, and that a site turns it on in its transform.

A chart of the sandbox is now its caption, `(image: <the label>)` and its
footnotes: the E2E spec of the content read has the bar chart of the page "Data
sources", seen failing with the axis run together.

## Checked with the model

Jan, 2026-12-27, run `chart-labels` (`125709-conversation.json`): "Fasse diese
Seite in drei Punkten zusammen." on "Blockingen in Zahlen".

- Two requests, one read: 4,859 characters, 17 paragraphs, three charts. Each
  chart is its caption, `(image: <the label>)` and its footnote.
- **The shares of the languages in the reply are the chart's:** "58 % sprechen
  hauptsächlich Deutsch, 34 % Französisch und 8 % eine andere Sprache". The
  page's text says "knapp sechs von zehn" and "ein Drittel"; the 8 % are in the
  chart only.
- The other figures are in the texts and the table (15 240 inhabitants, 6950
  households, 68 million francs), and each is as the read has it.
- The reply doesn't use the values of the bar chart (the population by year): a
  summary in three points had no need of them. So the check shows that a chart's
  label is read and used, not that a row of years is.
