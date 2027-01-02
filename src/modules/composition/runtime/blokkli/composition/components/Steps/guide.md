Scrollytelling: passages that scroll past while something beside them changes.
Any markup between its tags, with `<Step>`s anywhere inside: in a column, in an
`<li>`, between other content. The step whose top has crossed a line across the
viewport is active: `offset` places the line (0 its top, 1 its bottom).
`data-state="active"` or `"inactive"` on each step (`data-part="step"`);
`--index` (the active step, from 0) and `--count` on the root, for everything
inside it.

- **A visual per step:** give each element `--i`, and one rule shows the one
  whose `--i` is the active index. The difference as `max(a - b, b - a)`, which
  every browser has:

  ```vue
  <Steps class="chronik">
    <div class="pics">
      <div class="pic" style="--i: 0"><ParagraphImage key="year-1850" /></div>
      <div class="pic" style="--i: 1"><ParagraphImage key="year-1912" /></div>
    </div>
    <ol class="moments">
      <li><Step class="moment"><h3>1850</h3><p>…</p></Step></li>
      <li><Step class="moment"><h3>1912</h3><p>…</p></Step></li>
    </ol>
  </Steps>
  ```

  ```css
  .chronik {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .pics {
    position: sticky;
    top: 10vh;
    align-self: start;
    display: grid;
  }
  .pic {
    grid-area: 1 / 1;
    opacity: calc(
      1 - min(1, max(var(--index) - var(--i), var(--i) - var(--index)))
    );
    transition: opacity 0.4s;
  }
  .moment[data-state='inactive'] {
    opacity: 0.4;
  }
  ```

- **One element that changes:** `:has()` from the root
  (`.chronik:has(.moment-3[data-state='active']) .map`), or `--index` in a
  calculation (a strip of screens moved by `calc(var(--index) * -100%)`). A
  progress bar: `width: calc((var(--index) + 1) / var(--count) * 100%)`.
- **Sticky is yours:** `position: sticky` with a `top`, and `align-self: start`
  in a grid or flex layout, or it stretches and never sticks. On narrow widths,
  put the visual on top (sticky, smaller) or behind the text.
- **No progress within a step:** for an effect that follows the scroll
  continuously, a `view()` timeline in CSS.
- **A step needs a box:** no `display: contents` on a `<Step>`. In a list, the
  `<Step>` goes inside the `<li>`. A `<Tabs>` or `<Slides>` inside has an
  `--index` of its own.
- **While editing,** the page doesn't scroll, so nothing sticks: it stays on its
  first step, or the step of a paragraph selected elsewhere, and the stacked
  visuals hide each other. Put each visual beside its step with `@editing`. In
  the example, the wrappers dissolve into one grid, which pairs the visuals and
  the steps by their order:

  ```css
  @editing {
    .pics,
    .moments {
      display: contents;
    }
    .chronik {
      grid-auto-flow: dense;
    }
    .pic {
      grid-area: auto / 1;
      opacity: 1;
    }
    .moments > li {
      grid-column: 2;
    }
    .moment[data-state='inactive'] {
      opacity: 1;
    }
  }
  ```

  The preview shows it scrolling.
