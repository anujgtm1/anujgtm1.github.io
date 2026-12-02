import type {
  LayoutCategory,
  MagazineIssue,
  MagazinePage,
  MagazinePageType,
  MagazinePhoto,
  PhotoShape,
  StudioPhotoEntry,
  StudioTripBrief,
} from "../../types/magazine.ts"
import {
  assertNever,
  computePageSlots,
  createPlaceholderPhoto,
  getLayoutDefinition,
  isPlaceholderPhoto,
} from "../../lib/magazine/index.ts"

export const MAX_ISSUE_HISTORY = 40 as const

export type IssueHistory = {
  readonly past: readonly MagazineIssue[]
  readonly future: readonly MagazineIssue[]
}

export function createIssueHistory(): IssueHistory {
  return { past: [], future: [] }
}

export function pushIssueHistory(
  history: IssueHistory,
  snapshot: MagazineIssue,
  maxEntries: number = MAX_ISSUE_HISTORY,
): IssueHistory {
  const limit = Math.max(1, maxEntries)
  const nextPast = [...history.past, snapshot]
  const trimmedPast =
    nextPast.length > limit ? nextPast.slice(nextPast.length - limit) : nextPast
  return {
    past: trimmedPast,
    future: [],
  }
}

export function undoIssueHistory(
  history: IssueHistory,
  current: MagazineIssue,
  maxEntries: number = MAX_ISSUE_HISTORY,
): { readonly history: IssueHistory; readonly issue: MagazineIssue } | null {
  if (history.past.length === 0) return null
  const limit = Math.max(1, maxEntries)
  const previous = history.past[history.past.length - 1]
  const nextPast = history.past.slice(0, -1)
  const nextFuture = [current, ...history.future].slice(0, limit)
  return {
    history: { past: nextPast, future: nextFuture },
    issue: previous,
  }
}

export function redoIssueHistory(
  history: IssueHistory,
  current: MagazineIssue,
  maxEntries: number = MAX_ISSUE_HISTORY,
): { readonly history: IssueHistory; readonly issue: MagazineIssue } | null {
  if (history.future.length === 0) return null
  const limit = Math.max(1, maxEntries)
  const next = history.future[0]
  const nextFuture = history.future.slice(1)
  const nextPast = [...history.past, current]
  const trimmedPast =
    nextPast.length > limit ? nextPast.slice(nextPast.length - limit) : nextPast
  return {
    history: { past: trimmedPast, future: nextFuture },
    issue: next,
  }
}

export function extractNormalizedPhotoFilename(src: string): string | null {
  const trimmed = src.trim()
  if (!trimmed) return null
  if (
    trimmed.startsWith("/__studio/api/") ||
    trimmed.includes("?file=") ||
    trimmed.includes("&file=")
  ) {
    try {
      const url = new URL(trimmed, "http://localhost")
      const file = url.searchParams.get("file")?.trim()
      if (file) {
        const slashIdx = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"))
        return slashIdx >= 0 ? file.slice(slashIdx + 1) : file
      }
    } catch {
      // Fall back to basename parsing
    }
  }
  const withoutQuery = trimmed.split("?")[0]?.split("#")[0] ?? trimmed
  const slashIdx = Math.max(
    withoutQuery.lastIndexOf("/"),
    withoutQuery.lastIndexOf("\\"),
  )
  const base = slashIdx >= 0 ? withoutQuery.slice(slashIdx + 1) : withoutQuery
  return base.length > 0 ? base : null
}

export function withPhotoUrlVersion(src: string, mtimeMs: number): string {
  if (!src.startsWith("/__studio/api/")) return src
  try {
    const url = new URL(src, "http://localhost")
    url.searchParams.set("v", String(Math.round(mtimeMs)))
    return `${url.pathname}${url.search}`
  } catch {
    return src
  }
}

export const ADDABLE_PAGE_TYPES: readonly MagazinePageType[] = [
  "full-bleed",
  "framed",
  "bordered",
  "duo",
  "pair",
  "hero",
  "hero-side",
  "mosaic",
  "photo-grid",
  "strips",
  "bands",
  "tiles",
  "inset",
  "scrapbook",
  "justified",
  "spread",
  "opener",
  "story",
  "field-notes",
  "glance",
  "route",
  "best-worst",
  "loved",
  "quote",
  "contents",
  "colophon",
  "blank",
  "cover",
  "back-cover",
] as const

export const INTERIOR_CYCLE_PAGE_TYPES: readonly MagazinePageType[] = [
  "full-bleed",
  "framed",
  "bordered",
  "duo",
  "pair",
  "hero",
  "hero-side",
  "mosaic",
  "photo-grid",
  "strips",
  "bands",
  "tiles",
  "inset",
  "scrapbook",
  "justified",
  "spread",
  "opener",
  "story",
  "field-notes",
  "glance",
  "route",
  "best-worst",
  "loved",
  "quote",
  "contents",
  "colophon",
] as const

const LAYOUT_SLOT_COUNT_LABEL: Readonly<Record<MagazinePageType, string>> = {
  cover: "1p",
  contents: "0–1p",
  story: "1p",
  spread: "2 pages",
  "full-bleed": "1p",
  opener: "1p",
  hero: "3–4p",
  "hero-side": "3–4p",
  mosaic: "5p",
  "photo-grid": "4p",
  framed: "1p",
  duo: "2p",
  "field-notes": "2–4p",
  "best-worst": "0–3p",
  loved: "4–6p",
  glance: "0–1p",
  route: "0–1p",
  quote: "0–1p",
  colophon: "0–1p",
  "back-cover": "1p",
  blank: "0p",
  strips: "2–4p",
  bands: "2–3p",
  tiles: "4–9p",
  inset: "2p",
  bordered: "1p",
  pair: "2p",
  scrapbook: "3–5p",
  justified: "4–9p",
}

export function getLayoutPickerBadge(type: MagazinePageType): string {
  const def = getLayoutDefinition(type)
  const slotLabel = LAYOUT_SLOT_COUNT_LABEL[type]
  return def.pageSpan === 2 ? slotLabel : `${def.weight} · ${slotLabel}`
}

export function filterLayoutPickerTypes(
  category: "all" | LayoutCategory,
  query: string,
): readonly MagazinePageType[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)

  return ADDABLE_PAGE_TYPES.filter((type) => {
    const def = getLayoutDefinition(type)
    if (category !== "all" && def.category !== category) {
      return false
    }
    if (tokens.length === 0) {
      return true
    }
    const haystack = `${def.label} ${def.type} ${def.weight} ${def.category} ${def.description}`.toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}

export function studioEntryToMagazinePhoto(entry: StudioPhotoEntry): MagazinePhoto {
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

function pickPhotos(
  photos: readonly StudioPhotoEntry[],
  count: number,
  label = "Photo slot",
  shape: PhotoShape = "landscape",
): readonly MagazinePhoto[] {
  const active = photos.filter((p) => !p.tags.includes("skip"))
  const pool = active.length > 0 ? active : photos
  const result: MagazinePhoto[] = []
  for (let i = 0; i < count; i += 1) {
    const item = pool[i % Math.max(1, pool.length)]
    if (item) {
      result.push(studioEntryToMagazinePhoto(item))
    } else {
      const slotLabel = count > 1 ? `${label} ${i + 1}` : label
      result.push(createPlaceholderPhoto(slotLabel, shape))
    }
  }
  return result
}

export function createDefaultPageForType(
  type: MagazinePageType,
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
): MagazinePage {
  const sample = (
    n: number,
    label = "Photo slot",
    shape: PhotoShape = "landscape",
  ) => pickPhotos(photos, n, label, shape)

  switch (type) {
    case "cover":
      return {
        type: "cover",
        photo: sample(1, "Cover photo", "portrait")[0],
        tagline: brief.summary,
      }
    case "contents":
      return { type: "contents", entries: "auto", intro: brief.summary }
    case "story":
      return {
        type: "story",
        title: brief.aboutTrip?.title ?? "Field story",
        kicker: "Story",
        body:
          brief.aboutTrip?.body ||
          "Add your narrative here in the page inspector.",
        photo: sample(1, "Story header photo", "landscape")[0],
      }
    case "spread":
      return {
        type: "spread",
        photo: sample(1, "Double-page spread photo", "panorama")[0],
        title: brief.city,
      }
    case "full-bleed":
      return {
        type: "full-bleed",
        photo: sample(1, "Full-bleed photo", "portrait")[0],
      }
    case "opener":
      return {
        type: "opener",
        photo: sample(1, "Chapter opener photo", "portrait")[0],
        title: brief.city,
        number: "02",
      }
    case "hero": {
      const main = sample(1, "Hero main photo", "landscape")[0]
      const detail = sample(2, "Hero detail", "portrait")
      return { type: "hero", main, photos: [detail[0], detail[1]] }
    }
    case "hero-side": {
      const main = sample(1, "Hero side photo", "portrait")[0]
      const detail = sample(2, "Hero side detail", "landscape")
      return { type: "hero-side", main, photos: [detail[0], detail[1]] }
    }
    case "mosaic":
      return { type: "mosaic", photos: sample(5, "Mosaic frame", "landscape") }
    case "photo-grid":
      return {
        type: "photo-grid",
        photos: sample(4, "Grid frame", "square"),
        cols: 2,
      }
    case "framed":
      return { type: "framed", photo: sample(1, "Framed photo", "landscape")[0] }
    case "duo": {
      const p = sample(2, "Duo frame", "portrait")
      return { type: "duo", first: p[0], second: p[1] }
    }
    case "field-notes": {
      const p = sample(2, "Field note photo", "landscape")
      return {
        type: "field-notes",
        title: "Field notes",
        items: p.map((ph, idx) => ({
          photo: ph,
          title: `Note ${idx + 1}`,
          text: ph.caption ?? "Observed along the route.",
        })),
      }
    }
    case "best-worst":
      return {
        type: "best-worst",
        people:
          brief.bestWorst && brief.bestWorst.length > 0
            ? brief.bestWorst.map((b) => ({
                name: b.name,
                best: b.best,
                worst: b.worst,
              }))
            : [{ name: "Traveler", best: "First evening walk", worst: "Early flight" }],
      }
    case "loved": {
      const p = sample(4, "Favorite item photo", "square")
      return {
        type: "loved",
        items: p.map((ph, idx) => ({
          photo: ph,
          name: brief.thingsWeLoved?.[idx]?.name ?? `Favorite ${idx + 1}`,
          ...(brief.thingsWeLoved?.[idx]?.note
            ? { note: brief.thingsWeLoved[idx].note }
            : {}),
        })),
      }
    }
    case "glance":
      return {
        type: "glance",
        facts:
          brief.numbers.length > 0
            ? brief.numbers
            : [{ value: "1", label: "journey" }],
        ...(brief.routeStops.length > 1
          ? { route: brief.routeStops.map((s) => s.place).join(" → ") }
          : {}),
      }
    case "route":
      return {
        type: "route",
        stops:
          brief.routeStops.length > 0
            ? brief.routeStops
            : [{ place: brief.city, when: brief.date }],
      }
    case "quote":
      return {
        type: "quote",
        body: brief.quote?.body || "Just one more street.",
        ...(brief.quote?.by ? { by: brief.quote.by } : {}),
      }
    case "colophon":
      return {
        type: "colophon",
        credits:
          brief.credits && brief.credits.length > 0
            ? brief.credits
            : [{ label: "Edition", value: `${brief.magazineTitle} ${brief.issue}` }],
      }
    case "back-cover":
      return {
        type: "back-cover",
        photo: sample(1, "Back cover photo", "portrait")[0],
      }
    case "blank":
      return { type: "blank" }
    case "strips":
      return { type: "strips", photos: sample(3, "Vertical strip", "tall") }
    case "bands":
      return { type: "bands", photos: sample(2, "Horizontal band", "panorama"), sizes: [3, 2] }
    case "tiles":
      return { type: "tiles", photos: sample(4, "Tile frame", "square"), cols: 2 }
    case "inset": {
      const main = sample(1, "Background photo", "portrait")[0]
      const small = sample(1, "Inset detail", "landscape")[0]
      return { type: "inset", main, small, at: "bottom-right" }
    }
    case "bordered":
      return { type: "bordered", photo: sample(1, "Bordered photo", "portrait")[0] }
    case "pair": {
      const p = sample(2, "Pair print", "portrait")
      return { type: "pair", first: p[0], second: p[1] }
    }
    case "scrapbook":
      return { type: "scrapbook", photos: sample(4, "Scrapbook print", "landscape") }
    case "justified":
      return { type: "justified", photos: sample(4, "Justified frame", "landscape") }
    default:
      return assertNever(type, "Unhandled page type in createDefaultPageForType")
  }
}

export type EditablePhotoSlot = {
  readonly key: string
  readonly label: string
  readonly photo: MagazinePhoto
}

export function getEditablePhotoSlots(
  page: MagazinePage,
): readonly EditablePhotoSlot[] {
  switch (page.type) {
    case "cover":
    case "spread":
    case "full-bleed":
    case "opener":
    case "framed":
    case "back-cover":
    case "bordered":
      return [{ key: "photo", label: "Photo", photo: page.photo }]
    case "contents":
    case "story":
    case "glance":
    case "quote":
    case "colophon":
      return page.photo
        ? [{ key: "photo", label: "Photo", photo: page.photo }]
        : []
    case "route":
      return page.map
        ? [{ key: "map", label: "Route map photo", photo: page.map }]
        : []
    case "hero":
    case "hero-side":
      return [
        { key: "main", label: "Main photo", photo: page.main },
        ...page.photos.map((photo, idx) => ({
          key: `photos.${idx}`,
          label: `Detail ${idx + 1}`,
          photo,
        })),
      ]
    case "mosaic":
    case "photo-grid":
    case "strips":
    case "bands":
    case "tiles":
    case "scrapbook":
    case "justified":
      return page.photos.map((photo, idx) => ({
        key: `photos.${idx}`,
        label: `Frame ${idx + 1}`,
        photo,
      }))
    case "duo":
    case "pair":
      return [
        { key: "first", label: "First photo", photo: page.first },
        { key: "second", label: "Second photo", photo: page.second },
      ]
    case "inset":
      return [
        { key: "main", label: "Background photo", photo: page.main },
        { key: "small", label: "Inset photo", photo: page.small },
      ]
    case "field-notes":
      return page.items.map((item, idx) => ({
        key: `items.${idx}`,
        label: item.title ?? `Note ${idx + 1}`,
        photo: item.photo,
      }))
    case "best-worst": {
      const slots: EditablePhotoSlot[] = []
      if (page.photo) {
        slots.push({ key: "photo", label: "Header band", photo: page.photo })
      }
      page.people.forEach((person, idx) => {
        if (person.photo) {
          slots.push({
            key: `people.${idx}`,
            label: `${person.name} portrait`,
            photo: person.photo,
          })
        }
      })
      return slots
    }
    case "loved":
      return page.items.map((item, idx) => ({
        key: `items.${idx}`,
        label: item.name,
        photo: item.photo,
      }))
    case "blank":
      return []
    default:
      return assertNever(page, "Unhandled page type in getEditablePhotoSlots")
  }
}

export function replacePhotoSlotOnPage(
  page: MagazinePage,
  slotKey: string,
  nextPhoto: MagazinePhoto,
): MagazinePage {
  switch (page.type) {
    case "cover":
    case "spread":
    case "full-bleed":
    case "opener":
    case "framed":
    case "back-cover":
    case "bordered":
      return slotKey === "photo" ? { ...page, photo: nextPhoto } : page
    case "contents":
    case "story":
    case "glance":
    case "quote":
    case "colophon":
      return slotKey === "photo" ? { ...page, photo: nextPhoto } : page
    case "route":
      return slotKey === "map" ? { ...page, map: nextPhoto } : page
    case "hero":
    case "hero-side": {
      if (slotKey === "main") return { ...page, main: nextPhoto }
      if (slotKey.startsWith("photos.")) {
        const idx = Number.parseInt(slotKey.slice(7), 10)
        return {
          ...page,
          photos: page.photos.map((p, i) => (i === idx ? nextPhoto : p)),
        }
      }
      return page
    }
    case "mosaic":
    case "photo-grid":
    case "strips":
    case "bands":
    case "tiles":
    case "scrapbook":
    case "justified": {
      if (slotKey.startsWith("photos.")) {
        const idx = Number.parseInt(slotKey.slice(7), 10)
        return {
          ...page,
          photos: page.photos.map((p, i) => (i === idx ? nextPhoto : p)),
        }
      }
      return page
    }
    case "duo":
    case "pair":
      if (slotKey === "first") return { ...page, first: nextPhoto }
      if (slotKey === "second") return { ...page, second: nextPhoto }
      return page
    case "inset":
      if (slotKey === "main") return { ...page, main: nextPhoto }
      if (slotKey === "small") return { ...page, small: nextPhoto }
      return page
    case "field-notes": {
      if (slotKey.startsWith("items.")) {
        const idx = Number.parseInt(slotKey.slice(6), 10)
        return {
          ...page,
          items: page.items.map((item, i) =>
            i === idx ? { ...item, photo: nextPhoto } : item,
          ),
        }
      }
      return page
    }
    case "best-worst": {
      if (slotKey === "photo") return { ...page, photo: nextPhoto }
      if (slotKey.startsWith("people.")) {
        const idx = Number.parseInt(slotKey.slice(7), 10)
        return {
          ...page,
          people: page.people.map((person, i) =>
            i === idx ? { ...person, photo: nextPhoto } : person,
          ),
        }
      }
      return page
    }
    case "loved": {
      if (slotKey.startsWith("items.")) {
        const idx = Number.parseInt(slotKey.slice(6), 10)
        return {
          ...page,
          items: page.items.map((item, i) =>
            i === idx ? { ...item, photo: nextPhoto } : item,
          ),
        }
      }
      return page
    }
    case "blank":
      return page
    default:
      return assertNever(page, "Unhandled page type in replacePhotoSlotOnPage")
  }
}

function withPhotoCaption(photo: MagazinePhoto, caption: string): MagazinePhoto {
  if (caption.length === 0) {
    return {
      src: photo.src,
      alt: photo.alt,
      ...(photo.x !== undefined ? { x: photo.x } : {}),
      ...(photo.y !== undefined ? { y: photo.y } : {}),
      ...(photo.camera !== undefined ? { camera: photo.camera } : {}),
      ...(photo.taken !== undefined ? { taken: photo.taken } : {}),
      ...(photo.location !== undefined ? { location: photo.location } : {}),
      ...(photo.width !== undefined ? { width: photo.width } : {}),
      ...(photo.height !== undefined ? { height: photo.height } : {}),
      ...(photo.isPlaceholder !== undefined
        ? { isPlaceholder: photo.isPlaceholder }
        : {}),
      ...(photo.placeholderLabel !== undefined
        ? { placeholderLabel: photo.placeholderLabel }
        : {}),
      ...(photo.placeholderShape !== undefined
        ? { placeholderShape: photo.placeholderShape }
        : {}),
    }
  }
  return { ...photo, caption }
}

export function updatePhotoSlotCaption(
  page: MagazinePage,
  slotKey: string,
  caption: string,
): MagazinePage {
  const slot = getEditablePhotoSlots(page).find((entry) => entry.key === slotKey)
  if (!slot) return page
  return replacePhotoSlotOnPage(
    page,
    slotKey,
    withPhotoCaption(slot.photo, caption),
  )
}

function updatePhotoIfMatching(
  photo: MagazinePhoto,
  entry: StudioPhotoEntry,
): MagazinePhoto {
  const targetUrl = entry.previewUrl || entry.filename
  const photoFilename = extractNormalizedPhotoFilename(photo.src)
  if (
    photo.src !== targetUrl &&
    photo.src !== entry.filename &&
    photoFilename !== entry.filename
  ) {
    return photo
  }
  return {
    ...photo,
    ...(photo.src.startsWith("/__studio/api/") ? { src: targetUrl } : {}),
    x: Math.round(entry.focalPoint.x),
    y: Math.round(entry.focalPoint.y),
    ...(entry.caption ? { caption: entry.caption } : {}),
  }
}

export function refreshPhotoVersionInIssue(
  issue: MagazineIssue,
  filename: string,
  mtimeMs: number,
): MagazineIssue {
  const update = (photo: MagazinePhoto): MagazinePhoto => {
    if (extractNormalizedPhotoFilename(photo.src) !== filename) {
      return photo
    }
    const nextSrc = withPhotoUrlVersion(photo.src, mtimeMs)
    return nextSrc === photo.src ? photo : { ...photo, src: nextSrc }
  }
  const pages = issue.pages.map((page): MagazinePage => {
    switch (page.type) {
      case "cover":
      case "spread":
      case "full-bleed":
      case "opener":
      case "framed":
      case "back-cover":
      case "bordered":
        return { ...page, photo: update(page.photo) }
      case "contents":
      case "story":
      case "glance":
      case "quote":
      case "colophon":
        return page.photo ? { ...page, photo: update(page.photo) } : page
      case "route":
        return page.map ? { ...page, map: update(page.map) } : page
      case "hero":
      case "hero-side":
        return {
          ...page,
          main: update(page.main),
          photos: page.photos.map(update),
        }
      case "mosaic":
      case "photo-grid":
      case "strips":
      case "bands":
      case "tiles":
      case "scrapbook":
      case "justified":
        return { ...page, photos: page.photos.map(update) }
      case "duo":
      case "pair":
        return { ...page, first: update(page.first), second: update(page.second) }
      case "inset":
        return { ...page, main: update(page.main), small: update(page.small) }
      case "field-notes":
        return {
          ...page,
          items: page.items.map((item) => ({
            ...item,
            photo: update(item.photo),
          })),
        }
      case "best-worst":
        return {
          ...page,
          ...(page.photo ? { photo: update(page.photo) } : {}),
          people: page.people.map((person) =>
            person.photo ? { ...person, photo: update(person.photo) } : person,
          ),
        }
      case "loved":
        return {
          ...page,
          items: page.items.map((item) => ({
            ...item,
            photo: update(item.photo),
          })),
        }
      case "blank":
        return page
      default:
        return assertNever(
          page,
          "Unhandled page type in refreshPhotoVersionInIssue",
        )
    }
  })
  return { ...issue, pages }
}

export function buildPhotoUsageMap(
  issue: MagazineIssue | null,
): ReadonlyMap<string, readonly number[]> {
  if (!issue) return new Map()
  const slots = computePageSlots(issue.pages)
  const usage = new Map<string, Set<number>>()

  for (let i = 0; i < issue.pages.length; i += 1) {
    const page = issue.pages[i]
    const printPage = slots[i]?.startPage ?? i + 1
    const photoSlots = getEditablePhotoSlots(page)
    for (const slot of photoSlots) {
      const filename = extractNormalizedPhotoFilename(slot.photo.src)
      if (!filename) continue
      let pagesSet = usage.get(filename)
      if (!pagesSet) {
        pagesSet = new Set<number>()
        usage.set(filename, pagesSet)
      }
      pagesSet.add(printPage)
    }
  }

  const result = new Map<string, readonly number[]>()
  for (const [filename, pagesSet] of usage) {
    result.set(
      filename,
      [...pagesSet].sort((a, b) => a - b),
    )
  }
  return result
}

function takePhotosForLayoutSwitch(
  existing: readonly MagazinePhoto[],
  count: number,
  photos: readonly StudioPhotoEntry[],
  label = "Photo slot",
  shape: PhotoShape = "landscape",
): readonly MagazinePhoto[] {
  const result: MagazinePhoto[] = existing.slice(0, count)
  if (result.length >= count) {
    return result
  }

  const usedFilenames = new Set<string>()
  for (const photo of result) {
    const name = extractNormalizedPhotoFilename(photo.src)
    if (name) usedFilenames.add(name)
  }

  const active = photos.filter((p) => !p.tags.includes("skip"))
  const unusedActive = active.filter((p) => !usedFilenames.has(p.filename))
  const fallbackPool = active.length > 0 ? active : photos

  for (const entry of unusedActive) {
    if (result.length >= count) break
    usedFilenames.add(entry.filename)
    result.push(studioEntryToMagazinePhoto(entry))
  }

  for (const entry of fallbackPool) {
    if (result.length >= count) break
    if (usedFilenames.has(entry.filename)) continue
    usedFilenames.add(entry.filename)
    result.push(studioEntryToMagazinePhoto(entry))
  }

  let cycleIdx = 0
  while (result.length < count) {
    const entry = fallbackPool[cycleIdx % Math.max(1, fallbackPool.length)]
    if (entry) {
      result.push(studioEntryToMagazinePhoto(entry))
    } else {
      const slotLabel = count > 1 ? `${label} ${result.length + 1}` : label
      result.push(createPlaceholderPhoto(slotLabel, shape))
    }
    cycleIdx += 1
  }

  return result
}

export function switchPageLayout(
  page: MagazinePage,
  targetType: MagazinePageType,
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
): MagazinePage {
  if (page.type === targetType) return page

  const existingPhotos = getEditablePhotoSlots(page)
    .map((slot) => slot.photo)
    .filter((photo) => !isPlaceholderPhoto(photo))

  const title =
    "title" in page && typeof page.title === "string" && page.title.trim()
      ? page.title
      : undefined
  const kicker =
    "kicker" in page && typeof page.kicker === "string" && page.kicker.trim()
      ? page.kicker
      : undefined
  const body =
    "body" in page && typeof page.body === "string" && page.body.trim()
      ? page.body
      : undefined
  const caption =
    "caption" in page && typeof page.caption === "string" && page.caption.trim()
      ? page.caption
      : undefined
  const tagline =
    "tagline" in page && typeof page.tagline === "string" && page.tagline.trim()
      ? page.tagline
      : undefined

  const take = (
    count: number,
    label = "Photo slot",
    shape: PhotoShape = "landscape",
  ) => takePhotosForLayoutSwitch(existingPhotos, count, photos, label, shape)

  switch (targetType) {
    case "cover":
      return {
        type: "cover",
        photo: take(1, "Cover photo", "portrait")[0],
        ...(title ? { title } : {}),
        tagline: tagline ?? brief.summary,
      }
    case "contents":
      return {
        type: "contents",
        entries: "auto",
        ...(title ? { title } : {}),
        intro: body ?? brief.summary,
        ...(existingPhotos[0] ? { photo: existingPhotos[0] } : {}),
      }
    case "story":
      return {
        type: "story",
        title: title ?? brief.aboutTrip?.title ?? "Field story",
        kicker: kicker ?? "Story",
        body:
          body ??
          (brief.aboutTrip?.body?.trim()
            ? brief.aboutTrip.body
            : "Add your narrative here in the page inspector."),
        photo: take(1, "Story header photo", "landscape")[0],
      }
    case "spread":
      return {
        type: "spread",
        photo: take(1, "Double-page spread photo", "panorama")[0],
        ...(title ? { title } : {}),
        ...(caption ? { caption } : {}),
      }
    case "full-bleed":
      return {
        type: "full-bleed",
        photo: take(1, "Full-bleed photo", "portrait")[0],
        ...(title ? { title } : {}),
        ...(caption ? { caption } : {}),
      }
    case "opener":
      return {
        type: "opener",
        photo: take(1, "Chapter opener photo", "portrait")[0],
        title: title ?? (brief.city || "Chapter"),
        number: "02",
        ...(kicker ? { kicker } : {}),
      }
    case "hero": {
      const p = take(3, "Hero photo", "landscape")
      return {
        type: "hero",
        main: p[0],
        photos: [p[1], p[2]],
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
      }
    }
    case "hero-side": {
      const p = take(3, "Hero side photo", "portrait")
      return {
        type: "hero-side",
        main: p[0],
        photos: [p[1], p[2]],
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
      }
    }
    case "mosaic":
      return { type: "mosaic", photos: take(5, "Mosaic frame", "landscape") }
    case "photo-grid":
      return {
        type: "photo-grid",
        photos: take(Math.max(4, Math.min(6, existingPhotos.length)), "Grid frame", "square"),
        cols: 2,
        ...(title ? { title } : {}),
        ...(kicker ? { kicker } : {}),
      }
    case "framed":
      return {
        type: "framed",
        photo: take(1, "Framed photo", "landscape")[0],
        ...(title ? { title } : {}),
        ...(kicker ? { kicker } : {}),
        ...(caption ? { caption } : {}),
      }
    case "duo": {
      const p = take(2, "Duo frame", "portrait")
      return {
        type: "duo",
        first: p[0],
        second: p[1],
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
      }
    }
    case "field-notes": {
      const p = take(Math.max(2, existingPhotos.length), "Field note photo", "landscape")
      return {
        type: "field-notes",
        title: title ?? "Field notes",
        ...(kicker ? { kicker } : {}),
        items: p.map((ph, idx) => ({
          photo: ph,
          title: `Note ${idx + 1}`,
          text: ph.caption ?? "Observed along the route.",
        })),
      }
    }
    case "best-worst":
      return {
        type: "best-worst",
        ...(title ? { title } : {}),
        ...(kicker ? { kicker } : {}),
        ...(existingPhotos[0] ? { photo: existingPhotos[0] } : {}),
        people:
          brief.bestWorst && brief.bestWorst.length > 0
            ? brief.bestWorst.map((b) => ({
                name: b.name,
                best: b.best,
                worst: b.worst,
              }))
            : [
                {
                  name: "Traveler",
                  best: "First evening walk",
                  worst: "Early flight",
                },
              ],
      }
    case "loved": {
      const p = take(Math.max(4, existingPhotos.length), "Favorite item photo", "square")
      return {
        type: "loved",
        ...(title ? { title } : {}),
        ...(kicker ? { kicker } : {}),
        items: p.map((ph, idx) => ({
          photo: ph,
          name: brief.thingsWeLoved?.[idx]?.name ?? `Favorite ${idx + 1}`,
          ...(brief.thingsWeLoved?.[idx]?.note
            ? { note: brief.thingsWeLoved[idx].note }
            : {}),
        })),
      }
    }
    case "glance":
      return {
        type: "glance",
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
        ...(existingPhotos[0] ? { photo: existingPhotos[0] } : {}),
        facts:
          brief.numbers.length > 0
            ? brief.numbers
            : [{ value: "1", label: "journey" }],
        ...(brief.routeStops.length > 1
          ? { route: brief.routeStops.map((s) => s.place).join(" → ") }
          : {}),
      }
    case "route":
      return {
        type: "route",
        ...(title ? { title } : {}),
        ...(kicker ? { kicker } : {}),
        ...(body ? { body } : {}),
        ...(existingPhotos[0] ? { map: existingPhotos[0] } : {}),
        stops:
          brief.routeStops.length > 0
            ? brief.routeStops
            : [{ place: brief.city, when: brief.date }],
      }
    case "quote":
      return {
        type: "quote",
        body:
          body ??
          (brief.quote?.body?.trim()
            ? brief.quote.body
            : "Just one more street."),
        ...(brief.quote?.by ? { by: brief.quote.by } : {}),
        ...(existingPhotos[0] ? { photo: existingPhotos[0] } : {}),
      }
    case "colophon":
      return {
        type: "colophon",
        ...(title ? { title } : {}),
        ...(body ? { body } : {}),
        ...(existingPhotos[0] ? { photo: existingPhotos[0] } : {}),
        credits:
          brief.credits && brief.credits.length > 0
            ? brief.credits
            : [
                {
                  label: "Edition",
                  value: `${brief.magazineTitle} ${brief.issue}`,
                },
              ],
      }
    case "back-cover":
      return {
        type: "back-cover",
        photo: take(1, "Back cover photo", "portrait")[0],
        ...(body ? { body } : {}),
      }
    case "blank":
      return { type: "blank" }
    case "strips":
      return { type: "strips", photos: take(3, "Vertical strip", "tall") }
    case "bands":
      return { type: "bands", photos: take(2, "Horizontal band", "panorama"), sizes: [3, 2] }
    case "tiles":
      return { type: "tiles", photos: take(4, "Tile frame", "square"), cols: 2 }
    case "inset": {
      const p = take(2, "Inset photo", "portrait")
      return { type: "inset", main: p[0], small: p[1], at: "bottom-right" }
    }
    case "bordered":
      return { type: "bordered", photo: take(1, "Bordered photo", "portrait")[0] }
    case "pair": {
      const p = take(2, "Pair print", "portrait")
      return { type: "pair", first: p[0], second: p[1] }
    }
    case "scrapbook":
      return { type: "scrapbook", photos: take(4, "Scrapbook print", "landscape") }
    case "justified":
      return { type: "justified", photos: take(4, "Justified frame", "landscape") }
    default:
      return assertNever(
        targetType,
        "Unhandled page type in switchPageLayout",
      )
  }
}

export function cyclePageLayout(
  page: MagazinePage,
  direction: "prev" | "next",
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
): MagazinePage {
  if (page.type === "cover" || page.type === "back-cover") {
    return page
  }
  const idx = INTERIOR_CYCLE_PAGE_TYPES.indexOf(page.type)
  let targetType: MagazinePageType
  if (idx < 0) {
    targetType =
      direction === "next"
        ? INTERIOR_CYCLE_PAGE_TYPES[0]
        : INTERIOR_CYCLE_PAGE_TYPES[INTERIOR_CYCLE_PAGE_TYPES.length - 1]
  } else {
    const nextIdx =
      direction === "next"
        ? (idx + 1) % INTERIOR_CYCLE_PAGE_TYPES.length
        : (idx - 1 + INTERIOR_CYCLE_PAGE_TYPES.length) %
          INTERIOR_CYCLE_PAGE_TYPES.length
    targetType = INTERIOR_CYCLE_PAGE_TYPES[nextIdx]
  }
  return switchPageLayout(page, targetType, photos, brief)
}

export function syncPhotoEditsIntoIssue(
  issue: MagazineIssue,
  entry: StudioPhotoEntry,
): MagazineIssue {
  const update = (photo: MagazinePhoto) => updatePhotoIfMatching(photo, entry)
  const pages = issue.pages.map((page): MagazinePage => {
    switch (page.type) {
      case "cover":
      case "spread":
      case "full-bleed":
      case "opener":
      case "framed":
      case "back-cover":
      case "bordered":
        return { ...page, photo: update(page.photo) }
      case "contents":
      case "story":
      case "glance":
      case "quote":
      case "colophon":
        return page.photo ? { ...page, photo: update(page.photo) } : page
      case "route":
        return page.map ? { ...page, map: update(page.map) } : page
      case "hero":
      case "hero-side":
        return {
          ...page,
          main: update(page.main),
          photos: page.photos.map(update),
        }
      case "mosaic":
      case "photo-grid":
      case "strips":
      case "bands":
      case "tiles":
      case "scrapbook":
      case "justified":
        return { ...page, photos: page.photos.map(update) }
      case "duo":
      case "pair":
        return { ...page, first: update(page.first), second: update(page.second) }
      case "inset":
        return { ...page, main: update(page.main), small: update(page.small) }
      case "field-notes":
        return {
          ...page,
          items: page.items.map((item) => ({
            ...item,
            photo: update(item.photo),
          })),
        }
      case "best-worst":
        return {
          ...page,
          ...(page.photo ? { photo: update(page.photo) } : {}),
          people: page.people.map((person) =>
            person.photo ? { ...person, photo: update(person.photo) } : person,
          ),
        }
      case "loved":
        return {
          ...page,
          items: page.items.map((item) => ({
            ...item,
            photo: update(item.photo),
          })),
        }
      case "blank":
        return page
      default:
        return assertNever(page, "Unhandled page type in syncPhotoEditsIntoIssue")
    }
  })

  return { ...issue, pages }
}

export type EditableTextField = "title" | "kicker" | "tagline" | "caption" | "body"

export function updatePageTextField(
  page: MagazinePage,
  field: EditableTextField,
  value: string,
): MagazinePage {
  switch (page.type) {
    case "cover":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "tagline") return { ...page, tagline: value || undefined }
      return page
    case "contents":
      if (field === "title") return { ...page, title: value || undefined }
      return page
    case "story":
      if (field === "title") return { ...page, title: value || "Untitled story" }
      if (field === "kicker") return { ...page, kicker: value || undefined }
      if (field === "body") return { ...page, body: value || " " }
      return page
    case "spread":
    case "full-bleed":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "caption") return { ...page, caption: value || undefined }
      return page
    case "opener":
      if (field === "title") return { ...page, title: value || "Chapter" }
      if (field === "kicker") return { ...page, kicker: value || undefined }
      return page
    case "hero":
    case "hero-side":
    case "duo":
    case "glance":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "body") return { ...page, body: value || undefined }
      return page
    case "photo-grid":
    case "field-notes":
    case "best-worst":
    case "loved":
    case "route":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "kicker") return { ...page, kicker: value || undefined }
      if (field === "body" && page.type === "route") {
        return { ...page, body: value || undefined }
      }
      return page
    case "framed":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "kicker") return { ...page, kicker: value || undefined }
      if (field === "caption") return { ...page, caption: value || undefined }
      return page
    case "quote":
      if (field === "body") return { ...page, body: value || " " }
      return page
    case "colophon":
      if (field === "title") return { ...page, title: value || undefined }
      if (field === "body") return { ...page, body: value || undefined }
      return page
    case "back-cover":
      if (field === "body") return { ...page, body: value || undefined }
      return page
    case "mosaic":
    case "blank":
    case "strips":
    case "bands":
    case "tiles":
    case "inset":
    case "bordered":
    case "pair":
    case "scrapbook":
    case "justified":
      return page
    default:
      return assertNever(page, "Unhandled page type in updatePageTextField")
  }
}

export function buildStudioTypstPhotoMap(
  issue: MagazineIssue,
): Readonly<Record<string, string>> {
  const map: Record<string, string> = {}
  const usedNames = new Set<string>()
  for (const page of issue.pages) {
    for (const slot of getEditablePhotoSlots(page)) {
      if (isPlaceholderPhoto(slot.photo)) continue
      if (slot.photo.src in map) continue
      const filename = extractNormalizedPhotoFilename(slot.photo.src)
      if (!filename) continue
      let target = filename
      let counter = 2
      while (usedNames.has(target)) {
        const dotIdx = filename.lastIndexOf(".")
        target =
          dotIdx > 0
            ? `${filename.slice(0, dotIdx)}-${counter}${filename.slice(dotIdx)}`
            : `${filename}-${counter}`
        counter += 1
      }
      usedNames.add(target)
      map[slot.photo.src] = `photos/${target}`
    }
  }
  return map
}
