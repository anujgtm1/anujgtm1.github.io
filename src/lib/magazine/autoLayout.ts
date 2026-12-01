import {
  MAGAZINE_SCHEMA_VERSION,
  type BestWorstPerson,
  type LovedItem,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type PhotoShape,
  type StudioPhotoEntry,
  type StudioTripBrief,
} from "../../types/magazine.ts"
import { getPageSpan, getPageWeight, LAYOUT_REGISTRY } from "./layouts.ts"
import { computePageSlots } from "./pagination.ts"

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

export function generateAutoIssue(
  photos: readonly StudioPhotoEntry[],
  brief: StudioTripBrief,
): MagazineIssue {
  const usable = photos.filter((p) => !hasTag(p, "skip"))
  const pool = new PhotoPool(usable)

  if (usable.length === 0) {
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

  // 1. Reserve Cover
  const coverPhoto =
    pool.takeBest(
      (p) => hasTag(p, "cover") && isPortraitShape(p.shape) && p.topCalm,
      (p) => hasTag(p, "cover") && isPortraitShape(p.shape),
      (p) => hasTag(p, "cover"),
      (p) => hasTag(p, "fav") && isPortraitShape(p.shape) && p.topCalm,
      (p) => isPortraitShape(p.shape) && p.topCalm,
      (p) => isPortraitShape(p.shape),
      () => true,
    ) ?? usable[0]

  // 2. Reserve Back Cover (only if at least 1 other photo remains)
  const backCoverPhoto = pool.takeBestReversed(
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

  // 4. Reserve Best & Worst photos (only consume #us photos when enough #us portraits exist)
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
  const bwPeople: readonly BestWorstPerson[] = bwEntries.map((entry, idx) => {
    const portrait = hasUsPortraits ? bwPortraits[idx] : undefined
    return {
      name: entry.name,
      best: entry.best,
      worst: entry.worst,
      ...(portrait ? { photo: toMagazinePhoto(portrait) } : {}),
    }
  })

  // 5. Reserve Loved items (4 or 6)
  const lovedBrief = brief.thingsWeLoved ?? []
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
  const lovedItems: readonly LovedItem[] = lovedPhotos.map((photo, idx) => ({
    photo: toMagazinePhoto(photo),
    name: lovedBrief[idx]?.name ?? photo.place ?? `Highlight ${idx + 1}`,
    ...(lovedBrief[idx]?.note
      ? { note: lovedBrief[idx].note }
      : photo.caption
        ? { note: photo.caption }
        : {}),
  }))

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
  pushPage({
    type: "cover",
    photo: toMagazinePhoto(coverPhoto),
    tagline: brief.summary,
    ...(coverPhoto.topCalm ? {} : { darkText: false }),
  })

  const includeLongIssueStructure = brief.targetPages >= 14

  // Contents (page 2, light)
  if (includeLongIssueStructure) {
    const contentsPhoto =
      pool.remainingCount >= 8
        ? pool.takeBest((p) => isWideShape(p.shape) && !hasTag(p, "fav"))
        : undefined
    pushPage({
      type: "contents",
      entries: "auto",
      intro: brief.summary,
      ...(contentsPhoto ? { photo: toMagazinePhoto(contentsPhoto) } : {}),
    })
  }

  // Story (Article 1, light)
  if (brief.aboutTrip && brief.aboutTrip.body.trim().length > 0) {
    const storyPhoto = pool.takeBest(
      (p) => isWideShape(p.shape) && !hasTag(p, "fav"),
      (p) => isWideShape(p.shape),
    )
    const words = countWords(brief.aboutTrip.body)
    pushPage({
      type: "story",
      title: brief.aboutTrip.title ?? "About the trip",
      kicker: brief.aboutTrip.kicker ?? "The trip",
      body: brief.aboutTrip.body,
      ...(brief.aboutTrip.lead ? { lead: brief.aboutTrip.lead } : {}),
      ...(brief.aboutTrip.standfirst
        ? { standfirst: brief.aboutTrip.standfirst }
        : {}),
      ...(brief.aboutTrip.byline ? { byline: brief.aboutTrip.byline } : {}),
      ...(storyPhoto
        ? {
            photo: toMagazinePhoto(storyPhoto),
            photoSize: words < 60 ? 58 : 44,
          }
        : {}),
    })
  }

  // Glance (light)
  if (brief.numbers.length > 0) {
    const routeLine =
      brief.routeStops.length > 1
        ? brief.routeStops.map((s) => s.place).join(" → ")
        : undefined
    pushPage({
      type: "glance",
      facts: brief.numbers,
      ...(routeLine ? { route: routeLine } : {}),
    })
  }

  // Route (light)
  if (brief.routeStops.length > 0 && (includeLongIssueStructure || pool.remainingCount >= 4)) {
    pushPage({
      type: "route",
      stops: brief.routeStops,
    })
  }

  // Early Spread (must start on even printPage!)
  if (spreadCandidate) {
    if (nextPrintPage % 2 === 1) {
      // Insert a light page before spread so spread starts on an even page
      const breatherPhoto = pool.takeBest(
        (p) => !hasTag(p, "fav"),
        () => true,
      )
      if (breatherPhoto && canUseLayout("framed")) {
        pushPage({
          type: "framed",
          photo: toMagazinePhoto(breatherPhoto),
        })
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

  // Calculate reserved closing pages count
  let closingPageCount = backCoverPhoto ? 1 : 0
  if (bwPeople.length > 0) closingPageCount += 1
  if (lovedItems.length > 0) closingPageCount += 1
  if (brief.quote?.body) closingPageCount += 1
  if (includeLongIssueStructure && brief.credits && brief.credits.length > 0) {
    closingPageCount += 1
  }

  let chapterNumber = 2
  const maxContentPages = Math.max(brief.targetPages - closingPageCount, nextPrintPage)

  // Middle photo chapters: iterate chronologically and alternate heavy / medium / light
  while (pool.remainingCount > 0 && nextPrintPage < maxContentPages) {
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

    // Priority 2: #us photo paired in an inset (when heavy allowed and 1 other photo exists)
    const usPhoto = remaining.find((p) => hasTag(p, "us"))
    if (
      usPhoto &&
      !mustAvoidHeavy &&
      pool.remainingCount >= 2 &&
      canUseLayout("inset")
    ) {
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
    }

    // When we must avoid heavy (facing or consecutive heavy), choose a light or medium layout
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
      // No unused non-repeating layout left; stop gracefully without duplicating
      break
    }
  }

  // Closing articles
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

  if (brief.quote?.body && getPrevWeight() !== "heavy") {
    pushPage({
      type: "quote",
      body: brief.quote.body,
      ...(brief.quote.by ? { by: brief.quote.by } : {}),
    })
  }

  const shouldIncludeScheduledColophon =
    includeLongIssueStructure &&
    Boolean(brief.credits && brief.credits.length > 0)
  const backCoverPage: MagazinePage | undefined = backCoverPhoto
    ? {
        type: "back-cover",
        photo: toMagazinePhoto(backCoverPhoto),
      }
    : undefined

  // Print parity: ensure total print pages is a multiple of 4 before back-cover
  // whenever targetPages is a multiple of 4 or the issue is >= 8 pages.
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

  let colophonIncluded = shouldIncludeScheduledColophon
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
