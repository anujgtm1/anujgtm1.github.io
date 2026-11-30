import type {
  MagazinePage,
  MagazinePageType,
  MagazinePhoto,
} from "../../types/magazine.ts"
import { assertNever, getPageSpan } from "./layouts.ts"

export type PageSlot = {
  readonly pageIndex: number
  readonly type: MagazinePageType
  readonly startPage: number
  readonly endPage: number
  readonly pageNumbers: readonly number[]
  readonly side: "recto" | "verso" | "spread"
  readonly isEvenStart: boolean
}

export type SpreadSlotRef = {
  readonly pageIndex: number
  readonly printPage: number
  readonly page: MagazinePage
}

export type SpreadView =
  | {
      readonly spreadIndex: number
      readonly kind: "cover-solo"
      readonly left: null
      readonly right: SpreadSlotRef
    }
  | {
      readonly spreadIndex: number
      readonly kind: "facing"
      readonly left: SpreadSlotRef
      readonly right: SpreadSlotRef
    }
  | {
      readonly spreadIndex: number
      readonly kind: "double-spread"
      readonly pageIndex: number
      readonly page: Extract<MagazinePage, { readonly type: "spread" }>
      readonly startPage: number
      readonly endPage: number
    }
  | {
      readonly spreadIndex: number
      readonly kind: "back-solo"
      readonly left: SpreadSlotRef
      readonly right: null
    }

export type SpreadLayoutPlan = {
  readonly spreads: readonly SpreadView[]
  readonly pageToSpread: Readonly<Record<number, number>>
  readonly totalPrintPages: number
}

export type TocPageType =
  | "story"
  | "opener"
  | "route"
  | "glance"
  | "best-worst"
  | "loved"
  | "field-notes"

export type MagazineTocEntry = {
  readonly pageNumber: number
  readonly pageIndex: number
  readonly spreadIndex: number
  readonly pageType: TocPageType
  readonly title: string
  readonly note?: string
}

export type ExtractedIssuePhoto = {
  readonly photoId: string
  readonly pageIndex: number
  readonly spreadIndex: number
  readonly printPage: number
  readonly slotIndex: number
  readonly pageType: MagazinePageType
  readonly photo: MagazinePhoto
}

export function computePageSlots(
  pages: readonly MagazinePage[],
): readonly PageSlot[] {
  const slots: PageSlot[] = []
  let currentPrintPage = 1

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex]
    const span = getPageSpan(page)
    const startPage = currentPrintPage
    const endPage = startPage + span - 1
    const pageNumbers =
      span === 2 ? [startPage, endPage] : [startPage]
    const side: PageSlot["side"] =
      span === 2
        ? "spread"
        : startPage % 2 === 1
          ? "recto"
          : "verso"

    slots.push({
      pageIndex,
      type: page.type,
      startPage,
      endPage,
      pageNumbers,
      side,
      isEvenStart: startPage % 2 === 0,
    })

    currentPrintPage += span
  }

  return slots
}

export function buildSpreadViews(
  pages: readonly MagazinePage[],
): SpreadLayoutPlan {
  const slots = computePageSlots(pages)
  const spreads: SpreadView[] = []
  const pageToSpread: Record<number, number> = {}
  let pendingLeft: SpreadSlotRef | null = null

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    const slot = slots[i]

    if (page.type === "spread") {
      if (pendingLeft !== null) {
        const flushIdx = spreads.length
        spreads.push({
          spreadIndex: flushIdx,
          kind: "back-solo",
          left: pendingLeft,
          right: null,
        })
        pageToSpread[pendingLeft.pageIndex] = flushIdx
        pendingLeft = null
      }
      const spreadIdx = spreads.length
      spreads.push({
        spreadIndex: spreadIdx,
        kind: "double-spread",
        pageIndex: i,
        page,
        startPage: slot.startPage,
        endPage: slot.endPage,
      })
      pageToSpread[i] = spreadIdx
      continue
    }

    const ref: SpreadSlotRef = {
      pageIndex: i,
      printPage: slot.startPage,
      page,
    }

    // Page 1 (first recto) sits solo on the right side.
    if (slot.startPage === 1) {
      const spreadIdx = spreads.length
      spreads.push({
        spreadIndex: spreadIdx,
        kind: "cover-solo",
        left: null,
        right: ref,
      })
      pageToSpread[i] = spreadIdx
      continue
    }

    if (slot.startPage % 2 === 0) {
      if (pendingLeft !== null) {
        const flushIdx = spreads.length
        spreads.push({
          spreadIndex: flushIdx,
          kind: "back-solo",
          left: pendingLeft,
          right: null,
        })
        pageToSpread[pendingLeft.pageIndex] = flushIdx
      }
      pendingLeft = ref
    } else if (pendingLeft !== null) {
      const spreadIdx = spreads.length
      spreads.push({
        spreadIndex: spreadIdx,
        kind: "facing",
        left: pendingLeft,
        right: ref,
      })
      pageToSpread[pendingLeft.pageIndex] = spreadIdx
      pageToSpread[i] = spreadIdx
      pendingLeft = null
    } else {
      // Odd page without a left partner (e.g., right after an odd-started spread)
      const spreadIdx = spreads.length
      spreads.push({
        spreadIndex: spreadIdx,
        kind: "cover-solo",
        left: null,
        right: ref,
      })
      pageToSpread[i] = spreadIdx
    }
  }

  if (pendingLeft !== null) {
    const spreadIdx = spreads.length
    spreads.push({
      spreadIndex: spreadIdx,
      kind: "back-solo",
      left: pendingLeft,
      right: null,
    })
    pageToSpread[pendingLeft.pageIndex] = spreadIdx
  }

  const lastSlot = slots[slots.length - 1]
  return {
    spreads,
    pageToSpread,
    totalPrintPages: lastSlot ? lastSlot.endPage : 0,
  }
}

export function buildTocEntries(
  pages: readonly MagazinePage[],
): readonly MagazineTocEntry[] {
  const slots = computePageSlots(pages)
  const { pageToSpread } = buildSpreadViews(pages)
  const entries: MagazineTocEntry[] = []

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    const pageNumber = slots[i].startPage
    const spreadIndex = pageToSpread[i] ?? 0

    switch (page.type) {
      case "story":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "story",
            title: page.title,
            note: page.kicker,
          })
        }
        break
      case "opener":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "opener",
            title: page.title,
            note: page.sub,
          })
        }
        break
      case "route":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "route",
            title: page.title ?? "The route",
            note: page.kicker ?? "Where we went",
          })
        }
        break
      case "glance":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "glance",
            title: page.title ?? "The trip at a glance",
            note: "By the numbers",
          })
        }
        break
      case "best-worst":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "best-worst",
            title: page.title ?? "The best & the worst",
            note: page.kicker ?? "Two of us, one trip",
          })
        }
        break
      case "loved":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "loved",
            title: page.title ?? "Things we loved",
            note: page.kicker,
          })
        }
        break
      case "field-notes":
        if (page.toc !== false) {
          entries.push({
            pageNumber,
            pageIndex: i,
            spreadIndex,
            pageType: "field-notes",
            title: page.title ?? "Field notes",
            note: page.kicker,
          })
        }
        break
      case "cover":
      case "contents":
      case "spread":
      case "full-bleed":
      case "hero":
      case "hero-side":
      case "mosaic":
      case "photo-grid":
      case "framed":
      case "duo":
      case "quote":
      case "colophon":
      case "back-cover":
      case "blank":
      case "strips":
      case "bands":
      case "tiles":
      case "inset":
      case "bordered":
      case "pair":
      case "scrapbook":
      case "justified":
        break
      default:
        assertNever(page, "Unhandled MagazinePage type in buildTocEntries")
    }
  }

  return entries
}

export function getPagePhotos(page: MagazinePage): readonly MagazinePhoto[] {
  switch (page.type) {
    case "cover":
    case "spread":
    case "full-bleed":
    case "opener":
    case "framed":
    case "back-cover":
    case "bordered":
      return [page.photo]
    case "contents":
    case "story":
    case "glance":
    case "quote":
    case "colophon":
      return page.photo ? [page.photo] : []
    case "route":
      return page.map ? [page.map] : []
    case "hero":
    case "hero-side":
      return [page.main, ...page.photos]
    case "mosaic":
    case "photo-grid":
    case "strips":
    case "bands":
    case "tiles":
    case "scrapbook":
    case "justified":
      return [...page.photos]
    case "duo":
    case "pair":
      return [page.first, page.second]
    case "inset":
      return [page.main, page.small]
    case "field-notes":
      return page.items.map((item) => item.photo)
    case "best-worst": {
      const photos: MagazinePhoto[] = []
      if (page.photo) photos.push(page.photo)
      for (const person of page.people) {
        if (person.photo) photos.push(person.photo)
      }
      return photos
    }
    case "loved":
      return page.items.map((item) => item.photo)
    case "blank":
      return []
    default:
      return assertNever(page, "Unhandled MagazinePage type in getPagePhotos")
  }
}

export function extractIssuePhotos(
  pages: readonly MagazinePage[],
): readonly ExtractedIssuePhoto[] {
  const slots = computePageSlots(pages)
  const { pageToSpread } = buildSpreadViews(pages)
  const extracted: ExtractedIssuePhoto[] = []

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex]
    const printPage = slots[pageIndex].startPage
    const spreadIndex = pageToSpread[pageIndex] ?? 0
    const photos = getPagePhotos(page)

    for (let slotIndex = 0; slotIndex < photos.length; slotIndex += 1) {
      extracted.push({
        photoId: `p${pageIndex}-s${slotIndex}`,
        pageIndex,
        spreadIndex,
        printPage,
        slotIndex,
        pageType: page.type,
        photo: photos[slotIndex],
      })
    }
  }

  return extracted
}
