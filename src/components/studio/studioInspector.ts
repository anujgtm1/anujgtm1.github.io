import type {
  MagazineIssue,
  MagazinePage,
  MagazinePageType,
  MagazinePhoto,
  StudioPhotoEntry,
  StudioTripBrief,
} from "../../types/magazine"
import { assertNever } from "../../lib/magazine"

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
): readonly MagazinePhoto[] {
  const active = photos.filter((p) => !p.tags.includes("skip"))
  const pool = active.length > 0 ? active : photos
  const fallback: MagazinePhoto = {
    src: "",
    alt: "Placeholder frame",
    x: 50,
    y: 50,
  }
  const result: MagazinePhoto[] = []
  for (let i = 0; i < count; i += 1) {
    const item = pool[i % Math.max(1, pool.length)]
    result.push(item ? studioEntryToMagazinePhoto(item) : fallback)
  }
  return result
}

export function createDefaultPageForType(
  type: MagazinePageType,
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
): MagazinePage {
  const sample = (n: number) => pickPhotos(photos, n)

  switch (type) {
    case "cover":
      return { type: "cover", photo: sample(1)[0], tagline: brief.summary }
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
        photo: sample(1)[0],
      }
    case "spread":
      return { type: "spread", photo: sample(1)[0], title: brief.city }
    case "full-bleed":
      return { type: "full-bleed", photo: sample(1)[0] }
    case "opener":
      return {
        type: "opener",
        photo: sample(1)[0],
        title: brief.city,
        number: "02",
      }
    case "hero": {
      const p = sample(3)
      return { type: "hero", main: p[0], photos: [p[1], p[2]] }
    }
    case "hero-side": {
      const p = sample(3)
      return { type: "hero-side", main: p[0], photos: [p[1], p[2]] }
    }
    case "mosaic":
      return { type: "mosaic", photos: sample(5) }
    case "photo-grid":
      return { type: "photo-grid", photos: sample(4), cols: 2 }
    case "framed":
      return { type: "framed", photo: sample(1)[0] }
    case "duo": {
      const p = sample(2)
      return { type: "duo", first: p[0], second: p[1] }
    }
    case "field-notes": {
      const p = sample(2)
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
      const p = sample(4)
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
      return { type: "back-cover", photo: sample(1)[0] }
    case "blank":
      return { type: "blank" }
    case "strips":
      return { type: "strips", photos: sample(3) }
    case "bands":
      return { type: "bands", photos: sample(2), sizes: [3, 2] }
    case "tiles":
      return { type: "tiles", photos: sample(4), cols: 2 }
    case "inset": {
      const p = sample(2)
      return { type: "inset", main: p[0], small: p[1], at: "bottom-right" }
    }
    case "bordered":
      return { type: "bordered", photo: sample(1)[0] }
    case "pair": {
      const p = sample(2)
      return { type: "pair", first: p[0], second: p[1] }
    }
    case "scrapbook":
      return { type: "scrapbook", photos: sample(4) }
    case "justified":
      return { type: "justified", photos: sample(4) }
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

function updatePhotoIfMatching(
  photo: MagazinePhoto,
  entry: StudioPhotoEntry,
): MagazinePhoto {
  const targetUrl = entry.previewUrl || entry.filename
  if (photo.src !== targetUrl && photo.src !== entry.filename) {
    return photo
  }
  return {
    ...photo,
    x: Math.round(entry.focalPoint.x),
    y: Math.round(entry.focalPoint.y),
    ...(entry.caption ? { caption: entry.caption } : {}),
  }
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
