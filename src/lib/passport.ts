import type {
  PassportBookModel,
  PassportParkFilter,
  PassportSpread,
  ProjectedPark,
  StampPlacement,
} from "../types/index.ts"
import { hashSeed } from "./parks.ts"

export const STAMPS_PER_PAGE = 4
const STAMPS_PER_SPREAD = STAMPS_PER_PAGE * 2

const MONTH_INDEX_MAP: Readonly<Record<string, number>> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
}

function validateUtcDate(year: number, monthIndex: number, day: number): number | null {
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex) || !Number.isInteger(day)) {
    return null
  }
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null
  }
  const ms = Date.UTC(year, monthIndex, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== monthIndex ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

/**
 * Parses a journal visit date string (e.g. "Oct 2024", "2024-10-14", "Jun 15, 2023", "2023")
 * into a UTC timestamp in milliseconds, or null if missing or unparseable.
 */
export function parseVisitDateMs(visitedDate?: string): number | null {
  if (!visitedDate) return null
  const trimmed = visitedDate.trim()
  if (!trimmed) return null

  const yearOnly = /^(\d{4})$/.exec(trimmed)
  if (yearOnly) {
    return validateUtcDate(Number(yearOnly[1]), 0, 1)
  }

  const isoMatch = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(trimmed)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const monthIndex = Number(isoMatch[2]) - 1
    const day = isoMatch[3] ? Number(isoMatch[3]) : 1
    return validateUtcDate(year, monthIndex, day)
  }

  const monthYearMatch = /^([a-zA-Z]+)\.?\s+(\d{4})$/.exec(trimmed)
  if (monthYearMatch) {
    const monthIndex = MONTH_INDEX_MAP[monthYearMatch[1].toLowerCase()]
    if (monthIndex === undefined) return null
    return validateUtcDate(Number(monthYearMatch[2]), monthIndex, 1)
  }

  const monthDayYearMatch = /^([a-zA-Z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(trimmed)
  if (monthDayYearMatch) {
    const monthIndex = MONTH_INDEX_MAP[monthDayYearMatch[1].toLowerCase()]
    if (monthIndex === undefined) return null
    return validateUtcDate(Number(monthDayYearMatch[3]), monthIndex, Number(monthDayYearMatch[2]))
  }

  const dayMonthYearMatch = /^(\d{1,2})\s+([a-zA-Z]+)\.?,?\s+(\d{4})$/.exec(trimmed)
  if (dayMonthYearMatch) {
    const monthIndex = MONTH_INDEX_MAP[dayMonthYearMatch[2].toLowerCase()]
    if (monthIndex === undefined) return null
    return validateUtcDate(Number(dayMonthYearMatch[3]), monthIndex, Number(dayMonthYearMatch[1]))
  }

  return null
}

/**
 * Orders parks for the Stamps Passport:
 * 1. Visited parks with a valid visit date (oldest-to-newest, tie-break alphabetically)
 * 2. Visited parks without a visit date yet (alphabetically)
 * 3. Unvisited parks (alphabetically)
 */
export function sortParksChronologically(
  parks: readonly ProjectedPark[],
): readonly ProjectedPark[] {
  return [...parks].sort((a, b) => {
    if (a.visited !== b.visited) {
      return a.visited ? -1 : 1
    }

    if (a.visited && b.visited) {
      const msA = parseVisitDateMs(a.journal?.visitedDate)
      const msB = parseVisitDateMs(b.journal?.visitedDate)
      if (msA !== null && msB !== null) {
        if (msA !== msB) return msA - msB
        return a.name.localeCompare(b.name)
      }
      if (msA !== null) return -1
      if (msB !== null) return 1
    }

    return a.name.localeCompare(b.name)
  })
}

export function buildPassportBook(
  parks: readonly ProjectedPark[],
  filter: PassportParkFilter,
): PassportBookModel {
  const filteredParks = filter === "visited" ? parks.filter((p) => p.visited) : parks
  const orderedParks = sortParksChronologically(filteredParks)

  const spreads: PassportSpread[] = [
    { kind: "cover", spreadIndex: 0 },
    {
      kind: "inside-cover-first",
      spreadIndex: 1,
      pageRight: 1,
      rightParks: orderedParks.slice(0, STAMPS_PER_PAGE),
    },
  ]

  let nextPage = 2
  for (let i = STAMPS_PER_PAGE; i < orderedParks.length; i += STAMPS_PER_SPREAD) {
    const leftParks = orderedParks.slice(i, i + STAMPS_PER_PAGE)
    const rightParks = orderedParks.slice(i + STAMPS_PER_PAGE, i + STAMPS_PER_SPREAD)
    spreads.push({
      kind: "stamps",
      spreadIndex: spreads.length,
      pageLeft: nextPage,
      pageRight: nextPage + 1,
      leftParks,
      rightParks,
    })
    nextPage += 2
  }

  return {
    filter,
    spreads,
    orderedParks,
    totalParksInBook: orderedParks.length,
    visitedParksInBook: orderedParks.filter((p) => p.visited).length,
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function computeStampPlacement(code: string): StampPlacement {
  const sTilt = hashSeed(`${code}-stamps-tilt`)
  const sX = hashSeed(`${code}-stamps-x`)
  const sY = hashSeed(`${code}-stamps-y`)
  const sCancel = hashSeed(`${code}-stamps-cancel`)
  const sOpacity = hashSeed(`${code}-stamps-opacity`)

  return {
    tiltDeg: round2(-2.2 + sTilt * 4.4),
    offsetXPercent: round2(-2.5 + sX * 5.0),
    offsetYPercent: round2(-2.5 + sY * 5.0),
    cancelTiltDeg: round2(-20 + sCancel * 38),
    inkOpacity: round2(0.55 + sOpacity * 0.23),
  }
}

export function computeStackEdges(
  spreadIndex: number,
  totalSpreads: number,
): { readonly leftLayers: number; readonly rightLayers: number } {
  if (totalSpreads <= 1) {
    return { leftLayers: 0, rightLayers: 0 }
  }
  const clampedIndex = Math.max(0, Math.min(totalSpreads - 1, spreadIndex))
  const maxIndex = totalSpreads - 1

  const leftLayers =
    clampedIndex === 0
      ? 0
      : Math.min(8, Math.max(1, Math.round((clampedIndex / maxIndex) * 8)))
  const rightLayers =
    clampedIndex === maxIndex
      ? 0
      : Math.min(8, Math.max(1, Math.round(((maxIndex - clampedIndex) / maxIndex) * 8)))

  return { leftLayers, rightLayers }
}
