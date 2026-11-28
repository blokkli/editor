// A slider's value, as the browser keeps an `<input type="range">`'s.

function decimalsOf(value: number): number {
  return (String(value).split('.')[1] ?? '').length
}

/** The scale, with a step of 1 where the given one isn't positive. */
export function scaleOf(min: number, max: number, step: number) {
  return { min, max, step: step > 0 ? step : 1 }
}

/**
 * A value on the scale: on a step from `min` (on a tie the higher one), within
 * `min` and the last step that isn't above `max`, and rounded to the step's
 * decimals (no `0.30000000000000004`).
 */
export function snap(
  value: number,
  min: number,
  max: number,
  step: number,
): number {
  const scale = scaleOf(min, max, step)
  if (!(scale.max > scale.min)) return scale.min
  const decimals = Math.max(decimalsOf(scale.step), decimalsOf(scale.min))
  const last =
    scale.min +
    Math.floor((scale.max - scale.min) / scale.step + 1e-9) * scale.step
  const steps = Math.floor((value - scale.min) / scale.step + 0.5 + 1e-9)
  const snapped = Math.min(
    Math.max(scale.min + steps * scale.step, scale.min),
    last,
  )
  return Number(snapped.toFixed(decimals))
}

/** The start: the given value, or the middle, snapped as the browser does. */
export function startValue(
  min: number,
  max: number,
  step: number,
  value: number | undefined,
): number {
  return snap(value ?? (min + max) / 2, min, max, step)
}

/** Where a value is from `min` to `max`, from 0 to 1. */
export function fraction(value: number, min: number, max: number): number {
  if (!(max > min) || !Number.isFinite(value)) return 0
  const f = (value - min) / (max - min)
  return Math.round(Math.min(Math.max(f, 0), 1) * 10000) / 10000
}
