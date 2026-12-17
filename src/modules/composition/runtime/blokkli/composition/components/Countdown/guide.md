The time left to a moment, ticking: days, hours, minutes and seconds, down to
`smallest`. It's a `<span>` (`data-part="countdown"`, `role="timer"`), so it can
stand inside a `<p>` or a heading. Inside it, one `<span>` per unit
(`data-part="days"`, `"hours"`, `"minutes"`, `"seconds"`), each with its number
(`data-part="number"`) and the unit's name in the page's language, in its plural
(`data-part="unit"`: "1 Tag", "2 Tage"). `--days`, `--hours`, `--minutes` and
`--seconds` on the root hold the numbers.

```vue
<p class="soon">
  <span>{{ texts.soon }}</span>
  <Countdown class="left" to="2027-06-11T10:00" smallest="days" />
  <span>{{ texts.festival }}</span>
</p>
```

- **`to` is the site's local time,** as the brief gives it (`2027-06-11T10:00`,
  or `2027-06-11` for midnight). Without a year in the brief, the next time that
  date comes.
- **`smallest`:** the last unit shown, rounded up: with 11.3 days left and
  `smallest="days"`, it shows 12. The first unit holds the rest (400 days).
- **`labels`:** `long` ("4 Stunden", the default), `short` ("4 Std."), or
  `none`: only the numbers, two digits each, for a clock (`04 : 12 : 09`). Then
  write the words around it yourself; screen readers still hear the units.
- **Leading zeros:** a unit that is 0, with every unit before it 0 too, has
  `data-state="zero"`: `[data-state='zero'] { display: none; }` drops "0 Tage".
  The last unit is never marked.
- **When the time is up,** the root has `data-state="ended"` (before that,
  `running`), and `<template #ended>` shows instead of the units: a text in an
  element of its own (`<span>{{ texts.ended }}</span>`), never a placed
  paragraph, as it isn't shown while editing before the moment. Without it, the
  units stay at 0.
- **In a trigger,** take `smallest="minutes"` or larger: the trigger's name
  changes with every tick.
- **It renders in the browser only:** until then its space is held, empty. The
  digits are of one width (`tabular-nums`), so the text doesn't shift.
