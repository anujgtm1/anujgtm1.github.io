import assert from "node:assert/strict"
import test from "node:test"
import path from "node:path"
import {
  buildAiArtDirectorPrompt,
  classifyPhotoShape,
  createDefaultBrief,
  formatTravelMarkdown,
  isLoopbackAddress,
  isSafeChildFilename,
  isValidSlug,
  parseNotesTxt,
  parseStudioProjectState,
  parseTripMd,
  sanitizeSlug,
  suggestThemeFromColors,
} from "../../src/lib/magazine/studio.ts"
import {
  parseExifBuffer,
  resolveSafeChildPath,
} from "../../src/integrations/studioExif.ts"
import {
  MAGAZINE_SCHEMA_VERSION,
  type MagazineIssue,
  type MagazinePage,
  type StudioPhotoEntry,
} from "../../src/types/magazine.ts"
import {
  INTERIOR_CYCLE_PAGE_TYPES,
  MAX_ISSUE_HISTORY,
  buildPhotoUsageMap,
  buildStudioTypstPhotoMap,
  createDefaultPageForType,
  createIssueHistory,
  cyclePageLayout,
  filterLayoutPickerTypes,
  getLayoutPickerBadge,
  pushIssueHistory,
  redoIssueHistory,
  switchPageLayout,
  undoIssueHistory,
  updatePhotoSlotCaption,
} from "../../src/components/studio/studioInspector.ts"
import {
  MAGAZINE_PAGE_TYPES,
  createPlaceholderPhoto,
  exportIssueToTypst,
  getLayoutDefinition,
  isPlaceholderPhoto,
} from "../../src/lib/magazine/index.ts"

test("sanitizeSlug and isValidSlug normalize arbitrary trip names safely", () => {
  assert.equal(sanitizeSlug("Portugal, Coast to Coast!"), "portugal-coast-to-coast")
  assert.equal(sanitizeSlug("  Óbidos & Nazaré 2026 "), "obidos-nazare-2026")
  assert.equal(sanitizeSlug("///"), "untitled-trip")
  assert.equal(isValidSlug("portugal-coast-to-coast"), true)
  assert.equal(isValidSlug("bad/slug"), false)
  assert.equal(isValidSlug("BadSlug"), false)
})

test("isSafeChildFilename and resolveSafeChildPath block path traversal", () => {
  const dir = "/tmp/trip-photos"
  assert.equal(isSafeChildFilename("cover.jpg"), true)
  assert.equal(isSafeChildFilename("../etc/passwd"), false)
  assert.equal(isSafeChildFilename("sub/cover.jpg"), false)
  assert.equal(isSafeChildFilename("sub\\cover.jpg"), false)
  assert.equal(isSafeChildFilename(".."), false)
  assert.equal(isSafeChildFilename("."), false)
  assert.equal(isSafeChildFilename(""), false)
  assert.equal(isSafeChildFilename("bad\0.jpg"), false)

  assert.equal(
    resolveSafeChildPath(dir, "cover.jpg"),
    path.resolve(dir, "cover.jpg"),
  )
  assert.equal(resolveSafeChildPath(dir, "../cover.jpg"), null)
  assert.equal(resolveSafeChildPath(dir, "nested/cover.jpg"), null)
})

test("parseNotesTxt extracts captions, tags, day, and place cleanly", () => {
  const sample = `
# Comment line
cover.jpg: Sunset from the castle on our first night. #fav #cover #lisbon #day1
sq-05.jpg: The two of us at a viewpoint. #us #people #group:walks #lisbon
bad.jpg:    #skip
../escape.jpg: Should be ignored #fav
`
  const map = parseNotesTxt(sample)
  assert.equal(map.size, 3)

  const cover = map.get("cover.jpg")
  assert.ok(cover)
  assert.equal(cover.caption, "Sunset from the castle on our first night.")
  assert.deepEqual(cover.tags, ["fav", "cover"])
  assert.equal(cover.day, "day1")
  assert.equal(cover.place, "Lisbon")

  const us = map.get("sq-05.jpg")
  assert.ok(us)
  assert.deepEqual(us.tags, ["us"])
  assert.equal(us.place, "Lisbon")

  const skipped = map.get("bad.jpg")
  assert.ok(skipped)
  assert.deepEqual(skipped.tags, ["skip"])
  assert.equal(skipped.caption, undefined)
})

test("parseTripMd parses route, numbers, articles, quote, and colophon while ignoring placeholders", () => {
  const sampleMd = `# Trip brief
<!-- Comment -->

## Basics
- Magazine name: Wander
- Issue: No. 07
- Trip title: Portugal, coast to coast
- When: October 2026
- Who: Anuj and <wife's name>
- Pages: 16
- Theme: auto
- Mood: warm, slow, a little nostalgic

## Route
- Lisbon, days 1–4, hills, trams and tiles
- Porto, days 10–11, river light

## Numbers
- 11 days
- 412 km by train

## Article 1: About the trip
We landed in Lisbon with one hotel booked.

## Article 2: Best and worst
- <Your name>, best: placeholder
- Anuj, best: Sunset from the castle.
- Anuj, worst: The lost bag in Porto.

## Article 3: Things we loved
- Pastéis de nata: warm, at 9 a.m. (sq-01.jpg)
- Tiles: every door a different pattern (sq-06.jpg)

## Anything else
- Quote: "Just one more street."

## Colophon
- Photos by: Anuj
- Camera: <ignored>
`
  const suggested = suggestThemeFromColors([{ hex: "#b4532a", weight: 2 }])
  const brief = parseTripMd(sampleMd, "photos", suggested)

  assert.equal(brief.magazineTitle, "Wander")
  assert.equal(brief.issue, "No. 07")
  assert.equal(brief.tripTitle, "Portugal, coast to coast")
  assert.equal(brief.slug, "portugal-coast-to-coast")
  assert.equal(brief.date, "October 2026")
  assert.equal(brief.targetPages, 16)
  assert.equal(brief.city, "Lisbon")
  assert.equal(brief.country, "Portugal")
  assert.equal(brief.summary, "warm, slow, a little nostalgic")
  assert.equal(brief.routeStops.length, 2)
  assert.deepEqual(brief.numbers, [
    { value: "11", label: "days" },
    { value: "412", label: "km by train" },
  ])
  assert.equal(brief.aboutTrip?.body, "We landed in Lisbon with one hotel booked.")
  assert.deepEqual(brief.bestWorst, [
    {
      name: "Anuj",
      best: "Sunset from the castle.",
      worst: "The lost bag in Porto.",
    },
  ])
  assert.deepEqual(brief.thingsWeLoved, [
    { name: "Pastéis de nata", note: "warm, at 9 a.m." },
    { name: "Tiles", note: "every door a different pattern" },
  ])
  assert.equal(brief.quote?.body, "Just one more street.")
  assert.deepEqual(brief.credits, [{ label: "Photos by", value: "Anuj" }])
  assert.equal(brief.theme.kind, "custom")
})

test("classifyPhotoShape classifies aspect ratios consistently", () => {
  assert.equal(classifyPhotoShape(2400, 1000), "panorama")
  assert.equal(classifyPhotoShape(1000, 2200), "tall")
  assert.equal(classifyPhotoShape(1000, 1020), "square")
  assert.equal(classifyPhotoShape(1600, 1200), "landscape")
  assert.equal(classifyPhotoShape(1200, 1600), "portrait")
})

test("parseStudioProjectState validates schemaVersion and nested structures", () => {
  const valid = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    brief: {
      slug: "lisbon-2026",
      magazineTitle: "Wander",
      issue: "No. 07",
      tripTitle: "Lisbon",
      date: "October 2026",
      city: "Lisbon",
      country: "Portugal",
      region: "Europe",
      stampCode: "LIS",
      lat: 38.7223,
      lng: -9.1393,
      summary: "Coast trip",
      targetPages: 16,
      theme: { kind: "named", name: "terracotta" },
      routeStops: [],
      numbers: [],
    },
    photos: [
      {
        filename: "cover.jpg",
        thumbUrl: "/__studio/api/thumb?file=cover.jpg",
        previewUrl: "/__studio/api/image?file=cover.jpg",
        width: 1200,
        height: 1600,
        ratio: 0.75,
        shape: "portrait",
        focalPoint: { x: 48, y: 42 },
        topCalm: true,
        bottomCalm: false,
        averageColor: "#a05030",
        tags: ["cover", "fav"],
      },
    ],
    issue: null,
    updatedAt: "2026-10-12T10:00:00.000Z",
  }

  const parsed = parseStudioProjectState(valid)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.value.photos.length, 1)
    assert.equal(parsed.value.brief.stampCode, "LIS")
  }

  const badVersion = parseStudioProjectState({ ...valid, schemaVersion: 99 })
  assert.equal(badVersion.ok, false)
})

test("formatTravelMarkdown produces valid frontmatter for travel collection", () => {
  const md = formatTravelMarkdown({
    title: 'Lisbon: "Coast to Coast"',
    city: "Lisbon",
    country: "Portugal",
    region: "Europe",
    stampCode: "LIS",
    dateIso: "2026-10-12",
    lat: 38.7223,
    lng: -9.1393,
    summary: "Hills, trams, and river light.",
    highlights: ["Alfama", "Sintra"],
    coverImage: "/images/travel/lisbon/cover.webp",
    coverImageAlt: "Sunset over Lisbon",
    magazineIssue: "lisbon",
    body: "We landed in Lisbon with one hotel booked.",
  })
  assert.match(md, /^---\n/)
  assert.match(md, /title: "Lisbon: \\"Coast to Coast\\""/)
  assert.match(md, /region: "Europe"/)
  assert.match(md, /magazineIssue: "lisbon"/)
  assert.match(md, /draft: false/)
})

test("parseExifBuffer parses little-endian EXIF IFD and handles invalid buffers gracefully", () => {
  assert.deepEqual(parseExifBuffer(undefined), {})
  assert.deepEqual(parseExifBuffer(Buffer.from("invalid")), {})

  // Build minimal valid little-endian TIFF buffer inside Exif\0\0 header:
  // Header (6 bytes): Exif\0\0
  // TIFF header (8 bytes at offset 0 of tiff): II, 42, ifd0Offset = 8
  // IFD0 at offset 8: 2 entries (Make=0x010f, ExifIFD=0x8769) -> 2 + 2*12 + 4 = 30 bytes (ends at 38)
  // Make string "Apple\0" at offset 38 (6 bytes) -> offset 44
  // ExifIFD at offset 44: 1 entry (DateTimeOriginal=0x9003) -> 2 + 12 + 4 = 18 bytes (ends at 62)
  // Date string "2026:10:12 08:30:00\0" at offset 62 (20 bytes) -> total tiff 82 bytes
  const tiff = Buffer.alloc(82, 0)
  tiff.write("II", 0, "ascii")
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)

  // IFD0 count = 2
  tiff.writeUInt16LE(2, 8)
  // Entry 0: Make (0x010f), type 2 (ASCII), count 6, offset 38
  tiff.writeUInt16LE(0x010f, 10)
  tiff.writeUInt16LE(2, 12)
  tiff.writeUInt32LE(6, 14)
  tiff.writeUInt32LE(38, 18)
  // Entry 1: ExifIFD (0x8769), type 4 (LONG), count 1, offset 44
  tiff.writeUInt16LE(0x8769, 22)
  tiff.writeUInt16LE(4, 24)
  tiff.writeUInt32LE(1, 26)
  tiff.writeUInt32LE(44, 30)

  tiff.write("Apple\0", 38, "ascii")

  // ExifIFD count = 1
  tiff.writeUInt16LE(1, 44)
  tiff.writeUInt16LE(0x9003, 46)
  tiff.writeUInt16LE(2, 48)
  tiff.writeUInt32LE(20, 50)
  tiff.writeUInt32LE(62, 54)

  tiff.write("2026:10:12 08:30:00\0", 62, "ascii")

  const full = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiff])
  const parsed = parseExifBuffer(full)
  assert.equal(parsed.camera, "Apple")
  assert.equal(parsed.taken, "2026-10-12T08:30:00")
})

test("isLoopbackAddress allows only 127.0.0.1, ::1, and ::ffff:127.0.0.1", () => {
  assert.equal(isLoopbackAddress("127.0.0.1"), true)
  assert.equal(isLoopbackAddress("::1"), true)
  assert.equal(isLoopbackAddress("::ffff:127.0.0.1"), true)

  assert.equal(isLoopbackAddress(undefined), false)
  assert.equal(isLoopbackAddress(""), false)
  assert.equal(isLoopbackAddress("127.0.0.2"), false)
  assert.equal(isLoopbackAddress("192.168.1.42"), false)
  assert.equal(isLoopbackAddress("10.0.0.5"), false)
  assert.equal(isLoopbackAddress("0.0.0.0"), false)
  assert.equal(isLoopbackAddress("::"), false)
  assert.equal(isLoopbackAddress("2001:db8::1"), false)
  assert.equal(isLoopbackAddress("::ffff:192.168.1.42"), false)
  assert.equal(isLoopbackAddress("127.0.0.1:4321"), false)
})

test("buildAiArtDirectorPrompt summarizes folder, tags, page plan, and warnings", () => {
  const dir = "/Users/anuj/Trips/lisbon-2026"
  const brief = {
    ...createDefaultBrief("lisbon-2026"),
    tripTitle: "Lisbon Autumn",
    targetPages: 8,
    aboutTrip: { body: "Four days walking hills and tram lines." },
  }
  const photos: readonly StudioPhotoEntry[] = [
    {
      filename: "cover.jpg",
      thumbUrl: "/__studio/api/thumb?dir=x&file=cover.jpg",
      previewUrl: "/__studio/api/image?dir=x&file=cover.jpg",
      width: 1600,
      height: 2400,
      ratio: 0.667,
      shape: "portrait",
      focalPoint: { x: 50, y: 40 },
      topCalm: true,
      bottomCalm: false,
      averageColor: "#a05030",
      tags: ["cover", "fav"],
    },
    {
      filename: "tram-spread.jpg",
      thumbUrl: "/__studio/api/thumb?dir=x&file=tram-spread.jpg",
      previewUrl: "/__studio/api/image?dir=x&file=tram-spread.jpg",
      width: 2400,
      height: 1500,
      ratio: 1.6,
      shape: "landscape",
      focalPoint: { x: 30, y: 55 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#c88a4b",
      tags: ["spread", "fav"],
    },
    {
      filename: "blurry.jpg",
      thumbUrl: "/__studio/api/thumb?dir=x&file=blurry.jpg",
      previewUrl: "/__studio/api/image?dir=x&file=blurry.jpg",
      width: 1200,
      height: 900,
      ratio: 1.333,
      shape: "landscape",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#555555",
      tags: ["skip"],
    },
  ]

  const issue: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: brief.slug,
    magazineTitle: brief.magazineTitle,
    issue: brief.issue,
    tripTitle: brief.tripTitle,
    date: brief.date,
    theme: brief.theme,
    pages: [
      {
        type: "cover",
        photo: { src: photos[0].previewUrl, alt: "Cover" },
        title: "Lisbon",
      },
      {
        type: "spread",
        photo: { src: photos[1].previewUrl, alt: "Tram spread" },
        title: "Morning tram",
      },
      {
        type: "back-cover",
        photo: { src: photos[0].previewUrl, alt: "Back" },
      },
    ],
  }

  const prompt = buildAiArtDirectorPrompt({
    dir,
    photos,
    brief,
    issue,
    warnings: [
      {
        code: "print-multiple-of-4",
        severity: "warning",
        message: "Print issues should have a multiple of 4 pages (currently 4 pages).",
      },
      {
        code: "duplicate-photo",
        severity: "warning",
        message: 'Photo "cover.jpg" is used multiple times.',
      },
    ],
  })

  assert.match(prompt, /\.agents\/skills\/magazine-art-director\/SKILL\.md/)
  assert.match(prompt, /\/Users\/anuj\/Trips\/lisbon-2026\/\.magazine-studio\.json/)
  assert.match(prompt, /3 total · 2 active · 1 skipped \(#skip\)/)
  assert.match(prompt, /#fav=2, #cover=1, #back=0, #spread=1/)
  assert.match(prompt, /p\.1 \[recto\] cover: cover\.jpg/)
  assert.match(prompt, /p\.2-3 \[spread\] spread: tram-spread\.jpg/)
  assert.match(prompt, /\[warning\] print-multiple-of-4:/)
  assert.match(prompt, /\[warning\] duplicate-photo:/)
  assert.match(prompt, /Reload Draft/)

  const emptyDraftPrompt = buildAiArtDirectorPrompt({
    dir: `${dir}/`,
    photos,
    brief,
    issue: null,
    warnings: [],
  })
  assert.match(emptyDraftPrompt, /No `issue` layout drafted yet/)
  assert.match(emptyDraftPrompt, /## Current Validation Warnings\n- None\./)
})

test("switchPageLayout preserves existing photos and metadata across layout conversions", () => {
  const brief = createDefaultBrief("lisbon-2026")
  const photos: readonly StudioPhotoEntry[] = Array.from({ length: 6 }, (_, i) => ({
    filename: `p0${i + 1}.jpg`,
    thumbUrl: `/__studio/api/thumb?dir=%2Ftmp&file=p0${i + 1}.jpg&w=480&v=100`,
    previewUrl: `/__studio/api/image?dir=%2Ftmp&file=p0${i + 1}.jpg&v=100`,
    width: 1600,
    height: 1200,
    ratio: 1.333,
    shape: "landscape",
    focalPoint: { x: 50, y: 50 },
    topCalm: true,
    bottomCalm: true,
    averageColor: "#8a7b6c",
    tags: [],
  }))

  // 1. framed -> full-bleed
  const framedPage: MagazinePage = {
    type: "framed",
    photo: { src: photos[0].previewUrl, alt: "Alt 1", caption: "Calm morning" },
    title: "Alfama",
    caption: "Tram tracks",
    kicker: "Day 1",
  }
  const fullBleed = switchPageLayout(framedPage, "full-bleed", photos, brief)
  assert.equal(fullBleed.type, "full-bleed")
  if (fullBleed.type === "full-bleed") {
    assert.equal(fullBleed.photo.src, photos[0].previewUrl)
    assert.equal(fullBleed.title, "Alfama")
    assert.equal(fullBleed.caption, "Tram tracks")
  }

  // 2. hero (3 photos) -> mosaic (5 photos, fills remaining 2 from unused photos)
  const heroPage: MagazinePage = {
    type: "hero",
    main: { src: photos[0].previewUrl, alt: "Main" },
    photos: [
      { src: photos[1].previewUrl, alt: "Sub 1" },
      { src: photos[2].previewUrl, alt: "Sub 2" },
    ],
    title: "Coastline",
    body: "Cliff walk",
  }
  const mosaic = switchPageLayout(heroPage, "mosaic", photos, brief)
  assert.equal(mosaic.type, "mosaic")
  if (mosaic.type === "mosaic") {
    assert.equal(mosaic.photos.length, 5)
    assert.equal(mosaic.photos[0].src, photos[0].previewUrl)
    assert.equal(mosaic.photos[1].src, photos[1].previewUrl)
    assert.equal(mosaic.photos[2].src, photos[2].previewUrl)
    assert.equal(mosaic.photos[3].src, photos[3].previewUrl)
    assert.equal(mosaic.photos[4].src, photos[4].previewUrl)
  }

  // 3. duo -> pair
  const duoPage: MagazinePage = {
    type: "duo",
    first: { src: photos[4].previewUrl, alt: "First" },
    second: { src: photos[5].previewUrl, alt: "Second" },
    title: "Evening",
  }
  const pair = switchPageLayout(duoPage, "pair", photos, brief)
  assert.equal(pair.type, "pair")
  if (pair.type === "pair") {
    assert.equal(pair.first.src, photos[4].previewUrl)
    assert.equal(pair.second.src, photos[5].previewUrl)
  }
})

test("buildPhotoUsageMap maps normalized filenames from query params or basenames to sorted 1-based print pages", () => {
  assert.equal(buildPhotoUsageMap(null).size, 0)

  const issue: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "lisbon",
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: "Lisbon",
    date: "Oct 2026",
    theme: { kind: "named", name: "terracotta" },
    pages: [
      {
        type: "cover",
        photo: {
          src: "/__studio/api/image?dir=%2Ftmp%2Ftrip&file=cover.jpg&v=1234",
          alt: "Cover",
        },
      }, // p.1
      {
        type: "spread",
        photo: {
          src: "/__studio/api/image?dir=%2Ftmp%2Ftrip&file=pano.jpg&v=5678",
          alt: "Spread",
        },
      }, // p.2-3 (startPage = 2)
      {
        type: "duo",
        first: { src: "/images/travel/lisbon/cover.jpg", alt: "Reuse" },
        second: { src: "detail.jpg", alt: "Detail" },
      }, // p.4
      {
        type: "back-cover",
        photo: {
          src: "/__studio/api/image?dir=%2Ftmp%2Ftrip&file=detail.jpg&v=999",
          alt: "Back",
        },
      }, // p.5
    ],
  }

  const usage = buildPhotoUsageMap(issue)
  assert.deepEqual(usage.get("cover.jpg"), [1, 4])
  assert.deepEqual(usage.get("pano.jpg"), [2])
  assert.deepEqual(usage.get("detail.jpg"), [4, 5])
  assert.equal(usage.get("missing.jpg"), undefined)
})

test("bounded issue undo/redo history transitions cleanly and caps at 40 entries", () => {
  const makeIssue = (title: string): MagazineIssue => ({
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "test",
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: title,
    date: "2026",
    theme: { kind: "named", name: "mono" },
    pages: [{ type: "blank" }],
  })

  let history = createIssueHistory()
  assert.equal(undoIssueHistory(history, makeIssue("v0")), null)
  assert.equal(redoIssueHistory(history, makeIssue("v0")), null)

  history = pushIssueHistory(history, makeIssue("v0"))
  history = pushIssueHistory(history, makeIssue("v1"))
  const undone1 = undoIssueHistory(history, makeIssue("v2"))
  assert.ok(undone1)
  assert.equal(undone1.issue.tripTitle, "v1")
  assert.equal(undone1.history.future.length, 1)

  const redone1 = redoIssueHistory(undone1.history, undone1.issue)
  assert.ok(redone1)
  assert.equal(redone1.issue.tripTitle, "v2")
  assert.equal(redone1.history.future.length, 0)

  // New push clears future redo branch
  const pushedAfterUndo = pushIssueHistory(undone1.history, makeIssue("v1"))
  assert.equal(pushedAfterUndo.future.length, 0)

  // Bounded at MAX_ISSUE_HISTORY (40)
  let capped = createIssueHistory()
  for (let i = 0; i < MAX_ISSUE_HISTORY + 15; i += 1) {
    capped = pushIssueHistory(capped, makeIssue(`v${i}`))
  }
  assert.equal(capped.past.length, MAX_ISSUE_HISTORY)
  assert.equal(capped.past[0]?.tripTitle, "v15")
  assert.equal(capped.past[MAX_ISSUE_HISTORY - 1]?.tripTitle, `v${MAX_ISSUE_HISTORY + 14}`)
})

test("buildAiArtDirectorPrompt, inspector helpers, and Typst exporter handle wireframe placeholders cleanly", () => {
  const brief = createDefaultBrief("iceland-draft")
  const coverPlaceholder = createPlaceholderPhoto("Glacier cover", "portrait")
  const spreadPlaceholder = createPlaceholderPhoto("Ring road panorama", "panorama")

  const issue: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: brief.slug,
    magazineTitle: brief.magazineTitle,
    issue: brief.issue,
    tripTitle: "Iceland Draft",
    date: brief.date,
    theme: brief.theme,
    pages: [
      {
        type: "cover",
        photo: coverPlaceholder,
        title: "Iceland",
      },
      {
        type: "spread",
        photo: spreadPlaceholder,
        title: "South Coast",
      },
      {
        type: "framed",
        photo: {
          src: "/__studio/api/image?dir=%2Ftmp%2Ftrip&file=waterfall.jpg&v=1",
          alt: "Waterfall",
        },
      },
    ],
  }

  const prompt = buildAiArtDirectorPrompt({
    dir: "/Users/anuj/Trips/iceland-draft",
    photos: [],
    brief,
    issue,
    warnings: [],
  })
  assert.match(prompt, /p\.1 \[recto\] cover: \[placeholder: Glacier cover\]/)
  assert.match(
    prompt,
    /p\.2-3 \[spread\] spread: \[placeholder: Ring road panorama\]/,
  )
  assert.match(prompt, /p\.4 \[verso\] framed: waterfall\.jpg/)

  const addedSpread = createDefaultPageForType("spread", [], brief)
  assert.equal(addedSpread.type, "spread")
  if (addedSpread.type === "spread") {
    assert.equal(isPlaceholderPhoto(addedSpread.photo), true)
    assert.equal(addedSpread.photo.placeholderShape, "panorama")
    assert.ok(addedSpread.photo.placeholderLabel)
  }

  const switchedMosaic = switchPageLayout(addedSpread, "mosaic", [], brief)
  assert.equal(switchedMosaic.type, "mosaic")
  if (switchedMosaic.type === "mosaic") {
    assert.equal(switchedMosaic.photos.length, 5)
    for (const ph of switchedMosaic.photos) {
      assert.equal(isPlaceholderPhoto(ph), true)
      assert.ok(ph.placeholderShape)
      assert.ok(ph.placeholderLabel)
    }
  }

  const photoPathMap = buildStudioTypstPhotoMap(issue)
  assert.deepEqual(photoPathMap, {
    "/__studio/api/image?dir=%2Ftmp%2Ftrip&file=waterfall.jpg&v=1":
      "photos/waterfall.jpg",
  })

  const typst = exportIssueToTypst(issue, { photoPathMap })
  assert.match(typst, /#cover\(none/)
  assert.match(typst, /#spread\(none/)
  assert.match(typst, /"photos\/waterfall\.jpg"/)
})

test("cyclePageLayout steps forward/backward through interior layouts, preserves photos/copy, and keeps cover/back-cover locked", () => {
  const brief = createDefaultBrief("porto-2026")
  const photos: readonly StudioPhotoEntry[] = Array.from({ length: 5 }, (_, i) => ({
    filename: `p0${i + 1}.jpg`,
    thumbUrl: `/__studio/api/thumb?dir=%2Ftmp&file=p0${i + 1}.jpg&w=480&v=1`,
    previewUrl: `/__studio/api/image?dir=%2Ftmp&file=p0${i + 1}.jpg&v=1`,
    width: 1600,
    height: 1200,
    ratio: 1.333,
    shape: "landscape",
    focalPoint: { x: 50, y: 50 },
    topCalm: true,
    bottomCalm: true,
    averageColor: "#887766",
    tags: [],
  }))

  // Locked cover & back-cover
  const coverPage: MagazinePage = {
    type: "cover",
    photo: { src: photos[0].previewUrl, alt: "Cover" },
    title: "Porto",
  }
  assert.equal(cyclePageLayout(coverPage, "next", photos, brief), coverPage)
  assert.equal(cyclePageLayout(coverPage, "prev", photos, brief), coverPage)

  const backPage: MagazinePage = {
    type: "back-cover",
    photo: { src: photos[1].previewUrl, alt: "Back" },
  }
  assert.equal(cyclePageLayout(backPage, "next", photos, brief), backPage)
  assert.equal(cyclePageLayout(backPage, "prev", photos, brief), backPage)

  // Step forward and backward across interior layouts preserving photo + title
  const startPage: MagazinePage = {
    type: "full-bleed",
    photo: { src: photos[0].previewUrl, alt: "Riverfront" },
    title: "Ribeira",
  }
  const second = cyclePageLayout(startPage, "next", photos, brief)
  assert.equal(second.type, INTERIOR_CYCLE_PAGE_TYPES[1])
  if (second.type === "framed") {
    assert.equal(second.photo.src, photos[0].previewUrl)
    assert.equal(second.title, "Ribeira")
  }

  const backToStart = cyclePageLayout(second, "prev", photos, brief)
  assert.equal(backToStart.type, "full-bleed")
  if (backToStart.type === "full-bleed") {
    assert.equal(backToStart.photo.src, photos[0].previewUrl)
    assert.equal(backToStart.title, "Ribeira")
  }

  // Wrap-around from first to last and last to first
  const wrappedPrev = cyclePageLayout(startPage, "prev", photos, brief)
  assert.equal(
    wrappedPrev.type,
    INTERIOR_CYCLE_PAGE_TYPES[INTERIOR_CYCLE_PAGE_TYPES.length - 1],
  )
  const wrappedNext = cyclePageLayout(wrappedPrev, "next", photos, brief)
  assert.equal(wrappedNext.type, INTERIOR_CYCLE_PAGE_TYPES[0])

  // Blank transitions into interior cycle cleanly
  const fromBlankNext = cyclePageLayout({ type: "blank" }, "next", photos, brief)
  assert.equal(fromBlankNext.type, INTERIOR_CYCLE_PAGE_TYPES[0])
  const fromBlankPrev = cyclePageLayout({ type: "blank" }, "prev", photos, brief)
  assert.equal(
    fromBlankPrev.type,
    INTERIOR_CYCLE_PAGE_TYPES[INTERIOR_CYCLE_PAGE_TYPES.length - 1],
  )
})

test("filterLayoutPickerTypes returns all 29 types, filters all 4 categories, and matches keyword searches", () => {
  const all = filterLayoutPickerTypes("all", "")
  assert.equal(all.length, 29)
  assert.equal(new Set(all).size, 29)
  for (const type of MAGAZINE_PAGE_TYPES) {
    assert.ok(all.includes(type), `Expected ${type} in picker list`)
    assert.ok(getLayoutPickerBadge(type).length > 0)
  }

  for (const category of [
    "photo",
    "picture-only",
    "article",
    "structure",
  ] as const) {
    const filtered = filterLayoutPickerTypes(category, "")
    assert.ok(filtered.length > 0, `Category ${category} should not be empty`)
    for (const type of filtered) {
      assert.equal(getLayoutDefinition(type).category, category)
    }
  }

  const mosaicResults = filterLayoutPickerTypes("all", "mosaic")
  assert.deepEqual(mosaicResults, ["mosaic"])

  const spreadResults = filterLayoutPickerTypes("all", "spread")
  assert.ok(spreadResults.includes("spread"))
  assert.equal(getLayoutPickerBadge("spread"), "2 pages")

  const quietResults = filterLayoutPickerTypes("all", "quiet")
  assert.ok(quietResults.includes("framed"))

  const lightResults = filterLayoutPickerTypes("all", "light")
  assert.ok(lightResults.includes("framed"))
  assert.ok(lightResults.includes("story"))
  assert.ok(!lightResults.includes("cover"))

  const emptyResults = filterLayoutPickerTypes("article", "mosaic")
  assert.deepEqual(emptyResults, [])
})

test("updatePhotoSlotCaption updates and clears photo captions across single, multi-photo, loved, field-notes, duo, inset, and hero layouts", () => {
  const ph = (name: string) => ({ src: `${name}.jpg`, alt: name })

  // Single-photo (full-bleed)
  const fullBleed: MagazinePage = { type: "full-bleed", photo: ph("cliff") }
  const updatedSingle = updatePhotoSlotCaption(
    fullBleed,
    "photo",
    "Atlantic cliffside",
  )
  assert.equal(updatedSingle.type, "full-bleed")
  if (updatedSingle.type === "full-bleed") {
    assert.equal(updatedSingle.photo.caption, "Atlantic cliffside")
  }
  const clearedSingle = updatePhotoSlotCaption(updatedSingle, "photo", "")
  if (clearedSingle.type === "full-bleed") {
    assert.equal("caption" in clearedSingle.photo, false)
    assert.equal(clearedSingle.photo.caption, undefined)
  }

  // Multi-photo (mosaic)
  const mosaic: MagazinePage = {
    type: "mosaic",
    photos: [ph("a"), ph("b"), ph("c")],
  }
  const updatedMosaic = updatePhotoSlotCaption(mosaic, "photos.1", "Middle tile")
  if (updatedMosaic.type === "mosaic") {
    assert.equal(updatedMosaic.photos[0].caption, undefined)
    assert.equal(updatedMosaic.photos[1].caption, "Middle tile")
    assert.equal(updatedMosaic.photos[2].caption, undefined)
  }

  // Loved
  const loved: MagazinePage = {
    type: "loved",
    items: [
      { photo: ph("nata"), name: "Pastéis de nata" },
      { photo: ph("tram"), name: "Tram 28" },
    ],
  }
  const updatedLoved = updatePhotoSlotCaption(loved, "items.1", "Morning bell")
  if (updatedLoved.type === "loved") {
    assert.equal(updatedLoved.items[0].photo.caption, undefined)
    assert.equal(updatedLoved.items[1].photo.caption, "Morning bell")
    assert.equal(updatedLoved.items[1].name, "Tram 28")
  }

  // Field-notes
  const notes: MagazinePage = {
    type: "field-notes",
    items: [{ photo: ph("gate"), title: "Gate", text: "Painted blue" }],
  }
  const updatedNotes = updatePhotoSlotCaption(notes, "items.0", "Alfama doorway")
  if (updatedNotes.type === "field-notes") {
    assert.equal(updatedNotes.items[0].photo.caption, "Alfama doorway")
    assert.equal(updatedNotes.items[0].text, "Painted blue")
  }

  // Duo
  const duo: MagazinePage = {
    type: "duo",
    first: ph("left"),
    second: ph("right"),
  }
  const updatedDuo = updatePhotoSlotCaption(duo, "second", "Dusk reflection")
  if (updatedDuo.type === "duo") {
    assert.equal(updatedDuo.first.caption, undefined)
    assert.equal(updatedDuo.second.caption, "Dusk reflection")
  }

  // Inset
  const inset: MagazinePage = {
    type: "inset",
    main: ph("bg"),
    small: ph("detail"),
  }
  const updatedInset = updatePhotoSlotCaption(inset, "small", "Tile close-up")
  if (updatedInset.type === "inset") {
    assert.equal(updatedInset.main.caption, undefined)
    assert.equal(updatedInset.small.caption, "Tile close-up")
  }

  // Hero (main + photos[])
  const hero: MagazinePage = {
    type: "hero",
    main: ph("hero-main"),
    photos: [ph("detail-1"), ph("detail-2")],
  }
  const updatedHeroMain = updatePhotoSlotCaption(hero, "main", "Main harbor")
  const updatedHeroDetail = updatePhotoSlotCaption(
    updatedHeroMain,
    "photos.0",
    "Harbor boat",
  )
  if (updatedHeroDetail.type === "hero") {
    assert.equal(updatedHeroDetail.main.caption, "Main harbor")
    assert.equal(updatedHeroDetail.photos[0].caption, "Harbor boat")
    assert.equal(updatedHeroDetail.photos[1].caption, undefined)
  }

  // Unknown slot key or blank page is a no-op
  assert.equal(updatePhotoSlotCaption(hero, "nonexistent", "x"), hero)
  const blank: MagazinePage = { type: "blank" }
  assert.equal(updatePhotoSlotCaption(blank, "photo", "x"), blank)
})
