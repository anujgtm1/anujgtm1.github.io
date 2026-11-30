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
  type StudioPhotoEntry,
} from "../../src/types/magazine.ts"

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
