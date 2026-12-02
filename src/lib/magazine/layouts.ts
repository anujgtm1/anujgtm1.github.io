import type {
  LayoutCategory,
  LayoutWeight,
  MagazinePage,
  MagazinePageType,
} from "../../types/magazine.ts"
import { assertNever } from "../assertNever.ts"

export { assertNever }

export type LayoutDefinition = {
  readonly type: MagazinePageType
  readonly label: string
  readonly category: LayoutCategory
  readonly weight: LayoutWeight
  readonly pageSpan: 1 | 2
  readonly maxPerIssue: number
  readonly pairsWellWith: readonly MagazinePageType[]
  readonly description: string
}

export const LAYOUT_REGISTRY: Readonly<
  Record<MagazinePageType, LayoutDefinition>
> = {
  cover: {
    type: "cover",
    label: "Cover",
    category: "structure",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: [],
    description: "Page 1 only. Full-bleed masthead photo with calm top area.",
  },
  contents: {
    type: "contents",
    label: "Contents",
    category: "structure",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["story", "route", "glance"],
    description: "Page 2 or 3 table of contents for issues of 16+ pages.",
  },
  story: {
    type: "story",
    label: "Story",
    category: "article",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["contents", "inset", "full-bleed", "opener"],
    description: "Article 1 (about the trip) with top photo and two-column text.",
  },
  spread: {
    type: "spread",
    label: "Double Spread",
    category: "photo",
    weight: "heavy",
    pageSpan: 2,
    maxPerIssue: 2,
    pairsWellWith: [],
    description: "Single wide photo across two facing pages; starts on an even page.",
  },
  "full-bleed": {
    type: "full-bleed",
    label: "Full Bleed",
    category: "photo",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 3,
    pairsWellWith: ["framed", "pair", "bordered", "story", "duo", "justified"],
    description: "One strong portrait or square photo filling the page.",
  },
  opener: {
    type: "opener",
    label: "Chapter Opener",
    category: "structure",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 4,
    pairsWellWith: ["route", "story", "framed", "pair", "hero-side"],
    description: "Starts a new place or chapter with a big number and title.",
  },
  hero: {
    type: "hero",
    label: "Hero",
    category: "photo",
    weight: "medium",
    pageSpan: 1,
    maxPerIssue: 3,
    pairsWellWith: ["hero-side", "mosaic", "duo", "framed"],
    description: "One big horizontal scene paired with 2-3 smaller detail photos.",
  },
  "hero-side": {
    type: "hero-side",
    label: "Hero Side",
    category: "photo",
    weight: "medium",
    pageSpan: 1,
    maxPerIssue: 3,
    pairsWellWith: ["hero-side", "duo", "hero", "mosaic"],
    description: "Tall photo bleeding off the outer edge with stacked inner details.",
  },
  mosaic: {
    type: "mosaic",
    label: "Mosaic",
    category: "photo",
    weight: "medium",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["framed", "duo", "story", "pair", "bordered"],
    description: "Five photos from one place or theme in an asymmetric grid.",
  },
  "photo-grid": {
    type: "photo-grid",
    label: "Photo Grid",
    category: "photo",
    weight: "medium",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["field-notes", "story", "framed"],
    description: "Contact-sheet pause of square frames for food or details.",
  },
  framed: {
    type: "framed",
    label: "Framed",
    category: "photo",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["full-bleed", "opener", "mosaic", "hero", "strips", "bands"],
    description: "Quiet uncropped single photo floating in generous white space.",
  },
  duo: {
    type: "duo",
    label: "Duo",
    category: "photo",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["hero-side", "full-bleed", "opener", "mosaic"],
    description: "Two staggered photos with optional title, body, and captions.",
  },
  "field-notes": {
    type: "field-notes",
    label: "Field Notes",
    category: "article",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["photo-grid", "full-bleed", "tiles"],
    description: "Caption-heavy spread of 2-4 photos with numbered stories.",
  },
  "best-worst": {
    type: "best-worst",
    label: "Best & Worst",
    category: "article",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["loved"],
    description: "Article 2: each person's best and worst moment near the end.",
  },
  loved: {
    type: "loved",
    label: "Things We Loved",
    category: "article",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["best-worst"],
    description: "Article 3: 4 or 6 favourite foods, places, and small details.",
  },
  glance: {
    type: "glance",
    label: "At a Glance",
    category: "structure",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["inset", "full-bleed", "story"],
    description: "Trip numbers and route line near the front of the issue.",
  },
  route: {
    type: "route",
    label: "Route",
    category: "structure",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["opener", "full-bleed", "contents"],
    description: "Itinerary stops with dates, notes, and optional map image.",
  },
  quote: {
    type: "quote",
    label: "Quote",
    category: "article",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["full-bleed", "bordered", "framed", "story"],
    description: "One memorable sentence on a darkened photo or accent page.",
  },
  colophon: {
    type: "colophon",
    label: "Colophon",
    category: "structure",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["back-cover"],
    description: "Credits and issue metadata just before the back cover.",
  },
  "back-cover": {
    type: "back-cover",
    label: "Back Cover",
    category: "structure",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: [],
    description: "Last page only. Calm closing photo with optional sign-off.",
  },
  blank: {
    type: "blank",
    label: "Blank",
    category: "structure",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: [],
    description: "Empty paper page used only to fix spread parity or print count.",
  },
  strips: {
    type: "strips",
    label: "Strips",
    category: "picture-only",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["framed", "pair", "justified", "story", "bordered"],
    description: "2-4 tall vertical frames side by side, edge to edge.",
  },
  bands: {
    type: "bands",
    label: "Bands",
    category: "picture-only",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["framed", "pair", "scrapbook", "duo"],
    description: "2-3 wide landscapes stacked top to bottom, edge to edge.",
  },
  tiles: {
    type: "tiles",
    label: "Tiles",
    category: "picture-only",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["framed", "story", "bordered", "pair"],
    description: "Dense edge-to-edge tile grid for markets, food, and details.",
  },
  inset: {
    type: "inset",
    label: "Inset",
    category: "picture-only",
    weight: "heavy",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["glance", "story", "framed", "pair", "duo"],
    description: "Full-bleed portrait scene with a white-bordered inset photo.",
  },
  bordered: {
    type: "bordered",
    label: "Bordered",
    category: "picture-only",
    weight: "medium",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["tiles", "strips", "bands", "mosaic", "hero"],
    description: "Gallery-print mat border (light or dark) around one strong photo.",
  },
  pair: {
    type: "pair",
    label: "Pair",
    category: "picture-only",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["full-bleed", "strips", "bands", "inset", "opener"],
    description: "Two uncropped photos side by side at matching height.",
  },
  scrapbook: {
    type: "scrapbook",
    label: "Scrapbook",
    category: "picture-only",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 1,
    pairsWellWith: ["tiles", "bands", "full-bleed", "loved"],
    description: "3-5 loose white-bordered prints with subtle tilt.",
  },
  justified: {
    type: "justified",
    label: "Justified",
    category: "picture-only",
    weight: "light",
    pageSpan: 1,
    maxPerIssue: 2,
    pairsWellWith: ["full-bleed", "strips", "inset", "opener"],
    description: "4-9 mixed-shape uncropped photos aligned into balanced rows.",
  },
} as const

export const MAGAZINE_PAGE_TYPES: readonly MagazinePageType[] = Object.values(
  LAYOUT_REGISTRY,
).map((def) => def.type)

export function isMagazinePageType(value: string): value is MagazinePageType {
  return value in LAYOUT_REGISTRY
}

export function getLayoutDefinition(type: MagazinePageType): LayoutDefinition {
  return LAYOUT_REGISTRY[type]
}

export function getPageWeight(page: MagazinePage): LayoutWeight {
  return LAYOUT_REGISTRY[page.type].weight
}

export function getPageSpan(page: MagazinePage): 1 | 2 {
  return LAYOUT_REGISTRY[page.type].pageSpan
}
