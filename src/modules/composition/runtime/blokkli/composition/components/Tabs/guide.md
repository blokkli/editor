Tabs: one panel at a time. Inside the root, the tab list (`data-part="list"`)
with a trigger per tab (`data-part="trigger"`), then the panels
(`data-part="panel"`, a `<div>` each; a `<Tab>`'s class goes on its panel).
`data-state="active"` or `"inactive"` on triggers and panels; `--index` (the
active tab, from 0) and `--count` on the root. `default` is the `value` shown
first.

- **Inactive panels are hidden for you,** by a rule that any selector of yours
  outweighs. So don't set `display` on a panel's class (it would show the
  inactive ones too): put a `<div>` inside the panel for a grid or flex layout,
  or select `.day[data-state='active']`.
- **Tabs on narrow widths, everything side by side on wide ones:** one `<Tabs>`,
  and a container query that shows every panel and hides the list. Never write a
  panel's content twice. The one exception is a tab's head above its column: if
  the columns need heads, write it again at the top of its panel, as a heading
  that refers to the tab's text, shown only above the switch. (Only a head that
  says something else, the date in full, is a text of its own.) A trigger is a
  tab, not a heading, so don't keep the list visible as the columns' heads.

  ```vue
  <Tabs default="mon" class="days">
    <Tab value="mon" :label="texts.mon" class="day">
      <h3 class="day-head">{{ texts.mon }}</h3>
      <p>{{ texts.mon_hours }}</p>
    </Tab>
    <Tab value="tue" :label="texts.tue" class="day">
      <h3 class="day-head">{{ texts.tue }}</h3>
      <p>{{ texts.tue_hours }}</p>
    </Tab>
  </Tabs>
  ```

  ```css
  .day-head {
    display: none;
  }
  @container (min-width: 48rem) {
    .days {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
    }
    .days [data-part='list'] {
      display: none;
    }
    .days [data-part='panel'] {
      display: block;
    }
    .day-head {
      display: block;
    }
  }
  ```

  For this, the panels must be direct children of the root: they are, after the
  list.
