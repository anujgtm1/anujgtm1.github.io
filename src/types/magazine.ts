import type { TravelRegion } from "./domain.ts"

export const MAGAZINE_SCHEMA_VERSION = 1 as const

export type MagazineThemeName =
  | "terracotta"
  | "ocean"
  | "forest"
  | "desert"
  | "blossom"
  | "nordic"
  | "olive"
  | "night"
  | "mono"

export type MagazineThemeColors = {
  readonly accent: string
  readonly ink: string
  readonly paper: string
  readonly muted: string
}

export type MagazineThemeSpec =
  | {
      readonly kind: "named"
      readonly name: MagazineThemeName
      readonly accentOverride?: string
    }
  | {
      readonly kind: "custom"
      readonly colors: MagazineThemeColors
    }

export type MagazinePhoto = {
  readonly src: string
  readonly alt: string
  readonly caption?: string
  readonly x?: number
  readonly y?: number
  readonly camera?: string
  readonly taken?: string
  readonly location?: string
  readonly width?: number
  readonly height?: number
  readonly isPlaceholder?: boolean
  readonly placeholderLabel?: string
  readonly placeholderShape?: PhotoShape
}

export type PhotoShape =
  | "landscape"
  | "portrait"
  | "square"
  | "panorama"
  | "tall"

export type PhotoTag =
  | "fav"
  | "cover"
  | "back"
  | "spread"
  | "us"
  | "food"
  | "detail"
  | "skip"

export type LayoutWeight = "heavy" | "medium" | "light"

export type LayoutCategory = "structure" | "article" | "photo" | "picture-only"

export type CornerPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"

export type CoverLine = {
  readonly big: string
  readonly small?: string
}

export type ContentsEntry = {
  readonly page: number
  readonly title: string
  readonly note?: string
}

export type FieldNoteItem = {
  readonly photo: MagazinePhoto
  readonly title?: string
  readonly text: string
}

export type BestWorstPerson = {
  readonly name: string
  readonly photo?: MagazinePhoto
  readonly best: string
  readonly worst: string
}

export type LovedItem = {
  readonly photo: MagazinePhoto
  readonly name: string
  readonly note?: string
}

export type GlanceFact = {
  readonly value: string
  readonly label: string
}

export type RouteStop = {
  readonly place: string
  readonly when?: string
  readonly note?: string
}

export type ColophonCredit = {
  readonly label: string
  readonly value: string
}

export type MagazinePage =
  | {
      readonly type: "cover"
      readonly photo: MagazinePhoto
      readonly title?: string
      readonly tagline?: string
      readonly lines?: readonly CoverLine[]
      readonly titleSize?: number
      readonly darkText?: boolean
    }
  | {
      readonly type: "contents"
      readonly title?: string
      readonly intro?: string
      readonly photo?: MagazinePhoto
      readonly entries?: "auto" | readonly ContentsEntry[]
    }
  | {
      readonly type: "story"
      readonly title: string
      readonly body: string
      readonly lead?: string
      readonly kicker?: string
      readonly standfirst?: string
      readonly byline?: string
      readonly photo?: MagazinePhoto
      readonly photoSize?: number
      readonly columns?: 1 | 2
      readonly toc?: boolean
    }
  | {
      readonly type: "spread"
      readonly photo: MagazinePhoto
      readonly title?: string
      readonly caption?: string
      readonly captionAt?: "left" | "right"
    }
  | {
      readonly type: "full-bleed"
      readonly photo: MagazinePhoto
      readonly title?: string
      readonly caption?: string
      readonly captionAt?: CornerPosition
    }
  | {
      readonly type: "opener"
      readonly photo: MagazinePhoto
      readonly title: string
      readonly number?: string
      readonly sub?: string
      readonly kicker?: string
      readonly toc?: boolean
    }
  | {
      readonly type: "hero"
      readonly main: MagazinePhoto
      readonly photos: readonly MagazinePhoto[]
      readonly heroAt?: "top" | "bottom"
      readonly size?: number
      readonly title?: string
      readonly body?: string
    }
  | {
      readonly type: "hero-side"
      readonly main: MagazinePhoto
      readonly photos: readonly MagazinePhoto[]
      readonly width?: number
      readonly title?: string
      readonly body?: string
    }
  | {
      readonly type: "mosaic"
      readonly photos: readonly MagazinePhoto[]
      readonly flip?: boolean
    }
  | {
      readonly type: "photo-grid"
      readonly photos: readonly MagazinePhoto[]
      readonly cols?: 2 | 3
      readonly title?: string
      readonly kicker?: string
    }
  | {
      readonly type: "framed"
      readonly photo: MagazinePhoto
      readonly caption?: string
      readonly title?: string
      readonly kicker?: string
      readonly scale?: number
    }
  | {
      readonly type: "duo"
      readonly first: MagazinePhoto
      readonly second: MagazinePhoto
      readonly title?: string
      readonly body?: string
      readonly flip?: boolean
    }
  | {
      readonly type: "field-notes"
      readonly items: readonly FieldNoteItem[]
      readonly title?: string
      readonly kicker?: string
      readonly intro?: string
      readonly toc?: boolean
    }
  | {
      readonly type: "best-worst"
      readonly people: readonly BestWorstPerson[]
      readonly title?: string
      readonly kicker?: string
      readonly photo?: MagazinePhoto
      readonly toc?: boolean
    }
  | {
      readonly type: "loved"
      readonly items: readonly LovedItem[]
      readonly title?: string
      readonly kicker?: string
      readonly intro?: string
      readonly toc?: boolean
    }
  | {
      readonly type: "glance"
      readonly facts: readonly GlanceFact[]
      readonly title?: string
      readonly route?: string
      readonly photo?: MagazinePhoto
      readonly body?: string
      readonly toc?: boolean
    }
  | {
      readonly type: "route"
      readonly stops: readonly RouteStop[]
      readonly title?: string
      readonly kicker?: string
      readonly map?: MagazinePhoto
      readonly body?: string
      readonly style?: "auto" | "across" | "down"
      readonly toc?: boolean
    }
  | {
      readonly type: "quote"
      readonly body: string
      readonly by?: string
      readonly photo?: MagazinePhoto
      readonly fill?: string
    }
  | {
      readonly type: "colophon"
      readonly credits: readonly ColophonCredit[]
      readonly body?: string
      readonly photo?: MagazinePhoto
      readonly title?: string
    }
  | {
      readonly type: "back-cover"
      readonly photo: MagazinePhoto
      readonly body?: string
    }
  | {
      readonly type: "blank"
    }
  | {
      readonly type: "strips"
      readonly photos: readonly MagazinePhoto[]
    }
  | {
      readonly type: "bands"
      readonly photos: readonly MagazinePhoto[]
      readonly sizes?: readonly number[]
    }
  | {
      readonly type: "tiles"
      readonly photos: readonly MagazinePhoto[]
      readonly cols?: 2 | 3
    }
  | {
      readonly type: "inset"
      readonly main: MagazinePhoto
      readonly small: MagazinePhoto
      readonly at?: CornerPosition
      readonly size?: number
    }
  | {
      readonly type: "bordered"
      readonly photo: MagazinePhoto
      readonly dark?: boolean
    }
  | {
      readonly type: "pair"
      readonly first: MagazinePhoto
      readonly second: MagazinePhoto
      readonly stagger?: boolean
    }
  | {
      readonly type: "scrapbook"
      readonly photos: readonly MagazinePhoto[]
    }
  | {
      readonly type: "justified"
      readonly photos: readonly MagazinePhoto[]
      readonly rows?: readonly number[]
    }

export type MagazinePageType = MagazinePage["type"]

export type MagazineIssue = {
  readonly schemaVersion: typeof MAGAZINE_SCHEMA_VERSION
  readonly slug: string
  readonly magazineTitle: string
  readonly issue: string
  readonly tripTitle: string
  readonly date: string
  readonly theme: MagazineThemeSpec
  readonly pages: readonly MagazinePage[]
}

export type StudioPhotoEntry = {
  readonly filename: string
  readonly previewUrl: string
  readonly thumbUrl: string
  readonly width: number
  readonly height: number
  readonly ratio: number
  readonly shape: PhotoShape
  readonly focalPoint: {
    readonly x: number
    readonly y: number
  }
  readonly topCalm: boolean
  readonly bottomCalm: boolean
  readonly averageColor: string
  readonly taken?: string
  readonly camera?: string
  readonly gps?: {
    readonly lat: number
    readonly lng: number
  }
  readonly caption?: string
  readonly tags: readonly PhotoTag[]
  readonly day?: string
  readonly place?: string
}

export type StudioAboutTrip = {
  readonly title?: string
  readonly kicker?: string
  readonly standfirst?: string
  readonly byline?: string
  readonly lead?: string
  readonly body: string
}

export type StudioBestWorstEntry = {
  readonly name: string
  readonly best: string
  readonly worst: string
}

export type StudioLovedEntry = {
  readonly name: string
  readonly note?: string
}

export type StudioQuoteBrief = {
  readonly body: string
  readonly by?: string
}

export type StudioTripBrief = {
  readonly slug: string
  readonly magazineTitle: string
  readonly issue: string
  readonly tripTitle: string
  readonly date: string
  readonly city: string
  readonly country: string
  readonly region: TravelRegion
  readonly stampCode: string
  readonly lat: number
  readonly lng: number
  readonly summary: string
  readonly targetPages: number
  readonly theme: MagazineThemeSpec
  readonly routeStops: readonly RouteStop[]
  readonly numbers: readonly GlanceFact[]
  readonly aboutTrip?: StudioAboutTrip
  readonly bestWorst?: readonly StudioBestWorstEntry[]
  readonly thingsWeLoved?: readonly StudioLovedEntry[]
  readonly quote?: StudioQuoteBrief
  readonly credits?: readonly ColophonCredit[]
}

export type StudioProjectState = {
  readonly schemaVersion: typeof MAGAZINE_SCHEMA_VERSION
  readonly brief: StudioTripBrief
  readonly photos: readonly StudioPhotoEntry[]
  readonly issue: MagazineIssue | null
  readonly updatedAt: string
}
