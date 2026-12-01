import type { ProjectedPark } from "./parks.ts"

export type PassportParkFilter = "all" | "visited"

export type PassportSpread =
  | {
      readonly kind: "cover"
      readonly spreadIndex: 0
    }
  | {
      readonly kind: "inside-cover-first"
      readonly spreadIndex: 1
      readonly pageRight: 1
      readonly rightParks: readonly ProjectedPark[]
    }
  | {
      readonly kind: "stamps"
      readonly spreadIndex: number
      readonly pageLeft: number
      readonly pageRight: number
      readonly leftParks: readonly ProjectedPark[]
      readonly rightParks: readonly ProjectedPark[]
    }

export type PassportBookModel = {
  readonly filter: PassportParkFilter
  readonly spreads: readonly PassportSpread[]
  readonly orderedParks: readonly ProjectedPark[]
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
