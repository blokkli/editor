A native slider (`data-part="input"`, after the content), and its value as
`--value` on the root, from 0 at `min` to 1 at `max`, for everything inside.
`label` names the slider for screen readers. By default it goes from 0 to 100
and starts in the middle; `value` is the start.

- **Before and after:** two images stacked, the top one clipped by the value,
  and the slider over both, invisible, with a handle of yours: a line exactly at
  the value, and a knob centred on it:

  ```vue
  <Range class="compare" label="Seefeld 1900 and today">
    <div class="then"><ParagraphImage key="1900" /></div>
    <div class="now"><ParagraphImage key="today" /></div>
    <span class="line" aria-hidden="true"></span>
    <span class="knob" aria-hidden="true"></span>
  </Range>
  ```

  ```css
  .compare {
    position: relative;
    display: grid;
  }
  .then,
  .now {
    grid-area: 1 / 1;
  }
  .now {
    clip-path: inset(0 0 0 calc(var(--value) * 100%));
  }
  .line {
    position: absolute;
    inset-block: 0;
    left: calc(var(--value) * 100%);
    translate: -50% 0;
    width: 2px;
    background: currentColor;
    pointer-events: none;
  }
  .knob {
    position: absolute;
    top: 50%;
    left: clamp(1.25rem, calc(var(--value) * 100%), calc(100% - 1.25rem));
    translate: -50% -50%;
    width: 2.5rem;
    aspect-ratio: 1;
    border-radius: 50%;
    background: currentColor;
    pointer-events: none;
  }
  .compare [data-part='input'] {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
  }
  ```

- **Centre what follows the value on it:** `translate: -50%` along its axis, or
  its edge sits at the value. At 0 and 1 half of it sticks out, and the
  composition (or your `overflow: hidden`) cuts off what sticks out: keep
  anything wider than a line inside with `clamp()`, half its size from either
  end, as the knob above. So the knob is an element of its own beside the line,
  not inside it: inside, its place follows the line's to the edge.
- **A scale of its own:** `min="1850" max="2025" step="25"`, and screen readers
  announce the year. Put `max` on a step. `--value` still goes from 0 to 1.
- **Keep the slider reachable:** `opacity: 0` hides it, never `display: none` or
  `visibility: hidden`: it's what the keyboard and screen readers use. While
  editing it doesn't move: it shows its start.
