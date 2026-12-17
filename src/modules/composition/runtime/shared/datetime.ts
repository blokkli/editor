// Dates and times in compositions: what a `datetime` prop accepts, and the
// moment it means. The compiler, the renderer's check and <Countdown> share
// it. No imports.

export type DateTimeFields = {
  year: number
  /** 1 to 12. */
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** Minutes east of UTC, when the value has an offset (`Z` is 0). */
  offset?: number
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** HTML's syntax: uppercase `T` and `Z`, the offset only after a time. */
const PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?)?$/

/** Written as a date (and time), whether or not that day exists. */
export function looksLikeDateTime(value: string): boolean {
  return PATTERN.test(value)
}

/**
 * `2027-06-11`, `2027-06-11T10:00`, `2027-06-11T10:00:30`, each time with an
 * optional `Z` or `+02:00`. Null for anything else, and for a moment that
 * doesn't exist (2027-02-29, 25:00, a year before 1000).
 */
export function parseDateTime(value: string): DateTimeFields | null {
  const match = PATTERN.exec(value)
  if (!match) return null
  const [, y, mo, d, h = '0', mi = '0', s = '0', zone] = match
  const fields: DateTimeFields = {
    year: Number(y),
    month: Number(mo),
    day: Number(d),
    hour: Number(h),
    minute: Number(mi),
    second: Number(s),
  }
  if (
    fields.year < 1000 ||
    fields.month < 1 ||
    fields.month > 12 ||
    fields.day < 1 ||
    fields.day > daysInMonth(fields.year, fields.month) ||
    fields.hour > 23 ||
    fields.minute > 59 ||
    fields.second > 59
  ) {
    return null
  }
  if (zone === 'Z') {
    fields.offset = 0
  } else if (zone) {
    const hours = Number(zone.slice(1, 3))
    const minutes = Number(zone.slice(4, 6))
    const offset = hours * 60 + minutes
    if (minutes > 59 || offset > 14 * 60) return null
    fields.offset = zone.startsWith('-') ? -offset : offset
  }
  return fields
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** The fields read as if they were UTC, in milliseconds. */
function wallTime(fields: DateTimeFields): number {
  return Date.UTC(
    fields.year,
    fields.month - 1,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second,
  )
}

const formatters = new Map<string, Intl.DateTimeFormat | null>()

/** For the zone's offsets; null for a zone the runtime doesn't know. */
function offsetFormatter(timeZone: string): Intl.DateTimeFormat | null {
  let formatter = formatters.get(timeZone)
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'longOffset',
      })
    } catch {
      formatter = null
    }
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** An IANA time zone the runtime knows (`Europe/Zurich`). */
export function isTimeZone(timeZone: string): boolean {
  return offsetFormatter(timeZone) !== null
}

/** The zone's offset at a moment, in minutes east of UTC. */
function offsetAt(formatter: Intl.DateTimeFormat, time: number): number {
  const name =
    formatter.formatToParts(time).find((p) => p.type === 'timeZoneName')
      ?.value ?? ''
  // `GMT+02:00`, `GMT-03:30`; `GMT` alone at UTC.
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name)
  if (!match) return 0
  const minutes = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '-' ? -minutes : minutes
}

/**
 * The moment the fields mean, in milliseconds: exact with an offset; else in
 * the time zone, where a time skipped in spring moves forward and one that
 * happens twice in autumn is the first (Temporal's "compatible"); else, or in
 * a zone the runtime doesn't know, in the runtime's own (the visitor's).
 */
export function toInstant(fields: DateTimeFields, timeZone?: string): number {
  const wall = wallTime(fields)
  if (fields.offset !== undefined) return wall - fields.offset * MINUTE
  const formatter = timeZone ? offsetFormatter(timeZone) : null
  if (!formatter) {
    return new Date(
      fields.year,
      fields.month - 1,
      fields.day,
      fields.hour,
      fields.minute,
      fields.second,
    ).getTime()
  }
  // The offsets on either side of any change near the moment, and the
  // moments they give that the zone agrees with.
  const before = offsetAt(formatter, wall - DAY)
  const after = offsetAt(formatter, wall + DAY)
  const candidates = [before, after]
    .map((offset) => wall - offset * MINUTE)
    .filter((time) => wall - offsetAt(formatter, time) * MINUTE === time)
  if (candidates.length) return Math.min(...candidates)
  // In a gap: the offset from before it, so the time moves forward.
  return wall - before * MINUTE
}

/**
 * The moment has passed wherever it's read: with an offset, exactly; without
 * one, even at UTC−12, where a local time comes latest.
 */
export function isPast(fields: DateTimeFields, now: number): boolean {
  const latest =
    fields.offset !== undefined
      ? wallTime(fields) - fields.offset * MINUTE
      : wallTime(fields) + 12 * 60 * MINUTE
  return latest < now
}
