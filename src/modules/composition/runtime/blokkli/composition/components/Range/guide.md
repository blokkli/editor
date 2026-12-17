A native slider (`data-part="input"`, after the content), and its value as
`--value` on the root, from 0 at `min` to 1 at `max`, for everything inside.
`label` names the slider for screen readers. By default it goes from 0 to 100
and starts in the middle; `value` is the start. A before and after is
`<Compare>`, not this.

- **A scale of its own:** `min="1850" max="2025" step="25"`, and screen readers
  announce the year. Put `max` on a step. `--value` still goes from 0 to 1, so
  the content can follow it: a marker at `left: calc(var(--value) * 100%)`, a
  picture of each era faded in by its distance to the value.
- **Content per value:** give each element `--v`, its place from 0 to 1 as
  `--value` (1950 on 1850 to 2025: (1950 − 1850) / 175 = 0.5714), and fade it by
  its distance to the value. While editing, a placed paragraph in it that is
  selected moves the slider to its `--v`: without one, it stays out of sight.

  ```vue
  <Range
    class="eras"
    :label="texts.year"
    min="1850"
    max="2025"
    step="25"
    value="1850"
  >
    <div class="pics">
      <div class="pic" style="--v: 0"><ParagraphImage key="year-1850" /></div>
      <div class="pic" style="--v: 0.5714"><ParagraphImage key="year-1950" /></div>
    </div>
  </Range>
  ```

  ```css
  .pics {
    display: grid;
  }
  .pic {
    grid-area: 1 / 1;
    opacity: calc(
      1 - min(1, max(var(--value) - var(--v), var(--v) - var(--value)) * 4)
    );
  }
  ```

- **Centre what follows the value on it:** `translate: -50%` along its axis, or
  its edge sits at the value. At 0 and 1 half of it sticks out, and the
  composition (or your `overflow: hidden`) cuts off what sticks out: keep
  anything wider than a line inside with `clamp()`, half its size from either
  end.
- **The slider is yours to style,** and it's what the keyboard and screen
  readers use: never `display: none` or `visibility: hidden` on it. While
  editing it doesn't move: it shows its start, or the `--v` of a selected placed
  paragraph.
