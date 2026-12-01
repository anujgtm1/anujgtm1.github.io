import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"
import { deflateSync } from "node:zlib"
import { extractIssuePhotos } from "../../src/lib/magazine/pagination.ts"
import { computePageSlots } from "../../src/lib/magazine/pagination.ts"
import {
  parseMagazineIssue,
  validateMagazineIssue,
} from "../../src/lib/magazine/schema.ts"
import { createDefaultBrief } from "../../src/lib/magazine/studio.ts"

const PORT = 4399
const BASE_URL = `http://127.0.0.1:${PORT}`
const ROOT_DIR = process.cwd()

const FORBIDDEN_TEMPLATE_STRINGS = [
  "All systems normal",
  "Lorem ipsum",
  "astro-sphere",
  "Website build with",
]

const FORBIDDEN_DUMMY_STRINGS = [
  "Invisible Cities",
  "Late Autumn Alleys",
  "Why I Keep a Digital Bookshelf",
  "Field Notes on Building Resilient",
  "Kyoto & Hokkaido",
  "HND",
  "PROTOTYPE PREVIEW",
  "Morning trains and folded paper maps",
  "Why small tools outlast big platforms",
  "PREVIEW PINS",
  "PREVIEW SHELF",
]

let serverProcess = null

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) {
        return
      }
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Timed out waiting for astro preview server at ${url}`)
}

async function fetchText(route) {
  const response = await fetch(`${BASE_URL}${route}`)
  const body = await response.text()
  return { status: response.status, headers: response.headers, body }
}

before(async () => {
  assert.ok(
    existsSync(path.join(ROOT_DIR, "dist", "index.html")),
    "dist/index.html missing — run `npm run build` before `npm run test:e2e`",
  )

  serverProcess = spawn(
    process.execPath,
    [
      path.join(ROOT_DIR, "node_modules", "astro", "astro.js"),
      "preview",
      "--port",
      String(PORT),
      "--host",
      "127.0.0.1",
    ],
    {
      cwd: ROOT_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    },
  )

  await waitForServer(`${BASE_URL}/`)
})

after(async () => {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill("SIGTERM")
    await new Promise((resolve) => {
      serverProcess.once("exit", resolve)
      setTimeout(resolve, 2000)
    })
  }
})

const HTML_ROUTES = [
  "/",
  "/blog/",
  "/photos/",
  "/books/",
  "/travel/",
  "/projects/",
  "/projects/bookbinder-studio/",
  "/projects/travel-planner/",
  "/projects/personal-crm/",
  "/about/",
  "/work/",
  "/now/",
  "/search/",
]

test("all active HTML routes return 200, declare dual color-scheme, and contain zero template or dummy strings", async () => {
  for (const route of HTML_ROUTES) {
    const { status, body } = await fetchText(route)
    assert.equal(status, 200, `Expected 200 for ${route}, got ${status}`)
    assert.ok(
      body.includes('<meta name="color-scheme" content="light dark">'),
      `Missing color-scheme meta tag on ${route}`,
    )
    assert.ok(body.includes("Anuj Gautam"), `Missing author brand on ${route}`)
    for (const forbidden of [...FORBIDDEN_TEMPLATE_STRINGS, ...FORBIDDEN_DUMMY_STRINGS]) {
      assert.ok(
        !body.includes(forbidden),
        `Found forbidden string "${forbidden}" on ${route}`,
      )
    }
  }
})

test("draft blog entries are excluded from static output", async () => {
  const { status } = await fetchText("/blog/2026-04-22-sisyphus-chooses-to-push/")
  assert.equal(status, 404, "Draft blog post should not be built into live routes")
})

test("homepage renders clean borderless split hero, recents, photo/bookshelf portals, atlas band, and real projects without verbose clutter", async () => {
  const { body } = await fetchText("/")
  assert.ok(body.includes("A quiet archive of software, books, and journeys."))
  assert.ok(body.includes("Recent"))
  assert.ok(!body.includes("Recents"))
  assert.ok(!body.includes("INDEX · VOL. 2026"))
  assert.ok(!body.includes("Recent Across the Journal"))
  assert.ok(!body.includes("35MM PLATE ARCHIVE · READY FOR FIRST FRAMES"))
  assert.ok(!body.includes("FRAME 00 · 35MM"))
  assert.ok(!body.includes("SHELF 01 · READY FOR VOLUMES"))
  assert.ok(!body.includes("Coming soon."))
  assert.ok(body.includes('aria-label="All photos"'))
  assert.ok(body.includes("Bookshelf"))
  assert.ok(body.includes('aria-label="All books"'))
  assert.ok(!body.includes("All books →"))
  assert.ok(!body.includes("VOLUMES SHELVED"))
  assert.ok(!body.includes("QUICK MARGINALIA"))
  assert.ok(body.includes('href="/books/#book-'))
  assert.ok(body.includes("Travel Atlas"))
  assert.ok(!body.includes("Places and notes from the road."))
  assert.ok(body.includes('viewBox="0 0 1000 520"'), "Homepage should render the 1000x520 Natural Earth map")
  assert.ok(!body.includes("NATURAL EARTH I"))
  assert.ok(!body.includes("48/48 STATES"))
  assert.ok(body.includes("Lower 48 States"))
  assert.ok(body.includes("48 / 48"))
  assert.ok(body.includes("National Parks"))
  assert.ok(body.includes("50 / 64"))
  assert.ok(!body.includes("swiss-home-atlas-ocean"), "Homepage should no longer render the rough equirectangular ocean pattern")
  assert.ok(!body.includes("EQUIRECTANGULAR PROJECTION"), "Homepage should no longer label the old rough projection")
  assert.ok(!body.includes("<astro-island"), "Homepage static travel map must ship zero framework JS islands")
  assert.ok(body.includes('aria-label="All projects"'))
  assert.ok(!body.includes("All projects →"))
  assert.ok(body.includes("Bookbinder Studio"))
  assert.ok(body.includes("Travel Planner"))
  assert.ok(body.includes("Personal CRM"))
  assert.ok(!body.includes("Read →"))
  assert.ok(!body.includes(">shipped<"))
  assert.ok(!body.includes(">active<"))
  assert.ok(!body.includes("Elsewhere"))
  assert.ok(!body.includes("Always glad to trade"))
  assert.ok(!body.includes("Built with Astro"))
  assert.ok(body.includes('aria-label="Back to top"'))
  assert.ok(body.includes('aria-label="RSS"'))
  assert.ok(body.includes('href="/about"'))
})

test("blog renders clean empty state when no posts are published", async () => {
  const { body } = await fetchText("/blog/")
  assert.ok(body.includes("Nothing here yet."))
  assert.ok(!body.includes("Dispatches · Notes Desk"))
})

test("photos renders empty plate and multi-album gallery bundle with native closedby lightbox without instructional fluff", async () => {
  const { body } = await fetchText("/photos/")
  assert.ok(body.includes("Nothing here yet."))
  assert.ok(!body.includes("CONTACT SHEET · 35MM ARCHIVAL SLEEVE"))
  assert.ok(!body.includes("Select any standalone plate"))
  assert.ok(!body.includes('role="dialog"'))
  assert.ok(!body.includes('aria-modal='))
  assert.ok(body.includes('href="/photos"'))

  // Verify built Astro CSS & PhotoAlbums/PhotoGallery island assets resolve cleanly (zero broken assets)
  const assetRefs = [
    ...body.matchAll(/(?:href|src|component-url|renderer-url)="(\/_astro\/[^"]+)"/g),
  ].map((match) => match[1])
  assert.ok(assetRefs.length > 0, "Photos page should reference built Astro assets")
  for (const assetPath of new Set(assetRefs)) {
    const assetRes = await fetchText(assetPath)
    assert.equal(assetRes.status, 200, `Expected 200 for built asset ${assetPath}`)
  }

  const cssMatch = body.match(/href="(\/_astro\/[^"]+\.css)"/)
  assert.ok(cssMatch?.[1], "Photos page should link built Astro CSS stylesheet")
  const cssRes = await fetchText(cssMatch[1])
  assert.ok(cssRes.body.includes("photo-masonry"), "Built CSS should include .photo-masonry rules")
  assert.ok(cssRes.body.includes("filter-pill-row"), "Built CSS should include .filter-pill-row rules")
  assert.ok(cssRes.body.includes("lightbox-dialog"), "Built CSS should include .lightbox-dialog rules")

  const islandMatch = body.match(/component-url="(\/_astro\/PhotoAlbums\.[^"]+\.js)"/)
  assert.ok(islandMatch?.[1], "Photos page should hydrate PhotoAlbums island")
  const albumsJsRes = await fetchText(islandMatch[1])
  assert.ok(albumsJsRes.body.includes("All Frames"), "PhotoAlbums bundle should include All Frames toggle")
  assert.ok(albumsJsRes.body.includes("Albums"), "PhotoAlbums bundle should include Albums toggle")

  // PhotoAlbums imports PhotoGallery chunk — check PhotoGallery chunk for native closedby lightbox
  const galleryImportMatch = albumsJsRes.body.match(/from"\.\/(PhotoGallery\.[^"]+\.js)"/)
  const galleryChunkPath = galleryImportMatch?.[1]
    ? `/_astro/${galleryImportMatch[1]}`
    : islandMatch[1]
  const galleryJsRes = await fetchText(galleryChunkPath)
  assert.equal(galleryJsRes.status, 200)
  assert.ok(galleryJsRes.body.includes('closedby:"any"') || galleryJsRes.body.includes('closedby="any"') || galleryJsRes.body.includes("closedby"), "PhotoGallery bundle should declare closedby")
  assert.ok(galleryJsRes.body.includes("photo-lightbox-title"), "PhotoGallery bundle should include lightbox title id")
  assert.ok(!galleryJsRes.body.includes('role:"dialog"'), "PhotoGallery bundle must not set redundant role=dialog")
  assert.ok(!galleryJsRes.body.includes("aria-modal"), "PhotoGallery bundle must not set redundant aria-modal")

  const missingAlbum = await fetchText("/photos/nonexistent-album/")
  assert.equal(missingAlbum.status, 404, "Nonexistent photo album route should return 404")
})

test("search indexes essays, projects, books, travel, and photos with Photos filter pill", async () => {
  const { body } = await fetchText("/search/")
  assert.ok(body.includes("Search"))
  assert.ok(body.includes("Photos"))
  assert.ok(
    body.includes("Search essays, projects, books, photos, and travel..."),
    "Search page should advertise photos in search placeholder",
  )
  assert.ok(body.includes("Filter results by category"))
})

test("bookshelf renders imported Goodreads volumes, view controls, native closedby dialog, and Bookbinder Studio link", async () => {
  const { body } = await fetchText("/books/")
  assert.ok(body.includes("Bookshelf"))
  assert.ok(!body.includes("Pull any spine"))
  assert.ok(!body.includes("quick marginalia"))
  assert.ok(!body.includes("Want to bind a physical cover"))
  assert.ok(body.includes('aria-label="Covers view"'))
  assert.ok(body.includes('aria-label="Shelf view"'))
  assert.ok(body.includes('aria-label="Catalog view"'))
  assert.ok(!body.includes('aria-label="Filter books by status"'))
  assert.ok(!body.includes('aria-label="Filter books by year read"'))
  assert.ok(!body.includes('placeholder="Filter..."'))
  assert.ok(!body.includes("Filter books"))
  assert.ok(body.includes("Currently Reading"))
  assert.ok(body.includes("The Brothers Karamazov"))
  assert.ok(body.includes("1984"))
  assert.ok(!body.includes("On the Stack"), "Queued to-read books should not be imported by default")
  assert.ok(body.includes('closedby="any"'))
  assert.ok(body.includes("https://anujgtm.com/Bookbinder/"))
})

test("travel atlas renders lean, borderless World / U.S. atlas with perforated stamp poster frames and Travel Planner link", async () => {
  const { body } = await fetchText("/travel/")
  assert.ok(body.includes("Travel Atlas"))
  assert.ok(body.includes("50 / 64 National Parks"))
  assert.ok(body.includes(">World<"))
  assert.ok(body.includes(">U.S.<"))
  assert.ok(body.includes("Map"))
  assert.ok(body.includes("Poster"))
  assert.ok(body.includes("park-stamp-card"), "Travel page should render postal stamp Poster Mode by default")
  assert.ok(body.includes("Chiricahua"), "Travel page SSR poster view should include Chiricahua")
  assert.ok(body.includes('closedby="any"'))
  assert.ok(!body.includes("Archival World Projection"), "Should not render duplicate old World map")
  assert.ok(!body.includes("No stamps logged yet"), "Should omit empty ledger filler copy")
  assert.ok(!body.includes("Field Atlas · Ready for Stamps"), "Should omit redundant hero kicker")
  assert.ok(!body.includes("Collector’s Edition"), "Should omit poster collector kicker")
  assert.ok(!body.includes("Select any park emblem"), "Should omit poster instruction figcaption")
  assert.ok(body.includes("https://travel.anujgtm.com"))

  // Verify upgraded 3:4 WPA poster stylesheet and client island bundle are emitted cleanly
  const cssMatch = body.match(/href="(\/_astro\/[^"]+\.css)"/)
  assert.ok(cssMatch?.[1], "Travel page should link built Astro CSS stylesheet")
  const cssRes = await fetchText(cssMatch[1])
  assert.equal(cssRes.status, 200)
  assert.ok(cssRes.body.includes("park-emblem--stamp"), "Built CSS should include stamp poster frame styling")
  assert.ok(cssRes.body.includes("park-stamp-paper"), "Built CSS should include perforated stamp paper styling")
  assert.ok(!cssRes.body.includes("park-emblem--unvisited"), "Built CSS should keep all park stamps in full color")
  assert.ok(cssRes.body.includes("park-emblem--sky-night"), "Built CSS should include sky-mood classes")
  assert.ok(cssRes.body.includes("color-mix(in oklab"), "Built CSS should use oklab 6-ink color mixing")

  const islandMatch = body.match(/component-url="(\/_astro\/UnifiedTravelAtlas\.[^"]+\.js)"/)
  assert.ok(islandMatch?.[1], "Travel page should hydrate UnifiedTravelAtlas island")
  const islandRes = await fetchText(islandMatch[1])
  assert.equal(islandRes.status, 200)
  assert.ok(islandRes.body.includes("0 0 180 240"), "UnifiedTravelAtlas bundle should emit 3:4 WPA poster viewBox")
  assert.ok(islandRes.body.includes("park-stamp-card"), "UnifiedTravelAtlas bundle should render postal stamp cards")
  assert.ok(!islandRes.body.includes("parks-search"), "UnifiedTravelAtlas bundle should omit park search filter")
  assert.ok(!islandRes.body.includes("parks-sort"), "UnifiedTravelAtlas bundle should omit park sort control")
  for (const bespokeCode of [
    "ACAD",
    "ARCH",
    "BADL",
    "BIBE",
    "BISC",
    "BLCA",
    "BRCA",
    "CANY",
    "CARE",
    "CAVE",
    "CHIR",
    "CHIS",
    "CONG",
    "CRLA",
    "CUVA",
    "DENA",
    "DEVA",
    "DRTO",
    "EVER",
    "GAAR",
    "GLAC",
    "GLBA",
    "GRBA",
    "GRCA",
    "GRSA",
    "GRSM",
    "GRTE",
    "GUMO",
    "HALE",
    "HAVO",
    "HOSP",
    "INDU",
    "ISRO",
    "JEFF",
    "JOTR",
    "KATM",
    "KEFJ",
    "KICA",
    "KOVA",
    "LACL",
    "LAVO",
    "MACA",
    "MEVE",
    "MORA",
    "NERI",
    "NOCA",
    "NPSA",
    "OLYM",
    "PEFO",
    "PINN",
    "REDW",
    "ROMO",
    "SAGU",
    "SEQU",
    "SHEN",
    "THRO",
    "VIIS",
    "VOYA",
    "WHSA",
    "WICA",
    "WRST",
    "YELL",
    "YOSE",
    "ZION",
  ]) {
    assert.ok(
      islandRes.body.includes(bespokeCode),
      `UnifiedTravelAtlas bundle should include bespoke artwork "${bespokeCode}"`,
    )
  }
})

test("projects, blueprint plates, dossiers, about, work, and /now showcase Anuj's real engineering history and builds", async () => {
  const projectsRes = await fetchText("/projects/")
  assert.ok(projectsRes.body.includes("Bookbinder Studio"))
  assert.ok(!projectsRes.body.includes("Read →"))
  assert.ok(!projectsRes.body.includes(">shipped<"))
  assert.ok(!projectsRes.body.includes(">active<"))
  assert.ok(projectsRes.body.includes("https://anujgtm.com/Bookbinder/"))
  assert.ok(projectsRes.body.includes("PLATE 01 · 1:1 HARDCOVER CASE PATTERN"))
  assert.ok(projectsRes.body.includes("Travel Planner"))
  assert.ok(projectsRes.body.includes("https://travel.anujgtm.com"))
  assert.ok(projectsRes.body.includes("PLATE 02 · MAP-FIRST ROUTE ENGINE"))
  assert.ok(projectsRes.body.includes("Personal CRM"))
  assert.ok(projectsRes.body.includes("https://github.com/anujgtm1/personal-crm"))
  assert.ok(projectsRes.body.includes("PLATE 03 · WEEKLY CALL PICKER"))

  const dossierRes = await fetchText("/projects/bookbinder-studio/")
  assert.ok(dossierRes.body.includes('id="reading-progress"'))
  assert.ok(dossierRes.body.includes('aria-label="Back to all projects"'))

  const aboutRes = await fetchText("/about/")
  assert.ok(aboutRes.body.includes("Engineer, researcher, reader, and occasional bookbinder."))
  assert.ok(!aboutRes.body.includes("ABOUT · ANUJ GAUTAM"))
  assert.ok(!aboutRes.body.includes("FIG. 01 · MONOGRAM SPECIMEN"))
  assert.ok(!aboutRes.body.includes("ARCHIVAL SPECIMEN"))
  assert.ok(!aboutRes.body.includes("calm notebook for all of those threads"))
  assert.ok(aboutRes.body.includes("Google"))
  assert.ok(aboutRes.body.includes("University of Illinois"))
  assert.ok(aboutRes.body.includes("Facebook"))
  assert.ok(aboutRes.body.includes("University of Tennessee"))
  assert.ok(aboutRes.body.includes("Currently"))
  assert.ok(aboutRes.body.includes("Personal CRM"))
  assert.ok(!aboutRes.body.includes("Currently Reading"))
  assert.ok(!aboutRes.body.includes("Next Trip"))

  const workRes = await fetchText("/work/")
  assert.ok(workRes.body.includes("Google"))
  assert.ok(workRes.body.includes("University of Illinois"))
  assert.ok(workRes.body.includes("Facebook"))
  assert.ok(workRes.body.includes("University of Tennessee"))

  const nowRes = await fetchText("/now/")
  assert.ok(nowRes.body.includes("Personal CRM"))
  assert.ok(nowRes.body.includes("Google"))
  assert.ok(!nowRes.body.includes("Currently Reading"))
  assert.ok(!nowRes.body.includes("Next Trip"))
})

test("rss.xml returns valid XML containing real projects and zero dummy or draft entries", async () => {
  const { status, body } = await fetchText("/rss.xml")
  assert.equal(status, 200)
  assert.ok(body.includes("<rss"))
  assert.ok(body.includes("/projects/bookbinder-studio/"))
  assert.ok(body.includes("/projects/travel-planner/"))
  assert.ok(body.includes("/projects/personal-crm/"))
  assert.ok(!body.includes("sisyphus-chooses-to-push"))
  for (const forbidden of FORBIDDEN_DUMMY_STRINGS) {
    assert.ok(!body.includes(forbidden), `Found dummy string "${forbidden}" in /rss.xml`)
  }
})

test("Pages CMS config (.pages.yml) exists and configures all collections and media fields", () => {
  const pagesYmlPath = path.join(ROOT_DIR, ".pages.yml")
  assert.ok(existsSync(pagesYmlPath), ".pages.yml must exist at repository root")
  const content = readFileSync(pagesYmlPath, "utf8")
  for (const required of [
    "public/images/uploads",
    "src/content/blog",
    "heroImage",
    "src/content/books",
    "src/content/travel",
    "coverImage",
    "src/content/projects",
    "src/content/work",
    "src/content/now/current.md",
    "src/content/photos",
    "imageUrl",
    "album",
  ]) {
    assert.ok(content.includes(required), `.pages.yml missing "${required}"`)
  }
})

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to resolve free port")))
        return
      }
      const { port } = address
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

async function stopProcess(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return
  proc.kill("SIGTERM")
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (proc.exitCode === null) {
        proc.kill("SIGKILL")
      }
      resolve()
    }, 3000)
    proc.once("exit", () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

async function fetchJson(url, options) {
  const response = await fetch(url, options)
  const data = await response.json()
  return { status: response.status, headers: response.headers, data }
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC32_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii")
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodeSolidPng(width, height, rgb) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: RGB
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const rowStride = 1 + width * 3
  const raw = Buffer.alloc(rowStride * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride
    raw[rowStart] = 0 // filter: None
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3
      raw[px] = rgb.r
      raw[px + 1] = rgb.g
      raw[px + 2] = rgb.b
    }
  }

  const idat = deflateSync(raw)
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ])
}

async function tryLoadSharp() {
  try {
    const mod = await import("sharp")
    const fn = mod.default
    await fn({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer()
    return fn
  } catch {
    return null
  }
}

async function writePngFixture(sharpFn, filePath, width, height, rgb) {
  if (sharpFn) {
    await sharpFn({
      create: {
        width,
        height,
        channels: 3,
        background: rgb,
      },
    })
      .png()
      .toFile(filePath)
    return
  }
  writeFileSync(filePath, encodeSolidPng(width, height, rgb))
}

test("production build isolates dev-only studio and renders /travel/ cleanly", async () => {
  assert.equal(
    existsSync(path.join(ROOT_DIR, "dist", "studio")),
    false,
    "dist/studio directory must not exist in production build",
  )
  assert.equal(
    existsSync(path.join(ROOT_DIR, "dist", "studio", "index.html")),
    false,
    "dist/studio/index.html must not exist in production build",
  )

  const studioRes = await fetchText("/studio")
  assert.equal(studioRes.status, 404, "GET /studio must return 404 in astro preview")
  const studioSlashRes = await fetchText("/studio/")
  assert.equal(studioSlashRes.status, 404, "GET /studio/ must return 404 in astro preview")
  const studioStatusRes = await fetchText("/__studio/api/status")
  assert.equal(
    studioStatusRes.status,
    404,
    "GET /__studio/api/status must return 404 in astro preview",
  )

  const travelRes = await fetchText("/travel/")
  assert.equal(travelRes.status, 200)
  assert.ok(travelRes.body.includes("<!DOCTYPE html>"))
  assert.ok(travelRes.body.includes("<main"))
  assert.ok(travelRes.body.includes("</main>"))
  assert.ok(travelRes.body.includes("</html>"))
  assert.ok(travelRes.body.includes("Travel Atlas"))
  assert.ok(travelRes.body.includes("UnifiedTravelAtlas"))
  assert.ok(!travelRes.body.includes("[object Object]"))
  assert.ok(!travelRes.body.includes(">NaN<"))
  assert.ok(!travelRes.body.includes(">undefined<"))
})

test("Magazine Studio dev server and API workflow scan, thumbnail, auto-layout, and save-draft cleanly", async () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "magazine-studio-e2e-"))
  const cacheDirPath = path.join(ROOT_DIR, ".studio-cache")
  const cacheDirExistedBefore = existsSync(cacheDirPath)
  const wireframeSlug = "iceland-wireframe-draft"
  const wireframePrintDir = path.join(ROOT_DIR, "print-output", wireframeSlug)
  const wireframePrintDirExistedBefore = existsSync(wireframePrintDir)
  let devServer = null

  try {
    const sharpFn = await tryLoadSharp()

    await writePngFixture(
      sharpFn,
      path.join(tempDir, "01-cover.png"),
      120,
      160,
      { r: 196, g: 98, b: 64 },
    )
    await writePngFixture(
      sharpFn,
      path.join(tempDir, "02-street.png"),
      160,
      120,
      { r: 214, g: 168, b: 92 },
    )
    await writePngFixture(
      sharpFn,
      path.join(tempDir, "03-blurry.png"),
      120,
      120,
      { r: 64, g: 76, b: 90 },
    )

    writeFileSync(
      path.join(tempDir, "notes.txt"),
      [
        "01-cover.png: Sunset over Lisbon rooftops. #cover #fav #day1 #lisbon",
        "02-street.png: Morning tram on the hill. #fav #day2 #porto",
        "03-blurry.png: Pocket shutter test. #skip",
      ].join("\n"),
      "utf8",
    )

    writeFileSync(
      path.join(tempDir, "trip.md"),
      [
        "# Trip brief",
        "",
        "## Basics",
        "- Magazine name: Wander",
        "- Issue: No. 09",
        "- Trip title: Lisbon & Porto E2E",
        "- When: October 2026",
        "- City: Lisbon",
        "- Country: Portugal",
        "- Region: Europe",
        "- Stamp: LIS",
        "- Pages: 8",
        "- Mood: Warm tiles and coastal light.",
        "",
        "## Route",
        "- Lisbon, days 1-3, Hills and trams",
        "- Porto, days 4-5, Riverfront walk",
        "",
        "## Numbers",
        "- 5 days",
        "- 2 cities",
        "",
        "## Article 1: About the trip",
        "Five slow autumn days moving north by train along the Atlantic coast.",
        "",
        "## Anything else",
        '- Quote: "Take the early tram before the hills wake up."',
      ].join("\n"),
      "utf8",
    )

    const devPort = await getFreePort()
    const devBaseUrl = `http://127.0.0.1:${devPort}`
    devServer = spawn(
      process.execPath,
      [
        path.join(ROOT_DIR, "node_modules", "astro", "astro.js"),
        "dev",
        "--port",
        String(devPort),
        "--host",
        "127.0.0.1",
      ],
      {
        cwd: ROOT_DIR,
        stdio: ["ignore", "pipe", "pipe"],
      },
    )

    await waitForServer(`${devBaseUrl}/__studio/api/status`, 45000)

    const studioPageRes = await fetch(`${devBaseUrl}/studio`)
    const studioHtml = await studioPageRes.text()
    assert.equal(studioPageRes.status, 200, "GET /studio must return 200 in dev server")
    assert.ok(
      studioHtml.includes("Magazine Studio (Local)"),
      "Studio page should render Magazine Studio (Local) title",
    )
    assert.ok(
      studioHtml.includes("MagazineStudio"),
      "Studio page should reference MagazineStudio client island",
    )

    const statusRes = await fetchJson(`${devBaseUrl}/__studio/api/status`)
    assert.equal(statusRes.status, 200)
    assert.equal(statusRes.data.ok, true)
    assert.equal(typeof statusRes.data.typstAvailable, "boolean")

    const scanRes = await fetchJson(`${devBaseUrl}/__studio/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: tempDir }),
    })
    assert.equal(scanRes.status, 200)
    assert.equal(scanRes.data.photos.length, 3, "Scan should return all 3 fixture PNGs")

    const byFilename = new Map(
      scanRes.data.photos.map((photo) => [photo.filename, photo]),
    )
    const coverPhoto = byFilename.get("01-cover.png")
    const streetPhoto = byFilename.get("02-street.png")
    const blurryPhoto = byFilename.get("03-blurry.png")

    assert.ok(coverPhoto, "Scan should include 01-cover.png")
    assert.equal(coverPhoto.caption, "Sunset over Lisbon rooftops.")
    assert.deepEqual(coverPhoto.tags, ["cover", "fav"])
    assert.equal(coverPhoto.width, 120)
    assert.equal(coverPhoto.height, 160)
    assert.equal(coverPhoto.shape, "portrait")
    assert.equal(coverPhoto.day, "day1")
    assert.equal(coverPhoto.place, "Lisbon")

    assert.ok(streetPhoto, "Scan should include 02-street.png")
    assert.equal(streetPhoto.caption, "Morning tram on the hill.")
    assert.deepEqual(streetPhoto.tags, ["fav"])
    assert.equal(streetPhoto.width, 160)
    assert.equal(streetPhoto.height, 120)
    assert.equal(streetPhoto.shape, "landscape")
    assert.equal(streetPhoto.day, "day2")
    assert.equal(streetPhoto.place, "Porto")

    assert.ok(blurryPhoto, "Scan should include 03-blurry.png")
    assert.equal(blurryPhoto.caption, "Pocket shutter test.")
    assert.deepEqual(blurryPhoto.tags, ["skip"])
    assert.equal(blurryPhoto.width, 120)
    assert.equal(blurryPhoto.height, 120)
    assert.equal(blurryPhoto.shape, "square")

    assert.equal(scanRes.data.brief.tripTitle, "Lisbon & Porto E2E")
    assert.equal(scanRes.data.brief.magazineTitle, "Wander")
    assert.equal(scanRes.data.brief.issue, "No. 09")
    assert.equal(scanRes.data.brief.city, "Lisbon")
    assert.equal(scanRes.data.brief.country, "Portugal")
    assert.equal(scanRes.data.brief.region, "Europe")
    assert.equal(scanRes.data.brief.stampCode, "LIS")
    assert.equal(scanRes.data.brief.routeStops.length, 2)
    assert.match(coverPhoto.thumbUrl, /&v=\d+/, "Scan should include mtime cache-buster on thumbUrl")
    assert.match(coverPhoto.previewUrl, /&v=\d+/, "Scan should include mtime cache-buster on previewUrl")

    const validThumbRes = await fetch(`${devBaseUrl}${coverPhoto.thumbUrl}`)
    const validThumbBytes = await validThumbRes.arrayBuffer()
    assert.equal(validThumbRes.status, 200)
    const expectedMime = sharpFn ? "image/webp" : "image/jpeg"
    assert.ok(
      validThumbRes.headers.get("content-type")?.includes(expectedMime),
      `Valid thumb should return ${expectedMime}, got ${validThumbRes.headers.get("content-type")}`,
    )
    assert.ok(validThumbBytes.byteLength > 0, "Valid thumb should return non-empty bytes")

    // Updating a photo on disk updates mtime v= URL and yields fresh thumbnail bytes
    await new Promise((resolve) => setTimeout(resolve, 35))
    await writePngFixture(
      sharpFn,
      path.join(tempDir, "01-cover.png"),
      140,
      180,
      { r: 22, g: 118, b: 192 },
    )
    const afterEditScanRes = await fetchJson(`${devBaseUrl}/__studio/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: tempDir }),
    })
    assert.equal(afterEditScanRes.status, 200)
    const editedCover = afterEditScanRes.data.photos.find(
      (photo) => photo.filename === "01-cover.png",
    )
    assert.ok(editedCover, "Re-scan should include updated 01-cover.png")
    assert.match(editedCover.thumbUrl, /&v=\d+/)
    const updatedThumbRes = await fetch(`${devBaseUrl}${editedCover.thumbUrl}`)
    assert.equal(updatedThumbRes.status, 200)
    const updatedThumbBytes = await updatedThumbRes.arrayBuffer()
    assert.notEqual(
      Buffer.compare(Buffer.from(validThumbBytes), Buffer.from(updatedThumbBytes)),
      0,
      "Thumbnail bytes must refresh when photo file changes on disk",
    )

    // SSE live folder watch stream connects with text/event-stream and closes cleanly
    const watchController = new AbortController()
    const watchRes = await fetch(
      `${devBaseUrl}/__studio/api/watch?dir=${encodeURIComponent(tempDir)}`,
      { signal: watchController.signal },
    )
    assert.equal(watchRes.status, 200, "GET /__studio/api/watch must return 200")
    assert.ok(
      watchRes.headers.get("content-type")?.includes("text/event-stream"),
      `Watch endpoint must return text/event-stream, got ${watchRes.headers.get("content-type")}`,
    )
    const reader = watchRes.body?.getReader()
    if (reader) {
      const firstChunk = await reader.read()
      const chunkText = new TextDecoder().decode(firstChunk.value ?? new Uint8Array())
      assert.ok(
        chunkText.includes(": connected"),
        `Expected initial SSE comment, got "${chunkText}"`,
      )
      await reader.cancel().catch(() => {})
    }
    watchController.abort()

    const traversalThumbRes = await fetch(
      `${devBaseUrl}/__studio/api/thumb?dir=${encodeURIComponent(tempDir)}&file=${encodeURIComponent("../package.json")}`,
    )
    assert.equal(
      traversalThumbRes.status,
      400,
      "Path traversal on /__studio/api/thumb must be rejected with 400",
    )

    const traversalOpenRes = await fetchJson(
      `${devBaseUrl}/__studio/api/open-external`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dir: tempDir,
          file: "../package.json",
          action: "finder",
        }),
      },
    )
    assert.equal(
      traversalOpenRes.status,
      400,
      "Path traversal on /__studio/api/open-external must be rejected with 400",
    )

    const autoLayoutRes = await fetchJson(`${devBaseUrl}/__studio/api/auto-layout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: scanRes.data.brief,
        photos: scanRes.data.photos,
      }),
    })
    assert.equal(autoLayoutRes.status, 200)
    const generatedIssue = autoLayoutRes.data.issue
    assert.equal(generatedIssue.schemaVersion, 1)

    const parsedIssue = parseMagazineIssue(generatedIssue)
    assert.equal(
      parsedIssue.ok,
      true,
      `Auto-layout issue must parse cleanly: ${parsedIssue.ok ? "" : parsedIssue.errors.join("; ")}`,
    )
    assert.ok(generatedIssue.pages.length >= 2, "Auto-layout should produce multiple pages")
    assert.equal(generatedIssue.pages[0].type, "cover", "Page 1 must be the cover")
    assert.ok(
      generatedIssue.pages[0].photo.src.includes("01-cover.png"),
      "Cover page must use the #cover photo",
    )

    const issuePhotos = extractIssuePhotos(generatedIssue.pages)
    assert.ok(issuePhotos.length >= 1, "Generated issue should contain placed photos")
    assert.equal(
      issuePhotos.some((item) => item.photo.src.includes("03-blurry.png")),
      false,
      "Generated issue must exclude #skip photo",
    )
    assert.equal(
      JSON.stringify(generatedIssue).includes("03-blurry.png"),
      false,
      "Serialized issue must not reference #skip photo",
    )

    const validationErrors = validateMagazineIssue(generatedIssue).filter(
      (warning) => warning.severity === "error",
    )
    assert.deepEqual(
      validationErrors,
      [],
      "Auto-layout issue must pass validateMagazineIssue with zero errors",
    )

    const updatedSummary = "Updated E2E draft summary."
    const saveDraftRes = await fetchJson(`${devBaseUrl}/__studio/api/save-draft`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dir: tempDir,
        brief: { ...scanRes.data.brief, summary: updatedSummary },
        photos: scanRes.data.photos,
        issue: generatedIssue,
      }),
    })
    assert.equal(saveDraftRes.status, 200)
    assert.equal(saveDraftRes.data.ok, true)

    const draftFilePath = path.join(tempDir, ".magazine-studio.json")
    assert.equal(
      existsSync(draftFilePath),
      true,
      "save-draft must persist .magazine-studio.json inside the photo folder",
    )

    const rescanRes = await fetchJson(`${devBaseUrl}/__studio/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: tempDir }),
    })
    assert.equal(rescanRes.status, 200)
    assert.equal(
      rescanRes.data.brief.summary,
      updatedSummary,
      "Subsequent scan must re-hydrate saved draft brief",
    )
    assert.ok(rescanRes.data.issue, "Subsequent scan must re-hydrate saved draft issue")
    assert.equal(rescanRes.data.issue.schemaVersion, 1)
    assert.equal(rescanRes.data.issue.pages.length, generatedIssue.pages.length)

    // Wireframe Draft Mode: 0 photos + partial brief auto-layout, folderless export-print, and publish guard
    const partialBrief = {
      ...createDefaultBrief(wireframeSlug),
      slug: wireframeSlug,
      tripTitle: "Iceland Wireframe Draft",
      targetPages: 12,
      routeStops: [],
      numbers: [],
    }
    const wireframeLayoutRes = await fetchJson(
      `${devBaseUrl}/__studio/api/auto-layout`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photos: [],
          brief: partialBrief,
          fillPlaceholders: true,
        }),
      },
    )
    assert.equal(wireframeLayoutRes.status, 200)
    const wireframeIssue = wireframeLayoutRes.data.issue
    const parsedWireframe = parseMagazineIssue(wireframeIssue)
    assert.equal(
      parsedWireframe.ok,
      true,
      `Wireframe issue must parse cleanly: ${parsedWireframe.ok ? "" : parsedWireframe.errors.join("; ")}`,
    )
    const wireframeSlots = computePageSlots(wireframeIssue.pages)
    assert.equal(
      wireframeSlots[wireframeSlots.length - 1]?.endPage,
      12,
      "Wireframe auto-layout with targetPages=12 must produce 12 print pages",
    )
    const wireframeErrors = wireframeLayoutRes.data.warnings.filter(
      (w) => w.severity === "error",
    )
    assert.deepEqual(
      wireframeErrors,
      [],
      "Wireframe issue must have zero severity=error warnings",
    )
    assert.ok(
      wireframeLayoutRes.data.warnings.some(
        (w) => w.code === "placeholder-slot",
      ),
      "Wireframe issue must report placeholder-slot informational warning",
    )

    // Pacing variation 1 via /__studio/api/auto-layout produces a distinct valid 12-page wireframe issue
    const variationLayoutRes = await fetchJson(
      `${devBaseUrl}/__studio/api/auto-layout`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photos: [],
          brief: partialBrief,
          fillPlaceholders: true,
          variation: 1,
        }),
      },
    )
    assert.equal(variationLayoutRes.status, 200)
    const variationIssue = variationLayoutRes.data.issue
    assert.equal(parseMagazineIssue(variationIssue).ok, true)
    assert.notEqual(
      variationIssue.pages.map((p) => p.type).join(","),
      wireframeIssue.pages.map((p) => p.type).join(","),
      "Auto-layout variation 1 must differ from default variation 0",
    )
    const variationErrors = variationLayoutRes.data.warnings.filter(
      (w) => w.severity === "error",
    )
    assert.deepEqual(variationErrors, [])

    // Folderless export-print (dir: "") writes .typ with `none` slots and compiles PDFs if Typst is installed
    const wireframePrintRes = await fetchJson(
      `${devBaseUrl}/__studio/api/export-print`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dir: "",
          issue: wireframeIssue,
          sheet: "letter",
        }),
      },
    )
    assert.equal(wireframePrintRes.status, 200)
    assert.equal(wireframePrintRes.data.ok, true)
    assert.ok(
      wireframePrintRes.data.files.includes(`${wireframeSlug}.typ`),
      "Folderless export-print must write .typ file",
    )
    const typContent = readFileSync(
      path.join(wireframePrintRes.data.outputDir, `${wireframeSlug}.typ`),
      "utf8",
    )
    assert.ok(
      typContent.includes("none"),
      "Wireframe .typ export must emit none for placeholder slots",
    )
    if (wireframePrintRes.data.typstAvailable === true) {
      assert.ok(
        wireframePrintRes.data.files.includes(`${wireframeSlug}.pdf`),
        "Typst must compile screen PDF for wireframe draft",
      )
      assert.ok(
        wireframePrintRes.data.files.includes(`${wireframeSlug}-print.pdf`),
        "Typst must compile print PDF for wireframe draft",
      )
      assert.ok(
        wireframePrintRes.data.files.includes(`${wireframeSlug}-booklet.pdf`),
        "Typst must compile booklet PDF for wireframe draft",
      )
    }

    // Publish guard blocks placeholder-filled issue with HTTP 400 and non-zero placeholderCount
    const blockedPublishRes = await fetchJson(
      `${devBaseUrl}/__studio/api/publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dir: tempDir,
          brief: partialBrief,
          issue: wireframeIssue,
        }),
      },
    )
    assert.equal(
      blockedPublishRes.status,
      400,
      "Publishing placeholder-filled issue without allowPlaceholders must return 400",
    )
    assert.ok(
      typeof blockedPublishRes.data.placeholderCount === "number" &&
        blockedPublishRes.data.placeholderCount > 0,
      "Blocked publish response must include non-zero placeholderCount",
    )
  } finally {
    await stopProcess(devServer)
    rmSync(tempDir, { recursive: true, force: true })
    if (!cacheDirExistedBefore) {
      rmSync(cacheDirPath, { recursive: true, force: true })
    }
    if (!wireframePrintDirExistedBefore) {
      rmSync(wireframePrintDir, { recursive: true, force: true })
    }
  }
})
