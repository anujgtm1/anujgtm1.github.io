import assert from "node:assert/strict"
import test from "node:test"
import {
  MAGAZINE_SCHEMA_VERSION,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type PhotoShape,
} from "../../src/types/magazine.ts"
import {
  LAYOUT_REGISTRY,
  MAGAZINE_PAGE_TYPES,
  MAGAZINE_THEME_NAMES,
  MAGAZINE_THEMES,
  buildSpreadViews,
  buildTocEntries,
  computePageSlots,
  countPlaceholderPhotos,
  extractIssuePhotos,
  getAllMagazineIssues,
  getMagazineIssueBySlug,
  indexMagazineIssues,
  isPlaceholderPhoto,
  parseMagazineIssue,
  resolveMagazineTheme,
  validateMagazineIssue,
} from "../../src/lib/magazine/index.ts"

const PLACEHOLDER_DIMENSIONS: Readonly<
  Record<PhotoShape, { readonly width: number; readonly height: number }>
> = {
  portrait: { width: 1200, height: 1600 },
  tall: { width: 900, height: 1800 },
  landscape: { width: 1600, height: 1200 },
  panorama: { width: 2400, height: 1000 },
  square: { width: 1200, height: 1200 },
}

function placeholderPh(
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

test("placeholder photo schema round-tripping and placeholder-slot validation work without false duplicate warnings", () => {
  const defaultPh = placeholderPh("  Cover · Portrait  ")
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

  const portraitPh = placeholderPh("Portrait slot", "portrait")
  assert.equal(portraitPh.width, 1200)
  assert.equal(portraitPh.height, 1600)
  assert.equal(portraitPh.placeholderShape, "portrait")

  const tallPh = placeholderPh("Tall slot", "tall")
  assert.equal(tallPh.width, 900)
  assert.equal(tallPh.height, 1800)

  const panoramaPh = placeholderPh("Spread slot", "panorama")
  assert.equal(panoramaPh.width, 2400)
  assert.equal(panoramaPh.height, 1000)

  const squarePh = placeholderPh("Square slot", "square")
  assert.equal(squarePh.width, 1200)
  assert.equal(squarePh.height, 1200)

  // Valid placeholder issue round-tripping through parseMagazineIssue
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
      { type: "back-cover", photo: placeholderPh("Back", "portrait") },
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
