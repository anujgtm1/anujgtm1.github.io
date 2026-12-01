import {
  MAGAZINE_SCHEMA_VERSION,
  type BestWorstPerson,
  type ColophonCredit,
  type FieldNoteItem,
  type GlanceFact,
  type LovedItem,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type PhotoShape,
  type RouteStop,
  type StudioPhotoEntry,
  type StudioTripBrief,
} from "../../types/magazine.ts"
import {
  assertNever,
  getPageSpan,
  getPageWeight,
  LAYOUT_REGISTRY,
} from "./layouts.ts"
import { computePageSlots } from "./pagination.ts"
import { isPlaceholderPhoto } from "./schema.ts"

export type AutoIssueOptions = {
  readonly fillPlaceholders?: boolean
}

const PLACEHOLDER_DIMENSIONS: Readonly<
  Record<PhotoShape, { readonly width: number; readonly height: number }>
> = {
  portrait: { width: 1200, height: 1600 },
  tall: { width: 900, height: 1800 },
  landscape: { width: 1600, height: 1200 },
  panorama: { width: 2400, height: 1000 },
  square: { width: 1200, height: 1200 },
}

export function createPlaceholderPhoto(
  label: string,
  shape: PhotoShape = "landscape",
): MagazinePhoto {
  const cleanLabel = label.trim() || "Photo slot"
  const dims = PLACEHOLDER_DIMENSIONS[shape]
  return {
    src: "",
    alt: cleanLabel,
    x: 50,
    y: 50,
    width: dims.width,
    height: dims.height,
    isPlaceholder: true,
    placeholderLabel: cleanLabel,
    placeholderShape: shape,
  }
}

function getTotalPrintPages(pages: readonly MagazinePage[]): number {
  const slots = computePageSlots(pages)
  const last = slots[slots.length - 1]
  return last ? last.endPage : 0
}

function toMagazinePhoto(entry: StudioPhotoEntry): MagazinePhoto {
  return {
    src: entry.previewUrl || entry.filename,
    alt: entry.caption ?? entry.place ?? entry.filename,
    ...(entry.caption ? { caption: entry.caption } : {}),
    x: Math.round(entry.focalPoint.x),
    y: Math.round(entry.focalPoint.y),
    ...(entry.camera ? { camera: entry.camera } : {}),
    ...(entry.taken ? { taken: entry.taken } : {}),
    ...(entry.place ? { location: entry.place } : {}),
    width: entry.width,
    height: entry.height,
  }
}

function hasTag(
  photo: StudioPhotoEntry,
  tag: StudioPhotoEntry["tags"][number],
): boolean {
  return photo.tags.includes(tag)
}

function isPortraitShape(shape: PhotoShape): boolean {
  return shape === "portrait" || shape === "tall"
}

function isWideShape(shape: PhotoShape): boolean {
  return shape === "landscape" || shape === "panorama"
}

function parseDayNumber(day: string | undefined): number {
  if (!day) return Number.POSITIVE_INFINITY
  const match = /\d+/.exec(day)
  return match ? Number.parseInt(match[0], 10) : Number.POSITIVE_INFINITY
}

function sortPhotosChronologically(
  photos: readonly StudioPhotoEntry[],
): readonly StudioPhotoEntry[] {
  return [...photos].sort((a, b) => {
    const timeA = a.taken ? Date.parse(a.taken) : Number.NaN
    const timeB = b.taken ? Date.parse(b.taken) : Number.NaN
    const validA = Number.isFinite(timeA)
    const validB = Number.isFinite(timeB)
    if (validA && validB && timeA !== timeB) {
      return timeA - timeB
    }
    if (validA !== validB) {
      return validA ? -1 : 1
    }
    const dayA = parseDayNumber(a.day)
    const dayB = parseDayNumber(b.day)
    if (dayA !== dayB) {
      return dayA - dayB
    }
    return a.filename.localeCompare(b.filename)
  })
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

class PhotoPool {
  private readonly ordered: readonly StudioPhotoEntry[]
  private readonly used = new Set<string>()

  constructor(photos: readonly StudioPhotoEntry[]) {
    this.ordered = sortPhotosChronologically(photos)
  }

  get remainingCount(): number {
    return this.ordered.length - this.used.size
  }

  remaining(): readonly StudioPhotoEntry[] {
    return this.ordered.filter((p) => !this.used.has(p.filename))
  }

  takeBest(
    ...predicates: readonly ((photo: StudioPhotoEntry) => boolean)[]
  ): StudioPhotoEntry | undefined {
    for (const pred of predicates) {
      const match = this.ordered.find(
        (p) => !this.used.has(p.filename) && pred(p),
      )
      if (match) {
        this.used.add(match.filename)
        return match
      }
    }
    return undefined
  }

  takeBestReversed(
    ...predicates: readonly ((photo: StudioPhotoEntry) => boolean)[]
  ): StudioPhotoEntry | undefined {
    const rev = [...this.ordered].reverse()
    for (const pred of predicates) {
      const match = rev.find((p) => !this.used.has(p.filename) && pred(p))
      if (match) {
        this.used.add(match.filename)
        return match
      }
    }
    return undefined
  }

  takeMany(
    count: number,
    prefer?: (photo: StudioPhotoEntry) => boolean,
  ): readonly StudioPhotoEntry[] {
    const picked: StudioPhotoEntry[] = []
    if (prefer) {
      for (const p of this.ordered) {
        if (picked.length >= count) break
        if (!this.used.has(p.filename) && prefer(p)) {
          this.used.add(p.filename)
          picked.push(p)
        }
      }
    }
    for (const p of this.ordered) {
      if (picked.length >= count) break
      if (!this.used.has(p.filename)) {
        this.used.add(p.filename)
        picked.push(p)
      }
    }
    return picked
  }
}

function buildPlaceholderPage(
  type: MagazinePageType,
  chapterNumber: number,
  isNextRecto: boolean,
): MagazinePage {
  switch (type) {
    case "spread":
      return {
        type: "spread",
        photo: createPlaceholderPhoto(
          "Double Spread · Wide landscape",
          "panorama",
        ),
        title: "[Draft: Double spread title]",
        caption: "[Draft: Wide scene caption]",
      }
    case "opener":
      return {
        type: "opener",
        photo: createPlaceholderPhoto(
          `Chapter ${String(chapterNumber).padStart(2, "0")} · Portrait`,
          "portrait",
        ),
        title: `[Draft: Chapter ${chapterNumber}]`,
        number: String(chapterNumber).padStart(2, "0"),
        sub: "[Draft: Place or day subtitle]",
      }
    case "full-bleed":
      return {
        type: "full-bleed",
        photo: createPlaceholderPhoto("Full Bleed · Portrait", "portrait"),
        caption: "[Draft: Full-bleed caption]",
      }
    case "hero":
      return {
        type: "hero",
        main: createPlaceholderPhoto("Hero Main · Landscape", "landscape"),
        photos: [
          createPlaceholderPhoto("Hero Detail 1 · Square", "square"),
          createPlaceholderPhoto("Hero Detail 2 · Square", "square"),
        ],
        title: "[Draft: Scene title]",
        body: "[Draft: 1–2 sentences about this place.]",
      }
    case "hero-side":
      return {
        type: "hero-side",
        main: createPlaceholderPhoto("Hero Side Main · Portrait", "portrait"),
        photos: [
          createPlaceholderPhoto("Hero Side Detail 1 · Square", "square"),
          createPlaceholderPhoto("Hero Side Detail 2 · Square", "square"),
        ],
        title: "[Draft: Vertical scene]",
        body: "[Draft: Short note about this place.]",
      }
    case "mosaic":
      return {
        type: "mosaic",
        photos: [
          createPlaceholderPhoto("Mosaic 1 · Landscape", "landscape"),
          createPlaceholderPhoto("Mosaic 2 · Square", "square"),
          createPlaceholderPhoto("Mosaic 3 · Square", "square"),
          createPlaceholderPhoto("Mosaic 4 · Portrait", "portrait"),
          createPlaceholderPhoto("Mosaic 5 · Landscape", "landscape"),
        ],
        flip: isNextRecto,
      }
    case "photo-grid":
      return {
        type: "photo-grid",
        cols: 2,
        title: "[Draft: Contact sheet]",
        photos: [1, 2, 3, 4].map((n) =>
          createPlaceholderPhoto(`Grid ${n} · Square`, "square"),
        ),
      }
    case "framed":
      return {
        type: "framed",
        photo: createPlaceholderPhoto(
          "Framed · Portrait or landscape",
          "landscape",
        ),
        caption: "[Draft: Quiet single-frame caption]",
      }
    case "duo":
      return {
        type: "duo",
        first: createPlaceholderPhoto("Duo Left · Portrait", "portrait"),
        second: createPlaceholderPhoto("Duo Right · Landscape", "landscape"),
        title: "[Draft: Two moments]",
        body: "[Draft: Short note connecting these two frames.]",
        flip: isNextRecto,
      }
    case "field-notes":
      return {
        type: "field-notes",
        title: "Field notes",
        kicker: "Details",
        intro: "[Draft: Short stories behind a few frames.]",
        items: [1, 2, 3].map((n) => ({
          photo: createPlaceholderPhoto(
            `Field Note ${n} · Landscape`,
            "landscape",
          ),
          title: `[Draft: Note ${n}]`,
          text: "[Draft: 1–2 sentences about this moment.]",
        })),
      }
    case "pair":
      return {
        type: "pair",
        first: createPlaceholderPhoto("Pair Left · Landscape", "landscape"),
        second: createPlaceholderPhoto("Pair Right · Landscape", "landscape"),
        stagger: isNextRecto,
      }
    case "bordered":
      return {
        type: "bordered",
        photo: createPlaceholderPhoto("Bordered · Portrait", "portrait"),
      }
    case "bands":
      return {
        type: "bands",
        photos: [
          createPlaceholderPhoto("Band 1 · Landscape", "landscape"),
          createPlaceholderPhoto("Band 2 · Landscape", "landscape"),
        ],
        sizes: [3, 2],
      }
    case "strips":
      return {
        type: "strips",
        photos: [1, 2, 3].map((n) =>
          createPlaceholderPhoto(`Strip ${n} · Portrait`, "portrait"),
        ),
      }
    case "inset":
      return {
        type: "inset",
        main: createPlaceholderPhoto("Inset Main · Portrait", "portrait"),
        small: createPlaceholderPhoto("Inset Detail · Square", "square"),
        at: "bottom-right",
      }
    case "tiles":
      return {
        type: "tiles",
        cols: 2,
        photos: [1, 2, 3, 4].map((n) =>
          createPlaceholderPhoto(`Tile ${n} · Square`, "square"),
        ),
      }
    case "justified":
      return {
        type: "justified",
        photos: [
          createPlaceholderPhoto("Justified 1 · Landscape", "landscape"),
          createPlaceholderPhoto("Justified 2 · Portrait", "portrait"),
          createPlaceholderPhoto("Justified 3 · Square", "square"),
          createPlaceholderPhoto("Justified 4 · Landscape", "landscape"),
        ],
      }
    case "scrapbook":
      return {
        type: "scrapbook",
        photos: [1, 2, 3, 4].map((n) =>
          createPlaceholderPhoto(`Scrapbook ${n} · Landscape`, "landscape"),
        ),
      }
    case "blank":
      return { type: "blank" }
    case "cover":
      return {
        type: "cover",
        photo: createPlaceholderPhoto("Cover · Portrait", "portrait"),
      }
    case "contents":
      return {
        type: "contents",
        entries: "auto",
        photo: createPlaceholderPhoto("Contents · Landscape", "landscape"),
      }
    case "story":
      return {
        type: "story",
        title: "About the trip",
        body: "[Draft: Write 2–4 sentences about the trip.]",
        photo: createPlaceholderPhoto("Story · Landscape", "landscape"),
      }
    case "best-worst":
      return {
        type: "best-worst",
        people: [
          {
            name: "Traveler 1",
            photo: createPlaceholderPhoto("Traveler 1 · Portrait", "square"),
            best: "[Draft: Add Traveler 1's best moment…]",
            worst: "[Draft: Add Traveler 1's worst moment…]",
          },
          {
            name: "Traveler 2",
            photo: createPlaceholderPhoto("Traveler 2 · Portrait", "square"),
            best: "[Draft: Add Traveler 2's best moment…]",
            worst: "[Draft: Add Traveler 2's worst moment…]",
          },
        ],
      }
    case "loved":
      return {
        type: "loved",
        items: [1, 2, 3, 4].map((n) => ({
          photo: createPlaceholderPhoto(`Highlight ${n} · Square`, "square"),
          name: `[Draft: Favorite ${n}]`,
          note: "[Draft: Favorite meal, cafe, or detail]",
        })),
      }
    case "glance":
      return {
        type: "glance",
        facts: [
          { value: "0", label: "[Draft: days]" },
          { value: "0", label: "[Draft: stops]" },
          { value: "0", label: "[Draft: km]" },
        ],
      }
    case "route":
      return {
        type: "route",
        stops: [
          { place: "[Draft: Stop 1]", when: "Day 1" },
          { place: "[Draft: Stop 2]", when: "Day 2" },
        ],
        map: createPlaceholderPhoto("Route Map · Landscape", "landscape"),
      }
    case "quote":
      return {
        type: "quote",
        body: "[Draft: Memorable quote from the trip]",
      }
    case "colophon":
      return {
        type: "colophon",
        credits: [
          { label: "Photos", value: "[Draft: Photographer name]" },
          { label: "Words & Design", value: "[Draft: Author / Studio]" },
        ],
      }
    case "back-cover":
      return {
        type: "back-cover",
        photo: createPlaceholderPhoto(
          "Back Cover · Closing portrait",
          "portrait",
        ),
      }
    default:
      return assertNever(type, "Unhandled MagazinePageType in buildPlaceholderPage")
  }
}

const LIGHT_OR_MEDIUM_PALETTE: readonly MagazinePageType[] = [
  "framed",
  "hero",
  "duo",
  "hero-side",
  "mosaic",
  "field-notes",
  "pair",
  "photo-grid",
  "justified",
  "bordered",
  "scrapbook",
]

const FROM_LIGHT_PALETTE: readonly MagazinePageType[] = [
  "opener",
  "full-bleed",
  "inset",
  "bands",
  "strips",
  "tiles",
  "hero",
  "hero-side",
  "mosaic",
  "photo-grid",
  "duo",
  "pair",
  "field-notes",
  "justified",
  "bordered",
  "framed",
  "scrapbook",
]

const FROM_MEDIUM_PALETTE: readonly MagazinePageType[] = [
  "duo",
  "opener",
  "full-bleed",
  "framed",
  "field-notes",
  "pair",
  "justified",
  "inset",
  "bands",
  "strips",
  "tiles",
  "hero",
  "hero-side",
  "mosaic",
  "photo-grid",
  "bordered",
  "scrapbook",
]

function padPlaceholderPages(opts: {
  readonly pages: MagazinePage[]
  readonly typeCounts: Map<MagazinePageType, number>
  readonly startPrintPage: number
  readonly neededPrintPages: number
  readonly chapterNumber: number
  readonly avoidHeavyOnLastAdded: boolean
  readonly forbiddenLastType?: MagazinePageType
}): { readonly nextPrintPage: number; readonly chapterNumber: number } {
  const {
    pages,
    typeCounts,
    neededPrintPages,
    avoidHeavyOnLastAdded,
    forbiddenLastType,
  } = opts
  let nextPrintPage = opts.startPrintPage
  let chapterNumber = opts.chapterNumber
  let needed = neededPrintPages

  const canUse = (type: MagazinePageType, remainingAfter: number): boolean => {
    const prev = pages[pages.length - 1]
    if (prev?.type === type) return false
    if (remainingAfter === 0 && forbiddenLastType === type) return false
    const count = typeCounts.get(type) ?? 0
    return count < LAYOUT_REGISTRY[type].maxPerIssue
  }

  const pushPadded = (type: MagazinePageType): void => {
    const isNextRecto = nextPrintPage % 2 === 1
    const page = buildPlaceholderPage(type, chapterNumber, isNextRecto)
    if (type === "opener") {
      chapterNumber += 1
    }
    pages.push(page)
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1)
    const span = getPageSpan(page)
    nextPrintPage += span
    needed -= span
  }

  while (needed > 0) {
    const prev = pages[pages.length - 1]
    const prevWeight = prev ? getPageWeight(prev) : "light"
    const mustAvoidHeavy = prevWeight === "heavy"
    const mustAvoidHeavyNow =
      mustAvoidHeavy || (avoidHeavyOnLastAdded && needed === 1)

    if (
      needed >= 2 &&
      !mustAvoidHeavy &&
      nextPrintPage % 2 === 0 &&
      (!avoidHeavyOnLastAdded || needed > 2) &&
      (typeCounts.get("spread") ?? 0) === 0 &&
      canUse("spread", needed - 2)
    ) {
      pushPadded("spread")
      continue
    }

    if (
      needed >= 3 &&
      !mustAvoidHeavy &&
      nextPrintPage % 2 === 1 &&
      (typeCounts.get("spread") ?? 0) === 0 &&
      canUse("framed", needed - 1) &&
      (typeCounts.get("spread") ?? 0) < LAYOUT_REGISTRY["spread"].maxPerIssue
    ) {
      pushPadded("framed")
      continue
    }

    const palette = mustAvoidHeavyNow
      ? LIGHT_OR_MEDIUM_PALETTE
      : prevWeight === "light"
        ? FROM_LIGHT_PALETTE
        : FROM_MEDIUM_PALETTE

    const picked = palette.find((t) => canUse(t, needed - 1))
    if (picked) {
      pushPadded(picked)
      continue
    }

    // Fallback if all curated layouts hit maxPerIssue
    pages.push({ type: "blank" })
    typeCounts.set("blank", (typeCounts.get("blank") ?? 0) + 1)
    nextPrintPage += 1
    needed -= 1
  }

  return { nextPrintPage, chapterNumber }
}

function normalizePhotoSlot(
  photo: MagazinePhoto,
  defaultLabel: string,
  defaultShape: PhotoShape,
): MagazinePhoto {
  if (!isPlaceholderPhoto(photo)) {
    return photo
  }
  const label =
    photo.placeholderLabel?.trim() ||
    (photo.alt.trim().length > 0 ? photo.alt.trim() : defaultLabel)
  const shape = photo.placeholderShape ?? defaultShape
  const normalized = createPlaceholderPhoto(label, shape)
  return photo.caption !== undefined
    ? { ...normalized, caption: photo.caption }
    : normalized
}

function draftIfBlank(value: string | undefined, fallback: string): string {
  return value !== undefined && value.trim().length > 0 ? value : fallback
}

const MOSAIC_SHAPES: readonly PhotoShape[] = [
  "landscape",
  "square",
  "square",
  "portrait",
  "landscape",
]

const JUSTIFIED_SHAPES: readonly PhotoShape[] = [
  "landscape",
  "portrait",
  "square",
  "landscape",
]

function normalizePagePlaceholders(page: MagazinePage): MagazinePage {
  switch (page.type) {
    case "cover":
      return {
        ...page,
        photo: normalizePhotoSlot(page.photo, "Cover · Portrait", "portrait"),
      }
    case "contents":
      return {
        ...page,
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "Contents · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    case "story":
      return {
        ...page,
        title: draftIfBlank(page.title, "About the trip"),
        body: draftIfBlank(
          page.body,
          "[Draft: Write 2–4 sentences about the trip.]",
        ),
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "Story · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    case "spread":
      return {
        ...page,
        photo: normalizePhotoSlot(
          page.photo,
          "Double Spread · Wide landscape",
          "panorama",
        ),
      }
    case "full-bleed":
      return {
        ...page,
        photo: normalizePhotoSlot(
          page.photo,
          "Full Bleed · Portrait",
          "portrait",
        ),
      }
    case "opener":
      return {
        ...page,
        title: draftIfBlank(page.title, "[Draft: Chapter title]"),
        photo: normalizePhotoSlot(
          page.photo,
          "Chapter Opener · Portrait",
          "portrait",
        ),
      }
    case "hero":
      return {
        ...page,
        main: normalizePhotoSlot(
          page.main,
          "Hero Main · Landscape",
          "landscape",
        ),
        photos: page.photos.map((p, idx) =>
          normalizePhotoSlot(p, `Hero Detail ${idx + 1} · Square`, "square"),
        ),
      }
    case "hero-side":
      return {
        ...page,
        main: normalizePhotoSlot(
          page.main,
          "Hero Side Main · Portrait",
          "portrait",
        ),
        photos: page.photos.map((p, idx) =>
          normalizePhotoSlot(
            p,
            `Hero Side Detail ${idx + 1} · Square`,
            "square",
          ),
        ),
      }
    case "mosaic": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) => {
              const shape = MOSAIC_SHAPES[idx % MOSAIC_SHAPES.length]
              return normalizePhotoSlot(p, `Mosaic ${idx + 1}`, shape)
            })
          : MOSAIC_SHAPES.map((shape, idx) =>
              createPlaceholderPhoto(`Mosaic ${idx + 1}`, shape),
            )
      return { ...page, photos }
    }
    case "photo-grid": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) =>
              normalizePhotoSlot(p, `Grid ${idx + 1} · Square`, "square"),
            )
          : [1, 2, 3, 4].map((n) =>
              createPlaceholderPhoto(`Grid ${n} · Square`, "square"),
            )
      return { ...page, photos }
    }
    case "framed":
      return {
        ...page,
        photo: normalizePhotoSlot(
          page.photo,
          "Framed · Portrait or landscape",
          page.photo.placeholderShape === "portrait" ? "portrait" : "landscape",
        ),
      }
    case "duo":
      return {
        ...page,
        first: normalizePhotoSlot(
          page.first,
          "Duo Left · Portrait",
          "portrait",
        ),
        second: normalizePhotoSlot(
          page.second,
          "Duo Right · Landscape",
          "landscape",
        ),
      }
    case "field-notes": {
      const items: readonly FieldNoteItem[] =
        page.items.length > 0
          ? page.items.map((item, idx) => ({
              ...item,
              photo: normalizePhotoSlot(
                item.photo,
                `Field Note ${idx + 1} · Landscape`,
                "landscape",
              ),
              text: draftIfBlank(
                item.text,
                "[Draft: 1–2 sentences about this moment.]",
              ),
            }))
          : [1, 2].map((n) => ({
              photo: createPlaceholderPhoto(
                `Field Note ${n} · Landscape`,
                "landscape",
              ),
              title: `[Draft: Note ${n}]`,
              text: "[Draft: 1–2 sentences about this moment.]",
            }))
      return { ...page, items }
    }
    case "best-worst": {
      const people: readonly BestWorstPerson[] =
        page.people.length > 0
          ? page.people.map((person, idx) => {
              const name = draftIfBlank(person.name, `Traveler ${idx + 1}`)
              return {
                ...person,
                name,
                best: draftIfBlank(
                  person.best,
                  `[Draft: Add ${name}'s best moment…]`,
                ),
                worst: draftIfBlank(
                  person.worst,
                  `[Draft: Add ${name}'s worst moment…]`,
                ),
                ...(person.photo
                  ? {
                      photo: normalizePhotoSlot(
                        person.photo,
                        `${name} · Portrait`,
                        "square",
                      ),
                    }
                  : {}),
              }
            })
          : [
              {
                name: "Traveler 1",
                photo: createPlaceholderPhoto("Traveler 1 · Portrait", "square"),
                best: "[Draft: Add Traveler 1's best moment…]",
                worst: "[Draft: Add Traveler 1's worst moment…]",
              },
            ]
      return {
        ...page,
        people,
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "Best & Worst · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    }
    case "loved": {
      const items: readonly LovedItem[] =
        page.items.length > 0
          ? page.items.map((item, idx) => ({
              ...item,
              name: draftIfBlank(item.name, `[Draft: Favorite ${idx + 1}]`),
              photo: normalizePhotoSlot(item.photo, "Highlight photo", "square"),
            }))
          : [1, 2, 3, 4].map((n) => ({
              photo: createPlaceholderPhoto(`Highlight ${n} · Square`, "square"),
              name: `[Draft: Favorite ${n}]`,
              note: "[Draft: Favorite meal, cafe, or detail]",
            }))
      return { ...page, items }
    }
    case "glance": {
      const facts: readonly GlanceFact[] =
        page.facts.length > 0
          ? page.facts.map((fact) => ({
              value: draftIfBlank(fact.value, "0"),
              label: draftIfBlank(fact.label, "[Draft: metric]"),
            }))
          : [
              { value: "0", label: "[Draft: days]" },
              { value: "0", label: "[Draft: stops]" },
            ]
      return {
        ...page,
        facts,
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "At a Glance · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    }
    case "route": {
      const stops: readonly RouteStop[] =
        page.stops.length > 0
          ? page.stops.map((stop, idx) => ({
              ...stop,
              place: draftIfBlank(stop.place, `[Draft: Stop ${idx + 1}]`),
            }))
          : [
              { place: "[Draft: Stop 1]", when: "Day 1" },
              { place: "[Draft: Stop 2]", when: "Day 2" },
            ]
      return {
        ...page,
        stops,
        ...(page.map
          ? {
              map: normalizePhotoSlot(
                page.map,
                "Route Map · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    }
    case "quote":
      return {
        ...page,
        body: draftIfBlank(page.body, "[Draft: Memorable quote from the trip]"),
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "Quote Backdrop · Landscape",
                "landscape",
              ),
            }
          : {}),
      }
    case "colophon": {
      const credits: readonly ColophonCredit[] = page.credits.map((credit) => ({
        label: draftIfBlank(credit.label, "[Draft: Role]"),
        value: draftIfBlank(credit.value, "[Draft: Name]"),
      }))
      return {
        ...page,
        credits,
        ...(page.photo
          ? {
              photo: normalizePhotoSlot(
                page.photo,
                "Colophon · Square",
                "square",
              ),
            }
          : {}),
      }
    }
    case "back-cover":
      return {
        ...page,
        photo: normalizePhotoSlot(
          page.photo,
          "Back Cover · Closing portrait",
          "portrait",
        ),
      }
    case "blank":
      return page
    case "strips": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) =>
              normalizePhotoSlot(p, `Strip ${idx + 1} · Portrait`, "portrait"),
            )
          : [1, 2, 3].map((n) =>
              createPlaceholderPhoto(`Strip ${n} · Portrait`, "portrait"),
            )
      return { ...page, photos }
    }
    case "bands": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) =>
              normalizePhotoSlot(p, `Band ${idx + 1} · Landscape`, "landscape"),
            )
          : [1, 2].map((n) =>
              createPlaceholderPhoto(`Band ${n} · Landscape`, "landscape"),
            )
      return { ...page, photos }
    }
    case "tiles": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) =>
              normalizePhotoSlot(p, `Tile ${idx + 1} · Square`, "square"),
            )
          : [1, 2, 3, 4].map((n) =>
              createPlaceholderPhoto(`Tile ${n} · Square`, "square"),
            )
      return { ...page, photos }
    }
    case "inset":
      return {
        ...page,
        main: normalizePhotoSlot(page.main, "Inset Main · Portrait", "portrait"),
        small: normalizePhotoSlot(page.small, "Inset Detail · Square", "square"),
      }
    case "bordered":
      return {
        ...page,
        photo: normalizePhotoSlot(page.photo, "Bordered · Portrait", "portrait"),
      }
    case "pair":
      return {
        ...page,
        first: normalizePhotoSlot(
          page.first,
          "Pair Left · Landscape",
          "landscape",
        ),
        second: normalizePhotoSlot(
          page.second,
          "Pair Right · Landscape",
          "landscape",
        ),
      }
    case "scrapbook": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) =>
              normalizePhotoSlot(
                p,
                `Scrapbook ${idx + 1} · Landscape`,
                "landscape",
              ),
            )
          : [1, 2, 3, 4].map((n) =>
              createPlaceholderPhoto(`Scrapbook ${n} · Landscape`, "landscape"),
            )
      return { ...page, photos }
    }
    case "justified": {
      const photos =
        page.photos.length > 0
          ? page.photos.map((p, idx) => {
              const shape = JUSTIFIED_SHAPES[idx % JUSTIFIED_SHAPES.length]
              return normalizePhotoSlot(p, `Justified ${idx + 1}`, shape)
            })
          : JUSTIFIED_SHAPES.map((shape, idx) =>
              createPlaceholderPhoto(`Justified ${idx + 1}`, shape),
            )
      return { ...page, photos }
    }
    default:
      return assertNever(
        page,
        "Unhandled MagazinePageType in normalizePagePlaceholders",
      )
  }
}

export function fillDraftPlaceholders(
  issue: MagazineIssue,
  brief: StudioTripBrief,
): MagazineIssue {
  if (issue.pages.length === 0) {
    const generated = generateAutoIssue([], brief, { fillPlaceholders: true })
    return {
      ...generated,
      slug: issue.slug,
      magazineTitle: issue.magazineTitle,
      issue: issue.issue,
      tripTitle: issue.tripTitle,
      date: issue.date,
      theme: issue.theme,
    }
  }

  let pages = issue.pages.map(normalizePagePlaceholders)

  // Ensure cover is first (move existing cover if elsewhere, or prepend placeholder cover)
  if (pages[0]?.type !== "cover") {
    const coverIdx = pages.findIndex((p) => p.type === "cover")
    if (coverIdx > 0) {
      const [cover] = pages.splice(coverIdx, 1)
      pages.unshift(cover)
    } else {
      pages.unshift({
        type: "cover",
        photo: createPlaceholderPhoto("Cover · Portrait", "portrait"),
        ...(brief.summary.trim()
          ? { tagline: brief.summary }
          : { tagline: "[Draft: Add a one-line summary for this trip]" }),
      })
    }
  }

  // Ensure back-cover is last (move existing back-cover if elsewhere, or append placeholder back-cover)
  if (pages[pages.length - 1]?.type !== "back-cover") {
    const backIdx = pages.findIndex((p) => p.type === "back-cover")
    if (backIdx >= 0) {
      const [back] = pages.splice(backIdx, 1)
      pages.push(back)
    } else {
      pages.push({
        type: "back-cover",
        photo: createPlaceholderPhoto(
          "Back Cover · Closing portrait",
          "portrait",
        ),
      })
    }
  }

  // Fix odd-page spread parity by inserting a light breather before any odd-started spread
  const countTypes = (list: readonly MagazinePage[]): Map<MagazinePageType, number> => {
    const map = new Map<MagazinePageType, number>()
    for (const p of list) {
      map.set(p.type, (map.get(p.type) ?? 0) + 1)
    }
    return map
  }

  const fixedSpreadPages: MagazinePage[] = []
  let printCursor = 1
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    if (page.type === "spread" && printCursor % 2 === 1) {
      const existingCounts = countTypes([...fixedSpreadPages, ...pages.slice(i)])
      const prev = fixedSpreadPages[fixedSpreadPages.length - 1]
      let breather: MagazinePage
      if (
        prev?.type !== "framed" &&
        (existingCounts.get("framed") ?? 0) <
          LAYOUT_REGISTRY["framed"].maxPerIssue
      ) {
        breather = buildPlaceholderPage("framed", 2, true)
      } else if (
        prev?.type !== "pair" &&
        (existingCounts.get("pair") ?? 0) < LAYOUT_REGISTRY["pair"].maxPerIssue
      ) {
        breather = buildPlaceholderPage("pair", 2, true)
      } else if (
        prev?.type !== "duo" &&
        (existingCounts.get("duo") ?? 0) < LAYOUT_REGISTRY["duo"].maxPerIssue
      ) {
        breather = buildPlaceholderPage("duo", 2, true)
      } else {
        breather = { type: "blank" }
      }
      fixedSpreadPages.push(breather)
      printCursor += getPageSpan(breather)
    }
    fixedSpreadPages.push(page)
    printCursor += getPageSpan(page)
  }
  pages = fixedSpreadPages

  // Separate back-cover and trailing light closing pages (best-worst, loved, colophon)
  const backCover = pages.pop()
  const closingPages: MagazinePage[] = []
  while (
    pages.length > 1 &&
    (pages[pages.length - 1].type === "colophon" ||
      pages[pages.length - 1].type === "loved" ||
      pages[pages.length - 1].type === "best-worst")
  ) {
    const popped = pages.pop()
    if (popped) {
      closingPages.unshift(popped)
    }
  }

  const allTail = backCover ? [...closingPages, backCover] : [...closingPages]
  const currentPrintTotal = getTotalPrintPages([...pages, ...allTail])
  const rawTarget = Math.max(4, brief.targetPages)
  const normalizedTarget = Math.ceil(rawTarget / 4) * 4
  const desiredTotal = Math.max(
    normalizedTarget,
    Math.ceil(currentPrintTotal / 4) * 4,
  )
  const needed = desiredTotal - currentPrintTotal

  if (needed > 0) {
    const fullCounts = countTypes([...pages, ...allTail])
    const startPrintPage = getTotalPrintPages(pages) + 1
    const firstTail = allTail[0]
    const avoidHeavyLast = firstTail
      ? getPageWeight(firstTail) === "heavy"
      : true
    padPlaceholderPages({
      pages,
      typeCounts: fullCounts,
      startPrintPage,
      neededPrintPages: needed,
      chapterNumber: (fullCounts.get("opener") ?? 0) + 2,
      avoidHeavyOnLastAdded: avoidHeavyLast,
      forbiddenLastType: firstTail?.type,
    })
  }

  const finalPages = [...pages, ...allTail]
  return {
    ...issue,
    pages: finalPages,
  }
}

export function generateAutoIssue(
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
  options?: AutoIssueOptions,
): MagazineIssue {
  const usable = photos.filter((p) => !hasTag(p, "skip"))
  const shouldFillPlaceholders = options?.fillPlaceholders ?? true
  const pool = new PhotoPool(usable)

  if (usable.length === 0 && !shouldFillPlaceholders) {
    return {
      schemaVersion: MAGAZINE_SCHEMA_VERSION,
      slug: brief.slug,
      magazineTitle: brief.magazineTitle,
      issue: brief.issue,
      tripTitle: brief.tripTitle,
      date: brief.date,
      theme: brief.theme,
      pages: [],
    }
  }

  const rawTarget = Math.max(4, brief.targetPages)
  const normalizedTarget = Math.ceil(rawTarget / 4) * 4
  const includeLongIssueStructure = normalizedTarget >= 14

  // 1. Reserve Cover
  const coverPhotoEntry = shouldFillPlaceholders
    ? pool.takeBest(
        (p) => hasTag(p, "cover") && isPortraitShape(p.shape) && p.topCalm,
        (p) => hasTag(p, "cover") && isPortraitShape(p.shape),
        (p) => hasTag(p, "cover"),
        (p) =>
          hasTag(p, "fav") &&
          !hasTag(p, "back") &&
          !hasTag(p, "spread") &&
          isPortraitShape(p.shape) &&
          p.topCalm,
        (p) =>
          !hasTag(p, "back") &&
          !hasTag(p, "spread") &&
          isPortraitShape(p.shape) &&
          p.topCalm,
        (p) =>
          !hasTag(p, "back") &&
          !hasTag(p, "spread") &&
          isPortraitShape(p.shape),
        (p) => !hasTag(p, "back") && !hasTag(p, "spread"),
      )
    : pool.takeBest(
        (p) => hasTag(p, "cover") && isPortraitShape(p.shape) && p.topCalm,
        (p) => hasTag(p, "cover") && isPortraitShape(p.shape),
        (p) => hasTag(p, "cover"),
        (p) => hasTag(p, "fav") && isPortraitShape(p.shape) && p.topCalm,
        (p) => isPortraitShape(p.shape) && p.topCalm,
        (p) => isPortraitShape(p.shape),
        () => true,
      ) ?? usable[0]

  // 2. Reserve Back Cover
  const backCoverPhotoEntry = shouldFillPlaceholders
    ? pool.takeBestReversed(
        (p) => hasTag(p, "back") && isPortraitShape(p.shape),
        (p) => hasTag(p, "back"),
        (p) =>
          pool.remainingCount >= 4 &&
          !hasTag(p, "fav") &&
          !hasTag(p, "spread") &&
          isPortraitShape(p.shape) &&
          p.bottomCalm,
        (p) =>
          pool.remainingCount >= 4 &&
          !hasTag(p, "fav") &&
          !hasTag(p, "spread") &&
          isPortraitShape(p.shape),
      )
    : pool.takeBestReversed(
        (p) => hasTag(p, "back") && isPortraitShape(p.shape),
        (p) => hasTag(p, "back"),
        (p) => isPortraitShape(p.shape) && p.bottomCalm,
        (p) => isPortraitShape(p.shape),
        () => true,
      )

  // 3. Reserve Spread (1 primary wide #spread or #fav landscape/panorama)
  const spreadCandidate =
    brief.targetPages >= 8
      ? pool.takeBest(
          (p) =>
            hasTag(p, "spread") && isWideShape(p.shape) && p.ratio >= 1.35,
          (p) => hasTag(p, "spread") && isWideShape(p.shape),
          (p) => hasTag(p, "spread"),
          (p) => hasTag(p, "fav") && isWideShape(p.shape) && p.ratio >= 1.4,
        )
      : undefined

  // 4. Reserve Best & Worst photos
  const bwEntries = brief.bestWorst ?? []
  const availableUsPortraits = pool
    .remaining()
    .filter(
      (p) =>
        hasTag(p, "us") &&
        (p.shape === "square" || isPortraitShape(p.shape)),
    )
  const hasUsPortraits =
    bwEntries.length > 0 &&
    bwEntries.length <= 2 &&
    availableUsPortraits.length >= bwEntries.length
  const bwPortraits: readonly StudioPhotoEntry[] = hasUsPortraits
    ? bwEntries
        .map(() =>
          pool.takeBest(
            (p) =>
              hasTag(p, "us") &&
              (p.shape === "square" || isPortraitShape(p.shape)),
          ),
        )
        .filter((p): p is StudioPhotoEntry => p !== undefined)
    : []

  const bwPeople: readonly BestWorstPerson[] =
    bwEntries.length > 0
      ? bwEntries.map((entry, idx) => {
          const portrait = hasUsPortraits ? bwPortraits[idx] : undefined
          if (portrait) {
            return {
              name: entry.name,
              best: entry.best,
              worst: entry.worst,
              photo: toMagazinePhoto(portrait),
            }
          }
          if (shouldFillPlaceholders && bwEntries.length <= 2) {
            return {
              name: entry.name,
              best: entry.best,
              worst: entry.worst,
              photo: createPlaceholderPhoto(
                `${entry.name} · Portrait`,
                "square",
              ),
            }
          }
          return {
            name: entry.name,
            best: entry.best,
            worst: entry.worst,
          }
        })
      : shouldFillPlaceholders
        ? [1, 2].map((n) => ({
            name: `Traveler ${n}`,
            photo: createPlaceholderPhoto(`Traveler ${n} · Portrait`, "square"),
            best: `[Draft: Add Traveler ${n}'s best moment…]`,
            worst: `[Draft: Add Traveler ${n}'s worst moment…]`,
          }))
        : []

  // 5. Reserve Loved items
  const lovedBrief = brief.thingsWeLoved ?? []
  let lovedItems: readonly LovedItem[]
  if (lovedBrief.length > 0) {
    if (shouldFillPlaceholders) {
      lovedItems = lovedBrief.map((entry) => {
        const matched = pool.takeBest(
          (p) => hasTag(p, "food") || hasTag(p, "detail"),
          (p) =>
            p.shape === "square" && !hasTag(p, "fav") && !hasTag(p, "us"),
        )
        return {
          photo: matched
            ? toMagazinePhoto(matched)
            : createPlaceholderPhoto("Highlight photo", "square"),
          name: entry.name,
          ...(entry.note
            ? { note: entry.note }
            : matched?.caption
              ? { note: matched.caption }
              : {}),
        }
      })
    } else {
      const lovedTargetCount =
        lovedBrief.length >= 6 && pool.remainingCount >= 10
          ? 6
          : lovedBrief.length >= 4
            ? 4
            : lovedBrief.length
      const lovedPhotos =
        lovedTargetCount > 0
          ? pool.takeMany(
              lovedTargetCount,
              (p) =>
                hasTag(p, "food") ||
                hasTag(p, "detail") ||
                p.shape === "square",
            )
          : []
      lovedItems = lovedPhotos.map((photo, idx) => ({
        photo: toMagazinePhoto(photo),
        name: lovedBrief[idx]?.name ?? photo.place ?? `Highlight ${idx + 1}`,
        ...(lovedBrief[idx]?.note
          ? { note: lovedBrief[idx].note }
          : photo.caption
            ? { note: photo.caption }
            : {}),
      }))
    }
  } else if (shouldFillPlaceholders) {
    lovedItems = [1, 2, 3, 4].map((n) => {
      const tagged = pool.takeBest(
        (p) => hasTag(p, "food") || hasTag(p, "detail"),
      )
      return {
        photo: tagged
          ? toMagazinePhoto(tagged)
          : createPlaceholderPhoto(`Highlight ${n} · Square`, "square"),
        name: tagged?.place ?? `[Draft: Favorite ${n}]`,
        note: tagged?.caption ?? "[Draft: Favorite meal, cafe, or detail]",
      }
    })
  } else {
    lovedItems = []
  }

  // 6. Track pages & pacing
  const pages: MagazinePage[] = []
  const typeCounts = new Map<MagazinePageType, number>()
  let nextPrintPage = 1

  const getPrevPage = (): MagazinePage | undefined => pages[pages.length - 1]

  const getPrevWeight = () => {
    const prev = getPrevPage()
    return prev ? getPageWeight(prev) : "light"
  }

  const pushPage = (page: MagazinePage): void => {
    pages.push(page)
    typeCounts.set(page.type, (typeCounts.get(page.type) ?? 0) + 1)
    nextPrintPage += getPageSpan(page)
  }

  const canUseLayout = (type: MagazinePageType): boolean => {
    if (getPrevPage()?.type === type) return false
    const count = typeCounts.get(type) ?? 0
    return count < LAYOUT_REGISTRY[type].maxPerIssue
  }

  // Cover (page 1)
  const coverPhoto: MagazinePhoto = coverPhotoEntry
    ? toMagazinePhoto(coverPhotoEntry)
    : createPlaceholderPhoto("Cover · Portrait", "portrait")
  const coverTagline =
    brief.summary.trim().length > 0
      ? brief.summary
      : shouldFillPlaceholders
        ? "[Draft: Add a one-line summary for this trip]"
        : ""
  pushPage({
    type: "cover",
    photo: coverPhoto,
    ...(coverTagline ? { tagline: coverTagline } : {}),
    ...(coverPhotoEntry && !coverPhotoEntry.topCalm ? { darkText: false } : {}),
  })

  // Contents (page 2, light)
  if (includeLongIssueStructure) {
    const contentsPhotoEntry =
      pool.remainingCount >= 8
        ? pool.takeBest(
            (p) =>
              isWideShape(p.shape) &&
              !hasTag(p, "fav") &&
              !hasTag(p, "spread"),
          )
        : undefined
    const contentsIntro =
      brief.summary.trim().length > 0
        ? brief.summary
        : shouldFillPlaceholders
          ? "[Draft: Write a brief issue introduction]"
          : ""
    pushPage({
      type: "contents",
      entries: "auto",
      ...(contentsIntro ? { intro: contentsIntro } : {}),
      ...(contentsPhotoEntry
        ? { photo: toMagazinePhoto(contentsPhotoEntry) }
        : shouldFillPlaceholders
          ? { photo: createPlaceholderPhoto("Contents · Landscape", "landscape") }
          : {}),
    })
  }

  // Story (Article 1, light)
  const hasRealAboutTrip = Boolean(
    brief.aboutTrip && brief.aboutTrip.body.trim().length > 0,
  )
  if (hasRealAboutTrip || shouldFillPlaceholders) {
    const storyBody =
      hasRealAboutTrip && brief.aboutTrip
        ? brief.aboutTrip.body
        : "[Draft: Write 2–4 sentences about the trip — how it started, where you went, and what made it memorable.]"
    const storyPhotoEntry =
      !shouldFillPlaceholders || pool.remainingCount >= 4
        ? pool.takeBest(
            (p) =>
              isWideShape(p.shape) &&
              !hasTag(p, "fav") &&
              !hasTag(p, "spread"),
            ...(shouldFillPlaceholders
              ? []
              : [(p: StudioPhotoEntry) => isWideShape(p.shape)]),
          )
        : undefined
    const words = countWords(storyBody)
    pushPage({
      type: "story",
      title: brief.aboutTrip?.title?.trim()
        ? brief.aboutTrip.title
        : "About the trip",
      kicker: brief.aboutTrip?.kicker?.trim()
        ? brief.aboutTrip.kicker
        : "The trip",
      body: storyBody,
      ...(brief.aboutTrip?.lead ? { lead: brief.aboutTrip.lead } : {}),
      ...(brief.aboutTrip?.standfirst
        ? { standfirst: brief.aboutTrip.standfirst }
        : {}),
      ...(brief.aboutTrip?.byline ? { byline: brief.aboutTrip.byline } : {}),
      ...(storyPhotoEntry
        ? {
            photo: toMagazinePhoto(storyPhotoEntry),
            photoSize: words < 60 ? 58 : 44,
          }
        : shouldFillPlaceholders
          ? {
              photo: createPlaceholderPhoto("Story · Landscape", "landscape"),
              photoSize: 58,
            }
          : {}),
    })
  }

  // Glance (light)
  const hasRealNumbers = brief.numbers.length > 0
  if (hasRealNumbers || shouldFillPlaceholders) {
    const routeLine =
      brief.routeStops.length > 1
        ? brief.routeStops.map((s) => s.place).join(" → ")
        : undefined
    pushPage({
      type: "glance",
      facts: hasRealNumbers
        ? brief.numbers
        : [
            { value: "0", label: "[Draft: days]" },
            { value: "0", label: "[Draft: stops]" },
            { value: "0", label: "[Draft: km]" },
          ],
      ...(routeLine ? { route: routeLine } : {}),
    })
  }

  // Route (light)
  const hasRealRoute = brief.routeStops.length > 0
  if (
    (hasRealRoute &&
      (shouldFillPlaceholders ||
        includeLongIssueStructure ||
        pool.remainingCount >= 4)) ||
    (shouldFillPlaceholders && normalizedTarget >= 12)
  ) {
    pushPage({
      type: "route",
      stops: hasRealRoute
        ? brief.routeStops
        : [
            {
              place: "[Draft: Stop 1]",
              when: "Day 1",
              note: "[Draft: Arrival & first impression]",
            },
            {
              place: "[Draft: Stop 2]",
              when: "Day 2",
              note: "[Draft: Main highlight]",
            },
            {
              place: "[Draft: Stop 3]",
              when: "Day 3",
              note: "[Draft: Final stop]",
            },
          ],
      ...(shouldFillPlaceholders
        ? { map: createPlaceholderPhoto("Route Map · Landscape", "landscape") }
        : {}),
    })
  }

  // Early Spread (must start on even printPage!)
  if (spreadCandidate) {
    if (nextPrintPage % 2 === 1) {
      const breatherPhoto = pool.takeBest(
        (p) => !hasTag(p, "fav"),
        () => true,
      )
      if (breatherPhoto && canUseLayout("framed")) {
        pushPage({
          type: "framed",
          photo: toMagazinePhoto(breatherPhoto),
        })
      } else if (shouldFillPlaceholders && canUseLayout("framed")) {
        pushPage(buildPlaceholderPage("framed", 2, true))
      } else {
        pushPage({ type: "blank" })
      }
    }
    pushPage({
      type: "spread",
      photo: toMagazinePhoto(spreadCandidate),
      ...(spreadCandidate.place ? { title: spreadCandidate.place } : {}),
    })
  }

  // Determine closing pages count
  const hasRealQuote = Boolean(brief.quote?.body && brief.quote.body.trim().length > 0)
  const hasRealCredits = Boolean(brief.credits && brief.credits.length > 0)
  const shouldIncludeColophon = shouldFillPlaceholders
    ? hasRealCredits || normalizedTarget >= 16
    : includeLongIssueStructure && hasRealCredits
  const backCoverPage: MagazinePage | undefined = backCoverPhotoEntry
    ? {
        type: "back-cover",
        photo: toMagazinePhoto(backCoverPhotoEntry),
      }
    : shouldFillPlaceholders
      ? {
          type: "back-cover",
          photo: createPlaceholderPhoto(
            "Back Cover · Closing portrait",
            "portrait",
          ),
        }
      : undefined

  let closingPageCount = backCoverPage ? 1 : 0
  if (bwPeople.length > 0) closingPageCount += 1
  if (lovedItems.length > 0) closingPageCount += 1
  if (hasRealQuote) closingPageCount += 1
  if (shouldIncludeColophon) closingPageCount += 1

  let chapterNumber = 2
  const maxContentPages = Math.max(
    normalizedTarget - closingPageCount,
    nextPrintPage,
  )
  const mustPlaceAllRemaining =
    shouldFillPlaceholders && usable.length <= normalizedTarget

  // Middle photo chapters: iterate chronologically and alternate heavy / medium / light
  while (
    pool.remainingCount > 0 &&
    (nextPrintPage < maxContentPages || mustPlaceAllRemaining)
  ) {
    const remaining = pool.remaining()
    const isNextRecto = nextPrintPage % 2 === 1
    const mustAvoidHeavy = getPrevWeight() === "heavy"

    // Priority 1: #fav photos get big feature pages when heavy is allowed
    const favPhoto = remaining.find((p) => hasTag(p, "fav"))
    if (favPhoto && !mustAvoidHeavy) {
      if (
        isPortraitShape(favPhoto.shape) &&
        isNextRecto &&
        canUseLayout("opener") &&
        favPhoto.place
      ) {
        pool.takeBest((p) => p.filename === favPhoto.filename)
        pushPage({
          type: "opener",
          photo: toMagazinePhoto(favPhoto),
          title: favPhoto.place,
          number: String(chapterNumber).padStart(2, "0"),
          ...(favPhoto.caption ? { sub: favPhoto.caption } : {}),
        })
        chapterNumber += 1
        continue
      }
      if (canUseLayout("full-bleed")) {
        pool.takeBest((p) => p.filename === favPhoto.filename)
        pushPage({
          type: "full-bleed",
          photo: toMagazinePhoto(favPhoto),
          ...(favPhoto.place ? { title: favPhoto.place } : {}),
        })
        continue
      }
    }

    // Priority 2: #us photo paired in an inset
    const usPhoto = remaining.find((p) => hasTag(p, "us"))
    if (usPhoto && !mustAvoidHeavy && canUseLayout("inset")) {
      if (pool.remainingCount >= 2) {
        const mainForInset = pool.takeBest(
          (p) => p.filename !== usPhoto.filename && isPortraitShape(p.shape),
          (p) => p.filename !== usPhoto.filename,
        )
        if (mainForInset) {
          pool.takeBest((p) => p.filename === usPhoto.filename)
          pushPage({
            type: "inset",
            main: toMagazinePhoto(mainForInset),
            small: toMagazinePhoto(usPhoto),
            at: "bottom-right",
          })
          continue
        }
      } else if (shouldFillPlaceholders) {
        pool.takeBest((p) => p.filename === usPhoto.filename)
        pushPage({
          type: "inset",
          main: createPlaceholderPhoto("Inset Main · Portrait", "portrait"),
          small: toMagazinePhoto(usPhoto),
          at: "bottom-right",
        })
        continue
      }
    }

    // When we must avoid heavy, choose a light or medium layout
    if (mustAvoidHeavy) {
      if (pool.remainingCount >= 5 && canUseLayout("mosaic")) {
        const big = pool.takeBest(
          (p) => hasTag(p, "fav") && isWideShape(p.shape),
          (p) => isWideShape(p.shape) || p.shape === "square",
          () => true,
        )
        if (big) {
          const rest = pool.takeMany(4)
          if (rest.length === 4) {
            pushPage({
              type: "mosaic",
              photos: [big, ...rest].map(toMagazinePhoto),
              flip: isNextRecto,
            })
            continue
          }
        }
      }

      if (pool.remainingCount >= 3 && canUseLayout("hero-side")) {
        const tallMain = pool.takeBest((p) => isPortraitShape(p.shape))
        if (tallMain) {
          const smalls = pool.takeMany(2)
          pushPage({
            type: "hero-side",
            main: toMagazinePhoto(tallMain),
            photos: smalls.map(toMagazinePhoto),
            ...(tallMain.place ? { title: tallMain.place } : {}),
          })
          continue
        }
      }

      if (pool.remainingCount >= 3 && canUseLayout("hero")) {
        const wideMain = pool.takeBest((p) => isWideShape(p.shape))
        if (wideMain) {
          const smalls = pool.takeMany(2)
          pushPage({
            type: "hero",
            main: toMagazinePhoto(wideMain),
            photos: smalls.map(toMagazinePhoto),
            ...(wideMain.place ? { title: wideMain.place } : {}),
          })
          continue
        }
      }

      if (pool.remainingCount >= 2 && canUseLayout("duo")) {
        const first = pool.takeBest(
          (p) => isPortraitShape(p.shape) || p.shape === "square",
          () => true,
        )
        const second = pool.takeBest(
          (p) => isWideShape(p.shape),
          () => true,
        )
        if (first && second) {
          pushPage({
            type: "duo",
            first: toMagazinePhoto(first),
            second: toMagazinePhoto(second),
            flip: isNextRecto,
            ...(first.place ? { title: first.place } : {}),
          })
          continue
        }
      }

      if (pool.remainingCount >= 2 && canUseLayout("pair")) {
        const first = pool.takeBest(() => true)
        const second = pool.takeBest(() => true)
        if (first && second) {
          pushPage({
            type: "pair",
            first: toMagazinePhoto(first),
            second: toMagazinePhoto(second),
            stagger: isNextRecto,
          })
          continue
        }
      }

      if (pool.remainingCount >= 4 && canUseLayout("justified")) {
        const batch = pool.takeMany(Math.min(6, pool.remainingCount))
        pushPage({
          type: "justified",
          photos: batch.map(toMagazinePhoto),
        })
        continue
      }

      if (canUseLayout("framed")) {
        const single = pool.takeBest(() => true)
        if (single) {
          pushPage({
            type: "framed",
            photo: toMagazinePhoto(single),
          })
          continue
        }
      }

      if (canUseLayout("bordered")) {
        const single = pool.takeBest(() => true)
        if (single) {
          pushPage({
            type: "bordered",
            photo: toMagazinePhoto(single),
          })
          continue
        }
      }

      if (shouldFillPlaceholders && canUseLayout("duo")) {
        const single = pool.takeBest(() => true)
        if (single) {
          pushPage({
            type: "duo",
            first: toMagazinePhoto(single),
            second: createPlaceholderPhoto("Duo Right · Landscape", "landscape"),
            flip: isNextRecto,
            ...(single.place ? { title: single.place } : {}),
          })
          continue
        }
      }
    }

    // Heavy or medium layouts when heavy is allowed
    if (!mustAvoidHeavy) {
      const portraitCount = remaining.filter((p) =>
        isPortraitShape(p.shape),
      ).length
      const wideCount = remaining.filter((p) => isWideShape(p.shape)).length
      const detailCount = remaining.filter(
        (p) => hasTag(p, "food") || hasTag(p, "detail") || p.shape === "square",
      ).length

      if (detailCount >= 4 && canUseLayout("tiles")) {
        const tilePhotos = pool.takeMany(
          detailCount >= 6 ? 6 : 4,
          (p) =>
            hasTag(p, "food") || hasTag(p, "detail") || p.shape === "square",
        )
        pushPage({
          type: "tiles",
          photos: tilePhotos.map(toMagazinePhoto),
          cols: tilePhotos.length >= 6 ? 3 : 2,
        })
        continue
      }

      if (portraitCount >= 3 && canUseLayout("strips")) {
        const stripPhotos = pool.takeMany(3, (p) => isPortraitShape(p.shape))
        pushPage({
          type: "strips",
          photos: stripPhotos.map(toMagazinePhoto),
        })
        continue
      }

      if (wideCount >= 2 && canUseLayout("bands")) {
        const bandPhotos = pool.takeMany(2, (p) => isWideShape(p.shape))
        pushPage({
          type: "bands",
          photos: bandPhotos.map(toMagazinePhoto),
          sizes: [3, 2],
        })
        continue
      }

      if (canUseLayout("opener")) {
        const openPhoto = pool.takeBest(
          (p) => isPortraitShape(p.shape) && Boolean(p.place),
          (p) => isPortraitShape(p.shape),
          () => true,
        )
        if (openPhoto) {
          pushPage({
            type: "opener",
            photo: toMagazinePhoto(openPhoto),
            title: openPhoto.place ?? `Chapter ${chapterNumber}`,
            number: String(chapterNumber).padStart(2, "0"),
            ...(openPhoto.caption ? { sub: openPhoto.caption } : {}),
          })
          chapterNumber += 1
          continue
        }
      }

      if (canUseLayout("full-bleed")) {
        const fbPhoto = pool.takeBest(
          (p) => isPortraitShape(p.shape),
          () => true,
        )
        if (fbPhoto) {
          pushPage({
            type: "full-bleed",
            photo: toMagazinePhoto(fbPhoto),
            ...(fbPhoto.place ? { title: fbPhoto.place } : {}),
          })
          continue
        }
      }
    }

    // Fallback light / medium pages so the loop always progresses cleanly
    if (pool.remainingCount >= 4 && canUseLayout("photo-grid")) {
      const gridPhotos = pool.takeMany(4)
      pushPage({
        type: "photo-grid",
        photos: gridPhotos.map(toMagazinePhoto),
        cols: 2,
      })
      continue
    }

    if (pool.remainingCount >= 4 && canUseLayout("scrapbook")) {
      const sbPhotos = pool.takeMany(4)
      pushPage({
        type: "scrapbook",
        photos: sbPhotos.map(toMagazinePhoto),
      })
      continue
    }

    if (pool.remainingCount >= 2 && canUseLayout("pair")) {
      const first = pool.takeBest(() => true)
      const second = pool.takeBest(() => true)
      if (first && second) {
        pushPage({
          type: "pair",
          first: toMagazinePhoto(first),
          second: toMagazinePhoto(second),
        })
        continue
      }
    }

    const fallback = pool.takeBest(() => true)
    if (!fallback) break
    if (canUseLayout("framed")) {
      pushPage({ type: "framed", photo: toMagazinePhoto(fallback) })
    } else if (canUseLayout("bordered")) {
      pushPage({ type: "bordered", photo: toMagazinePhoto(fallback) })
    } else {
      break
    }
  }

  // Pad middle section with placeholder pages if fillPlaceholders is enabled
  if (shouldFillPlaceholders) {
    const currentTotal = nextPrintPage - 1 + closingPageCount
    let desiredTotal = Math.max(
      normalizedTarget,
      Math.ceil(currentTotal / 4) * 4,
    )
    let needed = desiredTotal - currentTotal
    if (needed === 0 && hasRealQuote && getPrevWeight() === "heavy") {
      desiredTotal += 4
      needed += 4
    }
    if (needed > 0) {
      const padded = padPlaceholderPages({
        pages,
        typeCounts,
        startPrintPage: nextPrintPage,
        neededPrintPages: needed,
        chapterNumber,
        avoidHeavyOnLastAdded: hasRealQuote,
      })
      nextPrintPage = padded.nextPrintPage
      chapterNumber = padded.chapterNumber
    }
  }

  // Closing articles: Quote (heavy) ALWAYS precedes Best & Worst / Loved / Colophon (light)
  if (hasRealQuote && brief.quote) {
    if (getPrevWeight() !== "heavy") {
      pushPage({
        type: "quote",
        body: brief.quote.body,
        ...(brief.quote.by ? { by: brief.quote.by } : {}),
      })
    } else if (shouldFillPlaceholders) {
      if (canUseLayout("framed")) {
        pushPage(buildPlaceholderPage("framed", chapterNumber, nextPrintPage % 2 === 1))
      } else {
        pushPage({ type: "blank" })
      }
      pushPage({
        type: "quote",
        body: brief.quote.body,
        ...(brief.quote.by ? { by: brief.quote.by } : {}),
      })
    }
  }

  if (bwPeople.length > 0) {
    const bwBand =
      !hasUsPortraits && pool.remainingCount >= 2
        ? pool.takeBest((p) => isWideShape(p.shape) && !hasTag(p, "fav"))
        : undefined
    pushPage({
      type: "best-worst",
      people: bwPeople,
      ...(bwBand ? { photo: toMagazinePhoto(bwBand) } : {}),
    })
  }

  if (lovedItems.length > 0) {
    pushPage({
      type: "loved",
      items: lovedItems,
    })
  }

  if (!shouldFillPlaceholders) {
    // Non-placeholder print parity balancer
    const shouldBalanceMultipleOf4 =
      (brief.targetPages >= 4 && brief.targetPages % 4 === 0) ||
      brief.targetPages >= 8

    const countProjectedPages = (includeColophon: boolean): number => {
      const projected: MagazinePage[] = [...pages]
      if (includeColophon && brief.credits && brief.credits.length > 0) {
        projected.push({
          type: "colophon",
          credits: brief.credits,
        })
      }
      if (backCoverPage) {
        projected.push(backCoverPage)
      }
      return getTotalPrintPages(projected)
    }

    let colophonIncluded = shouldIncludeColophon
    const initialProjected = countProjectedPages(colophonIncluded)
    if (
      (shouldBalanceMultipleOf4 || initialProjected >= 8) &&
      initialProjected % 4 !== 0
    ) {
      let needed = (4 - (initialProjected % 4)) % 4
      while (needed > 0 && pool.remainingCount > 0) {
        if (canUseLayout("framed")) {
          const photo = pool.takeBest(() => true)
          if (photo) {
            pushPage({ type: "framed", photo: toMagazinePhoto(photo) })
            needed -= 1
            continue
          }
        }
        if (pool.remainingCount >= 2 && canUseLayout("pair")) {
          const first = pool.takeBest(() => true)
          const second = pool.takeBest(() => true)
          if (first && second) {
            pushPage({
              type: "pair",
              first: toMagazinePhoto(first),
              second: toMagazinePhoto(second),
              stagger: nextPrintPage % 2 === 1,
            })
            needed -= 1
            continue
          }
        }
        if (
          needed >= 2 &&
          getPrevWeight() !== "heavy" &&
          canUseLayout("full-bleed")
        ) {
          const photo = pool.takeBest(
            (p) => isPortraitShape(p.shape),
            () => true,
          )
          if (photo) {
            pushPage({
              type: "full-bleed",
              photo: toMagazinePhoto(photo),
              ...(photo.place ? { title: photo.place } : {}),
            })
            needed -= 1
            continue
          }
        }
        if (canUseLayout("bordered")) {
          const photo = pool.takeBest(() => true)
          if (photo) {
            pushPage({ type: "bordered", photo: toMagazinePhoto(photo) })
            needed -= 1
            continue
          }
        }
        if (getPrevPage()?.type !== "framed") {
          const photo = pool.takeBest(() => true)
          if (photo) {
            pushPage({ type: "framed", photo: toMagazinePhoto(photo) })
            needed -= 1
            continue
          }
        }
        if (getPrevPage()?.type !== "bordered") {
          const photo = pool.takeBest(() => true)
          if (photo) {
            pushPage({ type: "bordered", photo: toMagazinePhoto(photo) })
            needed -= 1
            continue
          }
        }
        break
      }

      if (
        needed > 0 &&
        !colophonIncluded &&
        brief.credits &&
        brief.credits.length > 0 &&
        canUseLayout("colophon")
      ) {
        colophonIncluded = true
      }
    }

    if (colophonIncluded && brief.credits && brief.credits.length > 0) {
      pushPage({
        type: "colophon",
        credits: brief.credits,
      })
    }

    const finalProjected = getTotalPrintPages(
      backCoverPage ? [...pages, backCoverPage] : pages,
    )
    if (
      (shouldBalanceMultipleOf4 || finalProjected >= 8) &&
      finalProjected % 4 !== 0
    ) {
      const padCount = (4 - (finalProjected % 4)) % 4
      for (let i = 0; i < padCount; i += 1) {
        pushPage({ type: "blank" })
      }
    }
  } else {
    if (shouldIncludeColophon) {
      pushPage({
        type: "colophon",
        credits:
          hasRealCredits && brief.credits
            ? brief.credits
            : [
                { label: "Photos", value: "[Draft: Photographer name]" },
                { label: "Words & Design", value: "[Draft: Author / Studio]" },
              ],
      })
    }

    const finalProjected = getTotalPrintPages(
      backCoverPage ? [...pages, backCoverPage] : pages,
    )
    if (finalProjected % 4 !== 0) {
      const padCount = (4 - (finalProjected % 4)) % 4
      for (let i = 0; i < padCount; i += 1) {
        pushPage({ type: "blank" })
      }
    }
  }

  if (backCoverPage) {
    pushPage(backCoverPage)
  }

  return {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: brief.slug,
    magazineTitle: brief.magazineTitle,
    issue: brief.issue,
    tripTitle: brief.tripTitle,
    date: brief.date,
    theme: brief.theme,
    pages,
  }
}
