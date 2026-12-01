import assert from "node:assert/strict"
import test from "node:test"
import {
  MAGAZINE_SCHEMA_VERSION,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type StudioPhotoEntry,
  type StudioTripBrief,
} from "../../src/types/magazine.ts"
import {
  AUTO_LAYOUT_VARIATIONS,
  LAYOUT_REGISTRY,
  MAGAZINE_PAGE_TYPES,
  MAGAZINE_THEME_NAMES,
  MAGAZINE_THEMES,
  buildSpreadViews,
  buildTocEntries,
  computePageSlots,
  countPlaceholderPhotos,
  createPlaceholderPhoto,
  escapeTypstContent,
  escapeTypstString,
  exportIssueToTypst,
  extractIssuePhotos,
  fillDraftPlaceholders,
  formatTypstPhoto,
  generateAutoIssue,
  isPlaceholderPhoto,
  normalizeAutoLayoutVariation,
  parseMagazineIssue,
  resolveMagazineTheme,
  validateMagazineIssue,
} from "../../src/lib/magazine/index.ts"

import {
  getAllMagazineIssues,
  getMagazineIssueBySlug,
  indexMagazineIssues,
} from "../../src/lib/magazine/loader.ts"

function ph(
  src: string,
  opts?: {
    readonly caption?: string
    readonly x?: number
    readonly y?: number
    readonly alt?: string
  },
): MagazinePhoto {
  return {
    src,
    alt: opts?.alt ?? `Alt for ${src}`,
    ...(opts?.caption !== undefined ? { caption: opts.caption } : {}),
    ...(opts?.x !== undefined ? { x: opts.x } : {}),
    ...(opts?.y !== undefined ? { y: opts.y } : {}),
  }
}

function makeAll29Pages(): readonly MagazinePage[] {
  return [
    {
      type: "cover",
      photo: ph("p01.jpg", { x: 48, y: 35 }),
      tagline: "Portugal, coast to coast",
      lines: [{ big: "Eleven days", small: "Lisbon to Porto" }],
    },
    {
      type: "contents",
      entries: "auto",
      photo: ph("p02.jpg"),
      intro: "Lisbon to Porto along the coast.",
    },
    {
      type: "story",
      title: "About the trip",
      kicker: "The trip",
      lead: "We landed in Lisbon",
      body: "With one hotel booked and a list of bakeries.",
      photo: ph("p03.jpg"),
      photoSize: 58,
      columns: 2,
    },
    {
      type: "inset",
      main: ph("p04-main.jpg"),
      small: ph("p04-small.jpg"),
      at: "bottom-right",
      size: 40,
    },
    {
      type: "glance",
      facts: [
        { value: "11", label: "days" },
        { value: "6", label: "stops" },
        { value: "412", label: "km by train" },
      ],
      route: "Lisbon → Sintra → Porto",
      photo: ph("p05.jpg"),
    },
    {
      type: "spread",
      photo: ph("p06-spread.jpg", { caption: "Ridge above the valley", x: 25, y: 50 }),
      title: "Sintra",
      captionAt: "left",
    },
    {
      type: "route",
      stops: [
        { place: "Lisbon", when: "Days 1-4", note: "Hills and trams" },
        { place: "Porto", when: "Days 9-11", note: "River light" },
      ],
      map: ph("p08-map.png"),
      style: "across",
    },
    {
      type: "opener",
      photo: ph("p09.jpg"),
      title: "The coast",
      number: "02",
      kicker: "Part two",
      sub: "Cliffs and empty beaches",
    },
    {
      type: "hero",
      main: ph("p10-main.jpg"),
      photos: [ph("p10-a.jpg"), ph("p10-b.jpg")],
      heroAt: "top",
      size: 60,
      title: "Morning mist",
      body: "First ferry across the river.",
    },
    {
      type: "hero-side",
      main: ph("p11-main.jpg"),
      photos: [ph("p11-a.jpg"), ph("p11-b.jpg")],
      width: 7,
      title: "Cabo da Roca",
    },
    {
      type: "mosaic",
      photos: [
        ph("p12-1.jpg"),
        ph("p12-2.jpg"),
        ph("p12-3.jpg"),
        ph("p12-4.jpg"),
        ph("p12-5.jpg"),
      ],
      flip: true,
    },
    {
      type: "photo-grid",
      photos: [ph("p13-1.jpg"), ph("p13-2.jpg"), ph("p13-3.jpg"), ph("p13-4.jpg")],
      cols: 2,
      title: "Details",
      kicker: "Contact sheet",
    },
    {
      type: "framed",
      photo: ph("p14.jpg", { caption: "Nazaré lighthouse" }),
      title: "Beacon",
      kicker: "Pause",
      scale: 85,
    },
    {
      type: "duo",
      first: ph("p15-a.jpg"),
      second: ph("p15-b.jpg"),
      title: "Óbidos",
      body: "A detour by bus.",
      flip: false,
    },
    {
      type: "field-notes",
      items: [
        { photo: ph("p16-1.jpg"), title: "Tram 28", text: "Board before 8 a.m." },
        { photo: ph("p16-2.jpg"), title: "Alfama", text: "Laundry over narrow lanes." },
      ],
      title: "Field notes",
      kicker: "Small observations",
      intro: "Two moments worth remembering.",
    },
    {
      type: "full-bleed",
      photo: ph("p17.jpg", { caption: "Dom Luís bridge" }),
      title: "Porto",
      captionAt: "bottom-left",
    },
    {
      type: "strips",
      photos: [ph("p18-1.jpg"), ph("p18-2.jpg"), ph("p18-3.jpg")],
    },
    {
      type: "bands",
      photos: [ph("p19-1.jpg"), ph("p19-2.jpg")],
      sizes: [3, 2],
    },
    {
      type: "tiles",
      photos: [ph("p20-1.jpg"), ph("p20-2.jpg"), ph("p20-3.jpg"), ph("p20-4.jpg")],
      cols: 2,
    },
    {
      type: "bordered",
      photo: ph("p21.jpg"),
      dark: true,
    },
    {
      type: "pair",
      first: ph("p22-1.jpg"),
      second: ph("p22-2.jpg"),
      stagger: true,
    },
    {
      type: "scrapbook",
      photos: [ph("p23-1.jpg"), ph("p23-2.jpg"), ph("p23-3.jpg")],
    },
    {
      type: "justified",
      photos: [ph("p24-1.jpg"), ph("p24-2.jpg"), ph("p24-3.jpg"), ph("p24-4.jpg")],
      rows: [2, 2],
    },
    {
      type: "quote",
      body: "Every town looked different once the ferries stopped.",
      by: "Field journal",
      photo: ph("p25.jpg"),
    },
    {
      type: "best-worst",
      photo: ph("p26-band.jpg"),
      people: [
        {
          name: "Anuj",
          photo: ph("p26-a.jpg"),
          best: "Sunset from the castle.",
          worst: "Lost bag in Porto.",
        },
        {
          name: "Maya",
          photo: ph("p26-b.jpg"),
          best: "Praia da Ursa.",
          worst: "The 6 a.m. train.",
        },
      ],
    },
    {
      type: "loved",
      items: [
        { photo: ph("p27-1.jpg"), name: "Pastéis de nata", note: "Warm at 9 a.m." },
        { photo: ph("p27-2.jpg"), name: "Sardines", note: "Grilled on bread" },
        { photo: ph("p27-3.jpg"), name: "Tiles", note: "Every door different" },
        { photo: ph("p27-4.jpg"), name: "Trams", note: "Steep wooden curves" },
      ],
    },
    {
      type: "colophon",
      credits: [
        { label: "Photos", value: "Anuj" },
        { label: "Camera", value: "Fujifilm X100VI" },
      ],
      body: "Printed for the shelf.",
      photo: ph("p28.jpg"),
    },
    {
      type: "blank",
    },
    {
      type: "back-cover",
      photo: ph("p30.jpg"),
      body: "Just one more street.",
    },
  ]
}

function makeFullIssue(): MagazineIssue {
  return {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "portugal-coast",
    magazineTitle: "Wander",
    issue: "No. 07",
    tripTitle: "Portugal, Coast to Coast",
    date: "October 2026",
    theme: {
      kind: "named",
      name: "terracotta",
    },
    pages: makeAll29Pages(),
  }
}

test("LAYOUT_REGISTRY exhaustively defines all 29 layout types with valid metadata", () => {
  assert.equal(MAGAZINE_PAGE_TYPES.length, 29)
  const expectedTypes: readonly MagazinePageType[] = [
    "cover",
    "contents",
    "story",
    "spread",
    "full-bleed",
    "opener",
    "hero",
    "hero-side",
    "mosaic",
    "photo-grid",
    "framed",
    "duo",
    "field-notes",
    "best-worst",
    "loved",
    "glance",
    "route",
    "quote",
    "colophon",
    "back-cover",
    "blank",
    "strips",
    "bands",
    "tiles",
    "inset",
    "bordered",
    "pair",
    "scrapbook",
    "justified",
  ]
  assert.deepEqual([...MAGAZINE_PAGE_TYPES].sort(), [...expectedTypes].sort())

  for (const type of MAGAZINE_PAGE_TYPES) {
    const def = LAYOUT_REGISTRY[type]
    assert.equal(def.type, type)
    assert.ok(def.label.length > 0)
    assert.ok(def.description.length > 0)
    assert.ok(def.maxPerIssue >= 1)
    assert.equal(def.pageSpan, type === "spread" ? 2 : 1)
    for (const pair of def.pairsWellWith) {
      assert.ok(pair in LAYOUT_REGISTRY, `Invalid pairsWellWith target "${pair}"`)
    }
  }
})

test("resolveMagazineTheme resolves all 9 named themes, accentOverride, and custom themes", () => {
  assert.equal(MAGAZINE_THEME_NAMES.length, 9)

  for (const name of MAGAZINE_THEME_NAMES) {
    const resolved = resolveMagazineTheme({ kind: "named", name })
    assert.equal(resolved.name, name)
    assert.deepEqual(resolved.colors, MAGAZINE_THEMES[name].colors)
    assert.equal(resolved.isDark, name === "night")
    assert.ok(resolved.light.paper.startsWith("#"))
    assert.ok(resolved.dark.paper.startsWith("#"))
    assert.equal(resolved.cssVars["--mag-accent"], resolved.colors.accent)
    assert.equal(resolved.cssVars["--mag-paper"], resolved.colors.paper)
  }

  const overridden = resolveMagazineTheme({
    kind: "named",
    name: "ocean",
    accentOverride: "#2e6c9e",
  })
  assert.equal(overridden.colors.accent, "#2e6c9e")
  assert.equal(overridden.colors.paper, MAGAZINE_THEMES.ocean.colors.paper)

  const invalidOverride = resolveMagazineTheme({
    kind: "named",
    name: "forest",
    accentOverride: "not-a-hex",
  })
  assert.equal(invalidOverride.colors.accent, MAGAZINE_THEMES.forest.colors.accent)

  const custom = resolveMagazineTheme({
    kind: "custom",
    colors: {
      accent: "#9c4a2f",
      ink: "#1e1a17",
      paper: "#fbf7f1",
      muted: "#8a7d70",
    },
  })
  assert.equal(custom.name, "custom")
  assert.equal(custom.isDark, false)
  assert.equal(custom.light.accent, "#9c4a2f")
  assert.notEqual(custom.dark.paper, custom.light.paper)
})

test("parseMagazineIssue parses a valid full issue covering all 29 page types", () => {
  const issue = makeFullIssue()
  const serialized: unknown = JSON.parse(JSON.stringify(issue))
  const parsed = parseMagazineIssue(serialized)

  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.value.schemaVersion, 1)
    assert.equal(parsed.value.pages.length, 29)
    assert.equal(parsed.value.slug, "portugal-coast")
  }
})

test("parseMagazineIssue rejects invalid schemaVersion, malformed page types, and missing required fields", () => {
  assert.equal(parseMagazineIssue(null).ok, false)
  assert.equal(parseMagazineIssue([]).ok, false)

  const base = makeFullIssue()
  const badVersion = parseMagazineIssue({ ...base, schemaVersion: 2 })
  assert.equal(badVersion.ok, false)
  if (!badVersion.ok) {
    assert.ok(badVersion.errors.some((e) => e.includes("schemaVersion")))
  }

  const badPageType = parseMagazineIssue({
    ...base,
    pages: [{ type: "nonexistent-layout" }],
  })
  assert.equal(badPageType.ok, false)
  if (!badPageType.ok) {
    assert.ok(badPageType.errors.some((e) => e.includes("invalid page type")))
  }

  const missingFields = parseMagazineIssue({
    schemaVersion: 1,
    slug: "",
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: "Test",
    date: "2026",
    theme: { kind: "named", name: "invalid-theme" },
    pages: [
      { type: "cover", photo: { src: "", alt: 123 } },
      { type: "story", title: "Hello" },
      { type: "route", stops: [] },
    ],
  })
  assert.equal(missingFields.ok, false)
  if (!missingFields.ok) {
    assert.ok(missingFields.errors.length >= 5)
  }
})

test("computePageSlots, buildSpreadViews, buildTocEntries, and extractIssuePhotos handle 2-page spreads and TOC", () => {
  // 16-page issue matching example-ai-issue.typ
  const pages16: readonly MagazinePage[] = [
    { type: "cover", photo: ph("cover.jpg") }, // p1 (spread 0)
    { type: "contents", entries: "auto", photo: ph("pano-01.jpg") }, // p2 (spread 1 left)
    { type: "story", title: "About the trip", kicker: "The trip", body: "Text.", photo: ph("land-04.jpg") }, // p3 (spread 1 right)
    { type: "inset", main: ph("port-02.jpg"), small: ph("sq-05.jpg") }, // p4 (spread 2 left)
    { type: "glance", facts: [{ value: "11", label: "days" }] }, // p5 (spread 2 right)
    { type: "spread", photo: ph("spread.jpg"), title: "Sintra" }, // p6-7 (spread 3 double-spread)
    { type: "route", stops: [{ place: "Lisbon" }, { place: "Porto" }] }, // p8 (spread 4 left)
    { type: "opener", photo: ph("land-01.jpg"), title: "The coast", number: "02", sub: "Cliffs" }, // p9 (spread 4 right)
    { type: "hero-side", main: ph("port-04.jpg"), photos: [ph("land-02.jpg"), ph("sq-02.jpg")] }, // p10 (spread 5 left)
    { type: "duo", first: ph("port-01.jpg"), second: ph("port-06.jpg"), title: "Óbidos" }, // p11 (spread 5 right)
    { type: "framed", photo: ph("port-05.jpg") }, // p12 (spread 6 left)
    { type: "full-bleed", photo: ph("land-07.jpg"), title: "Porto" }, // p13 (spread 6 right)
    { type: "best-worst", photo: ph("land-08.jpg"), people: [{ name: "Anuj", best: "Sunset", worst: "Bag" }], toc: false }, // p14 (spread 7 left, excluded from TOC)
    { type: "loved", items: [{ photo: ph("sq-01.jpg"), name: "Pastéis" }] }, // p15 (spread 7 right)
    { type: "back-cover", photo: ph("back.jpg") }, // p16 (spread 8 back-solo)
  ]

  const slots = computePageSlots(pages16)
  assert.equal(slots.length, 15)
  assert.deepEqual(slots[0]?.pageNumbers, [1])
  assert.deepEqual(slots[5]?.pageNumbers, [6, 7])
  assert.equal(slots[5]?.isEvenStart, true)
  assert.equal(slots[5]?.side, "spread")
  assert.deepEqual(slots[6]?.pageNumbers, [8])
  assert.deepEqual(slots[14]?.pageNumbers, [16])

  const plan = buildSpreadViews(pages16)
  assert.equal(plan.totalPrintPages, 16)
  assert.equal(plan.spreads.length, 9)
  assert.equal(plan.spreads[0]?.kind, "cover-solo")
  assert.equal(plan.spreads[1]?.kind, "facing")
  assert.equal(plan.spreads[3]?.kind, "double-spread")
  assert.equal(plan.spreads[8]?.kind, "back-solo")
  assert.equal(plan.pageToSpread[5], 3)
  assert.equal(plan.pageToSpread[6], 4)
  assert.equal(plan.pageToSpread[14], 8)

  const toc = buildTocEntries(pages16)
  assert.deepEqual(
    toc.map((e) => ({ page: e.pageNumber, type: e.pageType, title: e.title })),
    [
      { page: 3, type: "story", title: "About the trip" },
      { page: 5, type: "glance", title: "The trip at a glance" },
      { page: 8, type: "route", title: "The route" },
      { page: 9, type: "opener", title: "The coast" },
      { page: 15, type: "loved", title: "Things we loved" },
    ],
  )
  assert.equal(toc[2]?.spreadIndex, 4)

  const extracted = extractIssuePhotos(pages16)
  assert.equal(extracted.length, 17)
  assert.equal(new Set(extracted.map((p) => p.photoId)).size, 17)
  assert.equal(extracted[0]?.photo.src, "cover.jpg")
  assert.equal(extracted[5]?.printPage, 6)
  assert.equal(extracted[5]?.spreadIndex, 3)

  // Clean 16-page issue should have 0 validation warnings even in printMode
  const warnings = validateMagazineIssue(
    {
      schemaVersion: 1,
      slug: "pt",
      magazineTitle: "Wander",
      issue: "No. 07",
      tripTitle: "Portugal",
      date: "Oct 2026",
      theme: { kind: "named", name: "terracotta" },
      pages: pages16,
    },
    { printMode: true },
  )
  assert.deepEqual(warnings, [])
})

test("validateMagazineIssue flags cover-not-first, back-cover-not-last, duplicates, odd spreads, consecutive heavy, and print multiple-of-4", () => {
  const badIssue: MagazineIssue = {
    schemaVersion: 1,
    slug: "bad-issue",
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: "Test",
    date: "2026",
    theme: { kind: "named", name: "mono" },
    pages: [
      { type: "story", title: "Wrong start", body: "Text" }, // cover-not-first (p1)
      { type: "full-bleed", photo: ph("dup.jpg") }, // p2 (heavy)
      { type: "spread", photo: ph("dup.jpg") }, // p3-4 (odd-page spread + duplicate + facing/consecutive heavy)
      { type: "framed", photo: ph("ok.jpg") }, // p5 (back-cover-not-last)
    ],
  }

  const warnings = validateMagazineIssue(badIssue, { printMode: true })
  const codes = new Set(warnings.map((w) => w.code))
  assert.ok(codes.has("cover-not-first"))
  assert.ok(codes.has("back-cover-not-last"))
  assert.ok(codes.has("duplicate-photo"))
  assert.ok(codes.has("spread-odd-page"))
  assert.ok(codes.has("consecutive-heavy"))
  assert.ok(codes.has("print-multiple-of-4"))

  // Also check facing heavy pair (p2 | p3)
  const facingHeavy: MagazineIssue = {
    schemaVersion: 1,
    slug: "facing-heavy",
    magazineTitle: "Wander",
    issue: "No. 02",
    tripTitle: "Test",
    date: "2026",
    theme: { kind: "named", name: "nordic" },
    pages: [
      { type: "cover", photo: ph("a.jpg") },
      { type: "full-bleed", photo: ph("b.jpg") }, // p2 heavy
      { type: "strips", photos: [ph("c.jpg"), ph("d.jpg")] }, // p3 heavy -> faces p2
      { type: "back-cover", photo: ph("e.jpg") }, // p4
    ],
  }
  const facingWarnings = validateMagazineIssue(facingHeavy)
  assert.ok(facingWarnings.some((w) => w.code === "consecutive-heavy"))
})

test("generateAutoIssue skips #skip, prioritizes #cover/#back/#spread/#fav, orders chronologically, and never duplicates photos", () => {
  const samplePhotos: readonly StudioPhotoEntry[] = [
    {
      filename: "skip-blurry.jpg",
      previewUrl: "/photos/skip-blurry.jpg",
      thumbUrl: "/photos/skip-blurry-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#888888",
      taken: "2026-10-01T09:00:00Z",
      tags: ["skip"],
      caption: "Blurry shot",
    },
    {
      filename: "cover.jpg",
      previewUrl: "/photos/cover.jpg",
      thumbUrl: "/photos/cover-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 48, y: 42 },
      topCalm: true,
      bottomCalm: false,
      averageColor: "#c89060",
      taken: "2026-10-01T10:00:00Z",
      tags: ["cover", "fav"],
      place: "Lisbon",
      caption: "Alfama rooftops",
    },
    {
      filename: "land-04.jpg",
      previewUrl: "/photos/land-04.jpg",
      thumbUrl: "/photos/land-04-t.jpg",
      width: 4000,
      height: 2667,
      ratio: 1.5,
      shape: "landscape",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#9c6b4e",
      taken: "2026-10-01T15:00:00Z",
      tags: [],
      place: "Lisbon",
    },
    {
      filename: "spread.jpg",
      previewUrl: "/photos/spread.jpg",
      thumbUrl: "/photos/spread-t.jpg",
      width: 5000,
      height: 2800,
      ratio: 1.78,
      shape: "panorama",
      focalPoint: { x: 28, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#4a6f47",
      taken: "2026-10-02T17:00:00Z",
      tags: ["spread", "fav"],
      place: "Sintra",
      caption: "Ridge above the valley",
    },
    {
      filename: "us-1.jpg",
      previewUrl: "/photos/us-1.jpg",
      thumbUrl: "/photos/us-1-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 35 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#a08060",
      taken: "2026-10-03T11:00:00Z",
      tags: ["us"],
    },
    {
      filename: "us-2.jpg",
      previewUrl: "/photos/us-2.jpg",
      thumbUrl: "/photos/us-2-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 35 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#807060",
      taken: "2026-10-03T12:00:00Z",
      tags: ["us"],
    },
    {
      filename: "later-fav.jpg",
      previewUrl: "/photos/later-fav.jpg",
      thumbUrl: "/photos/later-fav-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#335577",
      taken: "2026-10-07T18:00:00Z",
      tags: ["fav"],
      place: "Nazaré",
      caption: "Lighthouse cliffs",
    },
    {
      filename: "early-port.jpg",
      previewUrl: "/photos/early-port.jpg",
      thumbUrl: "/photos/early-port-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#446688",
      taken: "2026-10-04T09:00:00Z",
      tags: [],
      place: "Óbidos",
    },
    {
      filename: "food-1.jpg",
      previewUrl: "/photos/food-1.jpg",
      thumbUrl: "/photos/food-1-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#d4a050",
      taken: "2026-10-05T09:00:00Z",
      tags: ["food"],
    },
    {
      filename: "food-2.jpg",
      previewUrl: "/photos/food-2.jpg",
      thumbUrl: "/photos/food-2-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#b47040",
      taken: "2026-10-05T13:00:00Z",
      tags: ["food"],
    },
    {
      filename: "detail-1.jpg",
      previewUrl: "/photos/detail-1.jpg",
      thumbUrl: "/photos/detail-1-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#406090",
      taken: "2026-10-06T10:00:00Z",
      tags: ["detail"],
    },
    {
      filename: "detail-2.jpg",
      previewUrl: "/photos/detail-2.jpg",
      thumbUrl: "/photos/detail-2-t.jpg",
      width: 2400,
      height: 2400,
      ratio: 1,
      shape: "square",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: false,
      averageColor: "#607080",
      taken: "2026-10-06T14:00:00Z",
      tags: ["detail"],
    },
    {
      filename: "wide-1.jpg",
      previewUrl: "/photos/wide-1.jpg",
      thumbUrl: "/photos/wide-1-t.jpg",
      width: 4000,
      height: 2667,
      ratio: 1.5,
      shape: "landscape",
      focalPoint: { x: 50, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#708090",
      taken: "2026-10-08T16:00:00Z",
      tags: [],
      place: "Porto",
    },
    {
      filename: "back.jpg",
      previewUrl: "/photos/back.jpg",
      thumbUrl: "/photos/back-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 60 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#223344",
      taken: "2026-10-11T19:00:00Z",
      tags: ["back"],
    },
  ]

  const brief: StudioTripBrief = {
    slug: "portugal-2026",
    magazineTitle: "Wander",
    issue: "No. 07",
    tripTitle: "Portugal, Coast to Coast",
    date: "October 2026",
    city: "Lisbon",
    country: "Portugal",
    region: "Europe",
    stampCode: "LIS",
    lat: 38.7223,
    lng: -9.1393,
    summary: "Eleven days along the Atlantic coast by train.",
    targetPages: 16,
    theme: { kind: "named", name: "terracotta" },
    routeStops: [
      { place: "Lisbon", when: "Days 1-4", note: "Hills and trams" },
      { place: "Sintra", when: "Day 3", note: "Palaces in haze" },
      { place: "Porto", when: "Days 9-11", note: "River light" },
    ],
    numbers: [
      { value: "11", label: "days" },
      { value: "6", label: "stops" },
      { value: "412", label: "km by train" },
    ],
    aboutTrip: {
      title: "About the trip",
      kicker: "The trip",
      lead: "We landed in Lisbon",
      body: "with one hotel booked and followed the coast north by train.",
    },
    bestWorst: [
      { name: "Anuj", best: "Castle sunset", worst: "Lost bag" },
      { name: "Maya", best: "Empty beach", worst: "6 a.m. train" },
    ],
    thingsWeLoved: [
      { name: "Pastéis de nata", note: "Warm at 9 a.m." },
      { name: "Sardines", note: "Grilled on bread" },
      { name: "Azulejos", note: "Painted tiles" },
      { name: "Wooden trams", note: "Creaking uphill" },
    ],
    credits: [
      { label: "Photos", value: "Anuj" },
      { label: "Design", value: "Wander Studio" },
    ],
  }

  const issue = generateAutoIssue(samplePhotos, brief)
  const parsed = parseMagazineIssue(issue)
  assert.equal(parsed.ok, true)

  const extracted = extractIssuePhotos(issue.pages)
  const srcs = extracted.map((e) => e.photo.src)
  const realSrcs = extracted
    .filter((e) => !isPlaceholderPhoto(e.photo))
    .map((e) => e.photo.src)

  // Skips #skip
  assert.equal(srcs.includes("/photos/skip-blurry.jpg"), false)
  // No duplicate real photos
  assert.equal(new Set(realSrcs).size, realSrcs.length)
  // Honors #cover and #back
  assert.equal(issue.pages[0]?.type, "cover")
  if (issue.pages[0]?.type === "cover") {
    assert.equal(issue.pages[0].photo.src, "/photos/cover.jpg")
  }
  const lastPage = issue.pages[issue.pages.length - 1]
  assert.equal(lastPage?.type, "back-cover")
  if (lastPage?.type === "back-cover") {
    assert.equal(lastPage.photo.src, "/photos/back.jpg")
  }
  // Honors #spread and #fav
  assert.ok(srcs.includes("/photos/spread.jpg"))
  assert.ok(srcs.includes("/photos/later-fav.jpg"))

  // Structural & parity checks
  const warnings = validateMagazineIssue(issue)
  const errorCodes = warnings.map((w) => w.code)
  assert.equal(errorCodes.includes("cover-not-first"), false)
  assert.equal(errorCodes.includes("back-cover-not-last"), false)
  assert.equal(errorCodes.includes("duplicate-photo"), false)
  assert.equal(errorCodes.includes("spread-odd-page"), false)
  assert.equal(errorCodes.includes("consecutive-heavy"), false)

  // Empty photo pool edge case when fillPlaceholders is explicitly disabled
  const emptyIssue = generateAutoIssue(
    samplePhotos.filter((p) => p.tags.includes("skip")),
    brief,
    { fillPlaceholders: false },
  )
  assert.deepEqual(emptyIssue.pages, [])
  assert.equal(parseMagazineIssue(emptyIssue).ok, true)
})

test("generateAutoIssue balances print page count to a multiple of 4 across varied photo counts", () => {
  const makePhotos = (count: number): readonly StudioPhotoEntry[] =>
    Array.from({ length: count }, (_, idx) => {
      const isPortrait = idx % 2 === 0
      const isSpread = idx === 2
      return {
        filename: `img-${String(idx + 1).padStart(2, "0")}.jpg`,
        previewUrl: `/photos/img-${idx + 1}.jpg`,
        thumbUrl: `/photos/img-${idx + 1}-t.jpg`,
        width: isSpread ? 4800 : isPortrait ? 3000 : 4000,
        height: isSpread ? 2700 : isPortrait ? 4000 : 2667,
        ratio: isSpread ? 1.77 : isPortrait ? 0.75 : 1.5,
        shape: isSpread ? "panorama" : isPortrait ? "portrait" : "landscape",
        focalPoint: { x: 50, y: 50 },
        topCalm: idx === 0,
        bottomCalm: idx === count - 1,
        averageColor: "#8c6d53",
        taken: `2026-10-${String((idx % 28) + 1).padStart(2, "0")}T10:00:00Z`,
        tags: idx === 0 ? ["cover"] : isSpread ? ["spread", "fav"] : idx === count - 1 ? ["back"] : [],
        place: idx % 3 === 0 ? `Stop ${idx + 1}` : undefined,
      }
    })

  const scenarios: readonly { readonly count: number; readonly targetPages: number }[] = [
    { count: 5, targetPages: 8 },
    { count: 5, targetPages: 12 },
    { count: 10, targetPages: 12 },
    { count: 10, targetPages: 16 },
    { count: 24, targetPages: 16 },
    { count: 24, targetPages: 24 },
  ]

  for (const { count, targetPages } of scenarios) {
    const brief: StudioTripBrief = {
      slug: `trip-${count}-${targetPages}`,
      magazineTitle: "Wander",
      issue: "No. 08",
      tripTitle: `Trip ${count}`,
      date: "October 2026",
      city: "Kyoto",
      country: "Japan",
      region: "Asia",
      stampCode: "KYO",
      lat: 35.0116,
      lng: 135.7681,
      summary: "Autumn alleys and cedar hills.",
      targetPages,
      theme: { kind: "named", name: "terracotta" },
      routeStops: [
        { place: "Kyoto", when: "Days 1-4" },
        { place: "Nara", when: "Day 5" },
      ],
      numbers: [{ value: String(count), label: "frames" }],
      aboutTrip: { body: "Walking slow streets at dawn." },
      credits: [{ label: "Photos", value: "Anuj" }],
    }

    const issue = generateAutoIssue(makePhotos(count), brief)
    assert.equal(parseMagazineIssue(issue).ok, true)

    const slots = computePageSlots(issue.pages)
    const totalPrintPages = slots[slots.length - 1]?.endPage ?? 0
    assert.equal(
      totalPrintPages % 4,
      0,
      `Expected multiple of 4 print pages for ${count} photos / target ${targetPages}, got ${totalPrintPages}`,
    )

    const warnings = validateMagazineIssue(issue, { printMode: true })
    const parityWarnings = warnings.filter(
      (w) => w.code === "print-multiple-of-4" || w.code === "spread-odd-page",
    )
    assert.deepEqual(
      parityWarnings,
      [],
      `Expected zero multiple-of-4 or spread-parity warnings for ${count} photos / target ${targetPages}`,
    )
  }
})

test("exportIssueToTypst serializes themes, escapes Typst syntax, formats ph() focal points, and supports all 29 layouts", () => {
  assert.equal(escapeTypstString('a\\b"c\nd'), 'a\\\\b\\"c\\nd')
  assert.equal(
    escapeTypstContent("Cost $5 #1 @user [note] *bold* _it_ <tag> `code`"),
    "Cost \\$5 \\#1 \\@user \\[note\\] \\*bold\\* \\_it\\_ \\<tag\\> \\`code\\`",
  )

  assert.equal(
    formatTypstPhoto(ph("a.jpg", { caption: "Hello #world", x: 30, y: 70 })),
    'ph("a.jpg", caption: [Hello \\#world], x: 30%, y: 70%)',
  )
  assert.equal(formatTypstPhoto(ph("plain.jpg")), '"plain.jpg"')

  const fullIssue = makeFullIssue()
  const typst = exportIssueToTypst(fullIssue, {
    photoPathMap: { "p01.jpg": "photos/portugal/p01.jpg" },
  })

  assert.ok(typst.startsWith('#import "magazine.typ": *'))
  assert.ok(typst.includes("theme: themes.terracotta"))
  assert.ok(typst.includes('ph("photos/portugal/p01.jpg", x: 48%, y: 35%)'))
  assert.ok(typst.includes("#cover("))
  assert.ok(typst.includes("#contents(auto,"))
  assert.ok(typst.includes("#story("))
  assert.ok(typst.includes("#lead[We landed in Lisbon]"))
  assert.ok(typst.includes("#spread("))
  assert.ok(typst.includes("#full-bleed("))
  assert.ok(typst.includes("#opener("))
  assert.ok(typst.includes("#hero("))
  assert.ok(typst.includes("#hero-side("))
  assert.ok(typst.includes("#mosaic("))
  assert.ok(typst.includes("#photo-grid("))
  assert.ok(typst.includes("#framed("))
  assert.ok(typst.includes("#duo("))
  assert.ok(typst.includes("#field-notes("))
  assert.ok(typst.includes("#best-worst("))
  assert.ok(typst.includes("#loved("))
  assert.ok(typst.includes("#glance("))
  assert.ok(typst.includes("#route("))
  assert.ok(typst.includes("#quote("))
  assert.ok(typst.includes("#colophon("))
  assert.ok(typst.includes("#back-cover("))
  assert.ok(typst.includes("#blank()"))
  assert.ok(typst.includes("#strips("))
  assert.ok(typst.includes("#bands("))
  assert.ok(typst.includes("#tiles("))
  assert.ok(typst.includes("#inset("))
  assert.ok(typst.includes("#bordered("))
  assert.ok(typst.includes("#pair("))
  assert.ok(typst.includes("#scrapbook("))
  assert.ok(typst.includes("#justified("))

  // Named theme with accentOverride + custom theme
  const customTypst = exportIssueToTypst({
    ...fullIssue,
    theme: {
      kind: "named",
      name: "ocean",
      accentOverride: "#2e6c9e",
    },
    pages: [{ type: "blank" }],
  })
  assert.ok(customTypst.includes('theme: themes.ocean + (accent: "#2e6c9e")'))

  const rawCustomTypst = exportIssueToTypst({
    ...fullIssue,
    theme: {
      kind: "custom",
      colors: {
        accent: "#111111",
        ink: "#222222",
        paper: "#ffffff",
        muted: "#777777",
      },
    },
    pages: [{ type: "blank" }],
  })
  assert.ok(
    rawCustomTypst.includes(
      'theme: (accent: "#111111", ink: "#222222", paper: "#ffffff", muted: "#777777")',
    ),
  )
})

test("loader indexes valid magazine JSON modules and rejects malformed entries safely", () => {
  const validIssue = makeFullIssue()
  const emptyResult = indexMagazineIssues({})
  assert.equal(emptyResult.size, 0)
  assert.equal(getAllMagazineIssues().length, 0)
  assert.equal(getMagazineIssueBySlug("missing-slug"), null)
  assert.equal(getMagazineIssueBySlug("   "), null)

  const originalWarn = console.warn
  const warnings: string[] = []
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "))
  }
  try {
    const indexed = indexMagazineIssues({
      "../../data/magazines/portugal.json": { default: validIssue },
      "../../data/magazines/direct.json": {
        ...validIssue,
        slug: "lisbon-direct",
      },
      "../../data/magazines/broken.json": {
        default: { schemaVersion: 99, slug: "" },
      },
    })

    assert.equal(indexed.size, 2)
    assert.equal(indexed.get(validIssue.slug)?.tripTitle, validIssue.tripTitle)
    assert.equal(indexed.get("lisbon-direct")?.slug, "lisbon-direct")
    assert.equal(warnings.length, 1)
    assert.ok(warnings[0]?.includes("broken.json"))
  } finally {
    console.warn = originalWarn
  }
})

test("createPlaceholderPhoto, schema round-tripping, and placeholder-slot validation work without false duplicate warnings", () => {
  const defaultPh = createPlaceholderPhoto("  Cover · Portrait  ")
  assert.equal(defaultPh.src, "")
  assert.equal(defaultPh.alt, "Cover · Portrait")
  assert.equal(defaultPh.x, 50)
  assert.equal(defaultPh.y, 50)
  assert.equal(defaultPh.width, 1600)
  assert.equal(defaultPh.height, 1200)
  assert.equal(defaultPh.isPlaceholder, true)
  assert.equal(defaultPh.placeholderLabel, "Cover · Portrait")
  assert.equal(defaultPh.placeholderShape, "landscape")
  assert.equal(isPlaceholderPhoto(defaultPh), true)

  const portraitPh = createPlaceholderPhoto("Portrait slot", "portrait")
  assert.equal(portraitPh.width, 1200)
  assert.equal(portraitPh.height, 1600)
  assert.equal(portraitPh.placeholderShape, "portrait")

  const tallPh = createPlaceholderPhoto("Tall slot", "tall")
  assert.equal(tallPh.width, 900)
  assert.equal(tallPh.height, 1800)

  const panoramaPh = createPlaceholderPhoto("Spread slot", "panorama")
  assert.equal(panoramaPh.width, 2400)
  assert.equal(panoramaPh.height, 1000)

  const squarePh = createPlaceholderPhoto("Square slot", "square")
  assert.equal(squarePh.width, 1200)
  assert.equal(squarePh.height, 1200)

  // Valid placeholder issue round-trips through parseMagazineIssue
  const draftIssue: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "draft-roundtrip",
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: "Draft Trip",
    date: "November 2026",
    theme: { kind: "named", name: "ocean" },
    pages: [
      { type: "cover", photo: portraitPh, tagline: "Draft tagline" },
      { type: "framed", photo: defaultPh },
      { type: "back-cover", photo: createPlaceholderPhoto("Back", "portrait") },
    ],
  }

  const parsed = parseMagazineIssue(draftIssue)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(countPlaceholderPhotos(parsed.value), 3)
    const first = parsed.value.pages[0]
    if (first?.type === "cover") {
      assert.equal(first.photo.isPlaceholder, true)
      assert.equal(first.photo.placeholderLabel, "Portrait slot")
      assert.equal(first.photo.placeholderShape, "portrait")
    }
  }

  // Reject empty src when isPlaceholder is not true
  const nonPlaceholderEmptySrc = parseMagazineIssue({
    ...draftIssue,
    pages: [
      { type: "cover", photo: { src: "", alt: "Missing" } },
      { type: "back-cover", photo: ph("back.jpg") },
    ],
  })
  assert.equal(nonPlaceholderEmptySrc.ok, false)
  if (!nonPlaceholderEmptySrc.ok) {
    assert.ok(
      nonPlaceholderEmptySrc.errors.some((e) =>
        e.includes("expected non-empty string"),
      ),
    )
  }

  // Reject invalid placeholderShape
  const invalidShape = parseMagazineIssue({
    ...draftIssue,
    pages: [
      {
        type: "cover",
        photo: {
          src: "",
          alt: "Bad shape",
          isPlaceholder: true,
          placeholderShape: "hexagonal",
        },
      },
      { type: "back-cover", photo: ph("back.jpg") },
    ],
  })
  assert.equal(invalidShape.ok, false)
  if (!invalidShape.ok) {
    assert.ok(
      invalidShape.errors.some((e) =>
        e.includes("placeholderShape: expected valid PhotoShape"),
      ),
    )
  }

  // Multiple empty-src placeholders emit one placeholder-slot warning and ZERO duplicate-photo warnings
  const warnings = validateMagazineIssue(draftIssue)
  const codes = warnings.map((w) => w.code)
  assert.equal(codes.includes("duplicate-photo"), false)
  const placeholderWarnings = warnings.filter(
    (w) => w.code === "placeholder-slot",
  )
  assert.equal(placeholderWarnings.length, 1)
  assert.equal(placeholderWarnings[0]?.severity, "warning")
  assert.ok(placeholderWarnings[0]?.message.includes("3 placeholder photo slots"))
})

test("generateAutoIssue with 0 photos and minimal brief builds valid, well-paced draft issues across 8/12/16/20/24 pages", () => {
  const makeMinimalBrief = (targetPages: number): StudioTripBrief => ({
    slug: `minimal-${targetPages}`,
    magazineTitle: "Wander",
    issue: "No. 09",
    tripTitle: "Minimal Draft",
    date: "December 2026",
    city: "Oaxaca",
    country: "Mexico",
    region: "North America",
    stampCode: "OAX",
    lat: 17.0732,
    lng: -96.7266,
    summary: "",
    targetPages,
    theme: { kind: "named", name: "terracotta" },
    routeStops: [],
    numbers: [],
  })

  for (const targetPages of [8, 12, 16, 20, 24]) {
    // Both default (options omitted) and explicit { fillPlaceholders: true } produce full draft issues
    for (const issue of [
      generateAutoIssue([], makeMinimalBrief(targetPages)),
      generateAutoIssue([], makeMinimalBrief(targetPages), {
        fillPlaceholders: true,
      }),
    ]) {
      const parsed = parseMagazineIssue(issue)
      assert.equal(
        parsed.ok,
        true,
        `Expected parseable issue for targetPages=${targetPages}`,
      )

      const slots = computePageSlots(issue.pages)
      const totalPrintPages = slots[slots.length - 1]?.endPage ?? 0
      assert.equal(totalPrintPages, targetPages)
      assert.equal(totalPrintPages % 4, 0)

      const warnings = validateMagazineIssue(issue, { printMode: true })
      const forbidden = warnings.filter(
        (w) => w.code !== "placeholder-slot",
      )
      assert.deepEqual(
        forbidden,
        [],
        `Unexpected warnings for 0-photo ${targetPages}p issue: ${JSON.stringify(forbidden)}`,
      )

      assert.ok(countPlaceholderPhotos(issue) > 0)
      const serialized = JSON.stringify(issue)
      assert.ok(serialized.includes("[Draft:"))
    }
  }
})

test("generateAutoIssue preserves all user-entered brief fields verbatim including quote without consecutive-heavy warnings", () => {
  const richBrief: StudioTripBrief = {
    slug: "rich-0-photos",
    magazineTitle: "Field & Fold",
    issue: "No. 10",
    tripTitle: "Kyoto in Rain",
    date: "November 2026",
    city: "Kyoto",
    country: "Japan",
    region: "Asia",
    stampCode: "KYO",
    lat: 35.0116,
    lng: 135.7681,
    summary: "Five quiet days of cedar temples and late-night ramen.",
    targetPages: 16,
    theme: { kind: "named", name: "forest" },
    routeStops: [
      { place: "Arashiyama", when: "Day 1", note: "Morning bamboo" },
      { place: "Gion", when: "Day 3", note: "Lantern rain" },
    ],
    numbers: [
      { value: "5", label: "days" },
      { value: "68", label: "km walked" },
    ],
    aboutTrip: {
      title: "Rain on Cedar",
      kicker: "Essay",
      lead: "The rain started",
      body: "before our train cleared Shinagawa and stayed soft all week.",
    },
    bestWorst: [
      { name: "Anuj", best: "Moss garden at dawn", worst: "Soaked sneakers" },
      { name: "Maya", best: "Matcha by the river", worst: "Missed last bus" },
    ],
    thingsWeLoved: [
      { name: "Yudofu", note: "Steaming clay pots" },
      { name: "Wooden bridges", note: "Mist over Katsura" },
      { name: "Paper lanterns", note: "Amber reflections" },
      { name: "Morning trains", note: "Quiet cars" },
    ],
    quote: {
      body: "Rain makes every alley feel twice as old.",
      by: "Notebook, Day 4",
    },
    credits: [
      { label: "Words", value: "Anuj & Maya" },
      { label: "Print", value: "Wander Press" },
    ],
  }

  for (const targetPages of [8, 12, 16, 20, 24]) {
    const issue = generateAutoIssue([], { ...richBrief, targetPages }, {
      fillPlaceholders: true,
    })
    assert.equal(parseMagazineIssue(issue).ok, true)

    const warnings = validateMagazineIssue(issue, { printMode: true })
    const forbidden = warnings.filter((w) => w.code !== "placeholder-slot")
    assert.deepEqual(
      forbidden,
      [],
      `Unexpected warnings with quote for ${targetPages}p: ${JSON.stringify(forbidden)}`,
    )

    const cover = issue.pages.find((p) => p.type === "cover")
    assert.equal(cover?.type === "cover" ? cover.tagline : undefined, richBrief.summary)

    const story = issue.pages.find((p) => p.type === "story")
    assert.equal(story?.type === "story" ? story.title : undefined, "Rain on Cedar")
    assert.equal(
      story?.type === "story" ? story.body : undefined,
      richBrief.aboutTrip?.body,
    )

    const glance = issue.pages.find((p) => p.type === "glance")
    assert.deepEqual(glance?.type === "glance" ? glance.facts : undefined, richBrief.numbers)

    const route = issue.pages.find((p) => p.type === "route")
    assert.deepEqual(route?.type === "route" ? route.stops : undefined, richBrief.routeStops)

    const bw = issue.pages.find((p) => p.type === "best-worst")
    assert.equal(bw?.type === "best-worst" ? bw.people[0]?.best : undefined, "Moss garden at dawn")

    const loved = issue.pages.find((p) => p.type === "loved")
    assert.equal(loved?.type === "loved" ? loved.items.length : 0, 4)
    assert.equal(loved?.type === "loved" ? loved.items[0]?.name : undefined, "Yudofu")

    const quoteIdx = issue.pages.findIndex((p) => p.type === "quote")
    const backIdx = issue.pages.findIndex((p) => p.type === "back-cover")
    assert.ok(quoteIdx > 0 && quoteIdx < backIdx - 1)

    const colophon = issue.pages.find((p) => p.type === "colophon")
    assert.deepEqual(colophon?.type === "colophon" ? colophon.credits : undefined, richBrief.credits)
  }
})

test("generateAutoIssue with partial photos places all non-#skip photos first and reserves #fav from back-cover", () => {
  const twoPhotos: readonly StudioPhotoEntry[] = [
    {
      filename: "cover.jpg",
      previewUrl: "/photos/cover.jpg",
      thumbUrl: "/photos/cover-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 40 },
      topCalm: true,
      bottomCalm: false,
      averageColor: "#334455",
      tags: ["cover"],
    },
    {
      filename: "fav.jpg",
      previewUrl: "/photos/fav.jpg",
      thumbUrl: "/photos/fav-t.jpg",
      width: 3000,
      height: 4000,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#665544",
      tags: ["fav"],
      place: "Sintra",
      caption: "Misty ridge",
    },
    {
      filename: "skip.jpg",
      previewUrl: "/photos/skip.jpg",
      thumbUrl: "/photos/skip-t.jpg",
      width: 4000,
      height: 3000,
      ratio: 1.33,
      shape: "landscape",
      focalPoint: { x: 50, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#999999",
      tags: ["skip"],
    },
  ]

  const partialBrief: StudioTripBrief = {
    slug: "partial-2-photos",
    magazineTitle: "Wander",
    issue: "No. 11",
    tripTitle: "Sintra Weekend",
    date: "May 2026",
    city: "Sintra",
    country: "Portugal",
    region: "Europe",
    stampCode: "SIN",
    lat: 38.7974,
    lng: -9.3904,
    summary: "Two days in coastal fog.",
    targetPages: 12,
    theme: { kind: "named", name: "ocean" },
    routeStops: [{ place: "Sintra", when: "Weekend" }],
    numbers: [],
  }

  const issue = generateAutoIssue(twoPhotos, partialBrief, {
    fillPlaceholders: true,
  })
  assert.equal(parseMagazineIssue(issue).ok, true)

  const extracted = extractIssuePhotos(issue.pages)
  const realSrcs = extracted
    .filter((e) => !isPlaceholderPhoto(e.photo))
    .map((e) => e.photo.src)

  assert.equal(realSrcs.includes("/photos/skip.jpg"), false)
  assert.equal(realSrcs.includes("/photos/cover.jpg"), true)
  assert.equal(realSrcs.includes("/photos/fav.jpg"), true)

  // #fav is placed in an interior feature, NOT consumed on back-cover
  const lastPage = issue.pages[issue.pages.length - 1]
  assert.equal(lastPage?.type, "back-cover")
  if (lastPage?.type === "back-cover") {
    assert.equal(isPlaceholderPhoto(lastPage.photo), true)
    assert.equal(lastPage.photo.placeholderLabel, "Back Cover · Closing portrait")
  }
  const favPage = issue.pages.find(
    (p) =>
      (p.type === "full-bleed" || p.type === "opener") &&
      p.photo.src === "/photos/fav.jpg",
  )
  assert.ok(favPage, "Expected #fav photo on interior full-bleed or opener page")

  const warnings = validateMagazineIssue(issue, { printMode: true })
  const forbidden = warnings.filter((w) => w.code !== "placeholder-slot")
  assert.deepEqual(forbidden, [])
})

test("fillDraftPlaceholders completes incomplete issues without overwriting real photos or copy", () => {
  const brief: StudioTripBrief = {
    slug: "fill-draft",
    magazineTitle: "Wander",
    issue: "No. 12",
    tripTitle: "Alps Draft",
    date: "July 2026",
    city: "Zermatt",
    country: "Switzerland",
    region: "Europe",
    stampCode: "ZER",
    lat: 46.0207,
    lng: 7.7491,
    summary: "High trails above the clouds.",
    targetPages: 8,
    theme: { kind: "named", name: "nordic" },
    routeStops: [],
    numbers: [],
  }

  // Empty pages delegates cleanly while preserving issue metadata
  const emptyDraft: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "custom-slug",
    magazineTitle: "Custom Mag",
    issue: "No. 99",
    tripTitle: "Custom Title",
    date: "August 2026",
    theme: { kind: "named", name: "olive" },
    pages: [],
  }
  const fromEmpty = fillDraftPlaceholders(emptyDraft, brief)
  assert.equal(fromEmpty.slug, "custom-slug")
  assert.equal(fromEmpty.magazineTitle, "Custom Mag")
  assert.equal(fromEmpty.pages[0]?.type, "cover")
  assert.equal(fromEmpty.pages[fromEmpty.pages.length - 1]?.type, "back-cover")
  assert.equal(parseMagazineIssue(fromEmpty).ok, true)

  // Incomplete issue: missing cover, odd-page spread, blank story body, raw empty-src photo, missing back-cover
  const incomplete: MagazineIssue = {
    schemaVersion: MAGAZINE_SCHEMA_VERSION,
    slug: "incomplete-alps",
    magazineTitle: "Wander",
    issue: "No. 12",
    tripTitle: "Alps Draft",
    date: "July 2026",
    theme: { kind: "named", name: "nordic" },
    pages: [
      {
        type: "story",
        title: "First Ascent",
        body: "   ",
        photo: { src: "/photos/real-trail.jpg", alt: "Trail" },
      },
      {
        type: "spread",
        photo: { src: "", alt: "" },
        title: "Ridge Panorama",
      },
      {
        type: "best-worst",
        people: [
          {
            name: "Anuj",
            best: "Glacier sunrise",
            worst: "",
          },
        ],
      },
    ],
  }

  const completed = fillDraftPlaceholders(incomplete, brief)
  assert.equal(parseMagazineIssue(completed).ok, true)

  assert.equal(completed.pages[0]?.type, "cover")
  assert.equal(completed.pages[completed.pages.length - 1]?.type, "back-cover")

  const story = completed.pages.find((p) => p.type === "story")
  assert.equal(story?.type === "story" ? story.title : undefined, "First Ascent")
  assert.equal(
    story?.type === "story" ? story.photo?.src : undefined,
    "/photos/real-trail.jpg",
  )
  assert.ok(story?.type === "story" && story.body.includes("[Draft:"))

  const spread = completed.pages.find((p) => p.type === "spread")
  assert.equal(spread?.type === "spread" ? spread.title : undefined, "Ridge Panorama")
  if (spread?.type === "spread") {
    assert.equal(spread.photo.isPlaceholder, true)
    assert.equal(spread.photo.placeholderShape, "panorama")
    assert.equal(spread.photo.width, 2400)
    assert.equal(spread.photo.height, 1000)
  }

  const bw = completed.pages.find((p) => p.type === "best-worst")
  assert.equal(bw?.type === "best-worst" ? bw.people[0]?.best : undefined, "Glacier sunrise")
  assert.ok(bw?.type === "best-worst" && bw.people[0]?.worst.includes("[Draft:"))

  const slots = computePageSlots(completed.pages)
  const totalPrintPages = slots[slots.length - 1]?.endPage ?? 0
  assert.ok(totalPrintPages >= 8)
  assert.equal(totalPrintPages % 4, 0)

  const warnings = validateMagazineIssue(completed, { printMode: true })
  const forbidden = warnings.filter((w) => w.code !== "placeholder-slot")
  assert.deepEqual(forbidden, [])
})

test("exportIssueToTypst emits none for placeholder photos and valid Typst for full draft issues", () => {
  assert.equal(
    formatTypstPhoto(createPlaceholderPhoto("Cover · Portrait", "portrait")),
    "none",
  )
  assert.equal(
    formatTypstPhoto({ src: "   ", alt: "Empty" }),
    "none",
  )
  assert.equal(
    formatTypstPhoto(ph("missing.jpg"), { "missing.jpg": "" }),
    "none",
  )

  const brief: StudioTripBrief = {
    slug: "typst-draft",
    magazineTitle: "Wander",
    issue: "No. 13",
    tripTitle: "Typst Draft",
    date: "December 2026",
    city: "Lisbon",
    country: "Portugal",
    region: "Europe",
    stampCode: "LIS",
    lat: 38.7223,
    lng: -9.1393,
    summary: "",
    targetPages: 8,
    theme: { kind: "named", name: "terracotta" },
    routeStops: [],
    numbers: [],
  }
  const draft = generateAutoIssue([], brief, { fillPlaceholders: true })
  const typst = exportIssueToTypst(draft)
  assert.ok(typst.startsWith('#import "magazine.typ": *'))
  assert.ok(typst.includes("#cover(none,"))
  assert.ok(typst.includes("#back-cover(none)"))
  assert.ok(typst.includes("[Draft:"))
})

test("generateAutoIssue pacing variations 0..3 produce distinct valid multiple-of-4 drafts for wireframe and real photos", () => {
  assert.equal(AUTO_LAYOUT_VARIATIONS.length, 4)
  assert.equal(normalizeAutoLayoutVariation(undefined), 0)
  assert.equal(normalizeAutoLayoutVariation(4), 0)
  assert.equal(normalizeAutoLayoutVariation(-1), 3)

  const brief: StudioTripBrief = {
    slug: "kyoto-pacing",
    magazineTitle: "Wander",
    issue: "No. 14",
    tripTitle: "Kyoto Autumn",
    date: "November 2026",
    city: "Kyoto",
    country: "Japan",
    region: "Asia",
    stampCode: "KYO",
    lat: 35.0116,
    lng: 135.7681,
    summary: "Temple gardens and evening alleys.",
    targetPages: 16,
    theme: { kind: "named", name: "olive" },
    routeStops: [],
    numbers: [],
  }

  // 1. 0-photo wireframe drafts across variations 0..3
  const defaultDraft = generateAutoIssue([], brief, { fillPlaceholders: true })
  const variationDrafts = ([0, 1, 2, 3] as const).map((variation) =>
    generateAutoIssue([], brief, { fillPlaceholders: true, variation }),
  )

  assert.deepEqual(defaultDraft, variationDrafts[0])

  const sequences = variationDrafts.map((issue) =>
    issue.pages.map((p) => p.type).join(","),
  )
  assert.equal(
    new Set(sequences).size,
    4,
    `Expected 4 distinct wireframe layout sequences, got: ${sequences.join(" | ")}`,
  )

  // Wrap-around determinism
  assert.deepEqual(
    generateAutoIssue([], brief, { fillPlaceholders: true, variation: 4 }),
    variationDrafts[0],
  )
  assert.deepEqual(
    generateAutoIssue([], brief, { fillPlaceholders: true, variation: -1 }),
    variationDrafts[3],
  )

  for (const draftIssue of variationDrafts) {
    assert.equal(parseMagazineIssue(draftIssue).ok, true)
    assert.equal(draftIssue.pages[0]?.type, "cover")
    assert.equal(draftIssue.pages[draftIssue.pages.length - 1]?.type, "back-cover")
    const slots = computePageSlots(draftIssue.pages)
    const totalPrint = slots[slots.length - 1]?.endPage ?? 0
    assert.equal(totalPrint % 4, 0)
    assert.ok(totalPrint >= 16)
    const warnings = validateMagazineIssue(draftIssue, { printMode: true })
    const nonPlaceholder = warnings.filter((w) => w.code !== "placeholder-slot")
    assert.deepEqual(nonPlaceholder, [])
  }

  // 2. Real-photo folder across variations 0..3
  const realPhotos: readonly StudioPhotoEntry[] = [
    {
      filename: "00-skip.jpg",
      previewUrl: "/photos/00-skip.jpg",
      thumbUrl: "/photos/00-skip-t.jpg",
      width: 1600,
      height: 1200,
      ratio: 1.33,
      shape: "landscape",
      focalPoint: { x: 50, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#777777",
      tags: ["skip"],
    },
    {
      filename: "01-cover.jpg",
      previewUrl: "/photos/01-cover.jpg",
      thumbUrl: "/photos/01-cover-t.jpg",
      width: 1200,
      height: 1600,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 40 },
      topCalm: true,
      bottomCalm: false,
      averageColor: "#445533",
      taken: "2026-11-01T08:00:00Z",
      tags: ["cover", "fav"],
      place: "Arashiyama",
    },
    {
      filename: "02-spread.jpg",
      previewUrl: "/photos/02-spread.jpg",
      thumbUrl: "/photos/02-spread-t.jpg",
      width: 2400,
      height: 1200,
      ratio: 2.0,
      shape: "panorama",
      focalPoint: { x: 50, y: 50 },
      topCalm: true,
      bottomCalm: true,
      averageColor: "#556644",
      taken: "2026-11-01T11:00:00Z",
      tags: ["spread", "fav"],
      place: "Kamo River",
    },
    ...Array.from({ length: 14 }, (_, idx): StudioPhotoEntry => {
      const shapes: readonly ("portrait" | "landscape" | "square")[] = [
        "portrait",
        "landscape",
        "square",
      ]
      const shape = shapes[idx % shapes.length]
      return {
        filename: `img-${String(idx + 3).padStart(2, "0")}.jpg`,
        previewUrl: `/photos/img-${String(idx + 3).padStart(2, "0")}.jpg`,
        thumbUrl: `/photos/img-${String(idx + 3).padStart(2, "0")}-t.jpg`,
        width: shape === "portrait" ? 1200 : shape === "square" ? 1200 : 1600,
        height: shape === "portrait" ? 1600 : 1200,
        ratio: shape === "portrait" ? 0.75 : shape === "square" ? 1 : 1.33,
        shape,
        focalPoint: { x: 50, y: 50 },
        topCalm: idx % 2 === 0,
        bottomCalm: idx % 2 === 1,
        averageColor: "#667755",
        taken: `2026-11-02T${String(8 + idx).padStart(2, "0")}:00:00Z`,
        tags: idx === 1 ? ["fav"] : idx % 3 === 0 ? ["food"] : [],
        place: `Stop ${idx + 1}`,
      }
    }),
    {
      filename: "99-back.jpg",
      previewUrl: "/photos/99-back.jpg",
      thumbUrl: "/photos/99-back-t.jpg",
      width: 1200,
      height: 1600,
      ratio: 0.75,
      shape: "portrait",
      focalPoint: { x: 50, y: 50 },
      topCalm: false,
      bottomCalm: true,
      averageColor: "#334422",
      taken: "2026-11-05T19:00:00Z",
      tags: ["back"],
    },
  ]

  const realIssues = ([0, 1, 2, 3] as const).map((variation) =>
    generateAutoIssue(realPhotos, brief, { fillPlaceholders: false, variation }),
  )
  const realSequences = realIssues.map((issue) =>
    issue.pages.map((p) => p.type).join(","),
  )
  assert.equal(
    new Set(realSequences).size,
    4,
    `Expected 4 distinct real-photo layout sequences, got: ${realSequences.join(" | ")}`,
  )

  for (const issue of realIssues) {
    assert.equal(parseMagazineIssue(issue).ok, true)
    assert.equal(issue.pages[0]?.type, "cover")
    assert.equal(issue.pages[issue.pages.length - 1]?.type, "back-cover")
    const serialized = JSON.stringify(issue)
    assert.equal(serialized.includes("00-skip.jpg"), false)
    assert.equal(serialized.includes("/photos/img-04.jpg"), true)
    const warnings = validateMagazineIssue(issue, { printMode: true })
    assert.deepEqual(warnings, [])
  }
})
