import type {
  ParkRegion,
  PassportBookModel,
  PassportChapterId,
  PassportChapterJump,
  PassportParkFilter,
  PassportSpread,
  ProjectedPark,
  StampPlacement,
} from "../types/index.ts"
import { hashSeed } from "./parks.ts"

type GeographicChapterId = Exclude<PassportChapterId, "cover" | "bio">

type ChapterSpec = {
  readonly id: GeographicChapterId
  readonly label: string
}

const CHAPTER_ORDER: readonly ChapterSpec[] = [
  { id: "west", label: "West" },
  { id: "southwest", label: "Southwest" },
  { id: "mountain-west", label: "Mountain West" },
  { id: "midwest", label: "Midwest" },
  { id: "east", label: "East" },
  { id: "alaska-islands", label: "Alaska & Islands" },
] as const

const REGION_TO_CHAPTER: Readonly<Record<ParkRegion, GeographicChapterId>> = {
  West: "west",
  Southwest: "southwest",
  "Mountain West": "mountain-west",
  Midwest: "midwest",
  East: "east",
  Alaska: "alaska-islands",
  "Pacific Islands": "alaska-islands",
  Caribbean: "alaska-islands",
}

const STAMPS_PER_PAGE = 4
const STAMPS_PER_SPREAD = STAMPS_PER_PAGE * 2

export function getPassportChapterId(region: ParkRegion): GeographicChapterId {
  return REGION_TO_CHAPTER[region]
}

export function buildPassportBook(
  parks: readonly ProjectedPark[],
  filter: PassportParkFilter,
): PassportBookModel {
  const filteredParks = filter === "visited" ? parks.filter((p) => p.visited) : [...parks]

  const grouped = new Map<GeographicChapterId, ProjectedPark[]>()
  for (const spec of CHAPTER_ORDER) {
    grouped.set(spec.id, [])
  }
  for (const park of filteredParks) {
    const chapterId = getPassportChapterId(park.region)
    grouped.get(chapterId)?.push(park)
  }
  for (const list of grouped.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name))
  }

  const spreads: PassportSpread[] = [
    { kind: "cover", spreadIndex: 0 },
    { kind: "bio", spreadIndex: 1, pageLeft: 1, pageRight: 2 },
  ]

  const chapters: PassportChapterJump[] = [
    { id: "cover", label: "Cover", spreadIndex: 0, parkCount: 0, visitedCount: 0 },
    { id: "bio", label: "Bearer", spreadIndex: 1, parkCount: 0, visitedCount: 0 },
  ]

  let nextPage = 3

  for (const spec of CHAPTER_ORDER) {
    const chapterParks = grouped.get(spec.id) ?? []
    if (chapterParks.length === 0) continue

    chapters.push({
      id: spec.id,
      label: spec.label,
      spreadIndex: spreads.length,
      parkCount: chapterParks.length,
      visitedCount: chapterParks.filter((p) => p.visited).length,
    })

    for (let i = 0; i < chapterParks.length; i += STAMPS_PER_SPREAD) {
      const leftParks = chapterParks.slice(i, i + STAMPS_PER_PAGE)
      const rightParks = chapterParks.slice(i + STAMPS_PER_PAGE, i + STAMPS_PER_SPREAD)
      spreads.push({
        kind: "stamps",
        spreadIndex: spreads.length,
        pageLeft: nextPage,
        pageRight: nextPage + 1,
        chapterId: spec.id,
        chapterLabel: spec.label,
        leftParks,
        rightParks,
      })
      nextPage += 2
    }
  }

  return {
    filter,
    spreads,
    chapters,
    totalParksInBook: filteredParks.length,
    visitedParksInBook: filteredParks.filter((p) => p.visited).length,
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
