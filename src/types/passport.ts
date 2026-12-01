import type { ProjectedPark } from "./parks.ts"

export type PassportParkFilter = "all" | "visited"

export type PassportChapterId =
  | "cover"
  | "bio"
  | "west"
  | "southwest"
  | "mountain-west"
  | "midwest"
  | "east"
  | "alaska-islands"

export type PassportChapterJump = {
  readonly id: PassportChapterId
  readonly label: string
  readonly spreadIndex: number
  readonly parkCount: number
  readonly visitedCount: number
}

export type PassportSpread =
  | {
      readonly kind: "cover"
      readonly spreadIndex: number
    }
  | {
      readonly kind: "bio"
      readonly spreadIndex: number
      readonly pageLeft: 1
      readonly pageRight: 2
    }
  | {
      readonly kind: "stamps"
      readonly spreadIndex: number
      readonly pageLeft: number
      readonly pageRight: number
      readonly chapterId: PassportChapterId
      readonly chapterLabel: string
      readonly leftParks: readonly ProjectedPark[]
      readonly rightParks: readonly ProjectedPark[]
    }

export type PassportBookModel = {
  readonly filter: PassportParkFilter
  readonly spreads: readonly PassportSpread[]
  readonly chapters: readonly PassportChapterJump[]
  readonly totalParksInBook: number
  readonly visitedParksInBook: number
}

export type StampPlacement = {
  readonly tiltDeg: number
  readonly offsetXPercent: number
  readonly offsetYPercent: number
  readonly cancelTiltDeg: number
  readonly inkOpacity: number
}
