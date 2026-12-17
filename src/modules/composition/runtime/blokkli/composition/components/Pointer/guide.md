The pointer's place inside the root: `--x` and `--y` from 0 to 1 (0 at the left
and the top), 0.5 at first. They stay where the pointer left, so gate an effect
with `:hover`, inside `@media (hover: hover)`:

```css
@media (hover: hover) {
  .card:hover {
    transform: perspective(40rem) rotateX(calc((0.5 - var(--y)) * 10deg))
      rotateY(calc((var(--x) - 0.5) * 10deg));
  }
  .card:hover .glow {
    opacity: 1;
    background: radial-gradient(
      circle at calc(var(--x) * 100%) calc(var(--y) * 100%),
      color-mix(in srgb, currentColor 25%, transparent),
      transparent 40%
    );
  }
}
.card {
  transition: transform 0.3s;
}
```

Custom properties don't animate: put the transition on the property they feed.
Only a mouse or a pen moves them: on touch screens and under reduced motion
nothing follows, so the section must be complete without the effect.
