import type { AstroIntegration } from "astro"
import type { IncomingMessage, ServerResponse } from "node:http"
import type { Plugin, ViteDevServer } from "vite"
import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import fsSync from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import type SharpFactory from "sharp"
import {
  assertNever,
  classifyPhotoShape,
  countPlaceholderPhotos,
  createDefaultBrief,
  exportIssueToTypst,
  formatTravelMarkdown,
  generateAutoIssue,
  isLoopbackAddress,
  isPlaceholderPhoto,
  isSafeChildFilename,
  isValidSlug,
  parseMagazineIssue,
  parseNotesTxt,
  parseStudioProjectState,
  parseTripMd,
  sanitizeSlug,
  suggestThemeFromColors,
  validateMagazineIssue,
} from "../lib/magazine/index.ts"
import {
  MAGAZINE_SCHEMA_VERSION,
  type BestWorstPerson,
  type FieldNoteItem,
  type LovedItem,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePhoto,
  type MagazineThemeSpec,
  type StudioPhotoEntry,
  type StudioProjectState,
  type StudioTripBrief,
} from "../types/magazine.ts"
import { parseExifBuffer, resolveSafeChildPath } from "./studioExif.ts"

const execFileAsync = promisify(execFile)

type SharpModule = typeof SharpFactory

let cachedSharp: SharpModule | null | undefined

async function getSharp(): Promise<SharpModule | null> {
  if (cachedSharp !== undefined) return cachedSharp
  try {
    const mod = await import("sharp")
    const fn = mod.default
    // Verify native runtime loads cleanly (handles missing optional @img/* binaries)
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
    cachedSharp = fn
    return fn
  } catch {
    cachedSharp = null
    return null
  }
}

const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
])

const HEIC_EXTENSIONS: ReadonlySet<string> = new Set([".heic", ".heif"])

const TYPST_DIRECT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".svg",
])

const DEFAULT_SAMPLE_CANDIDATE = "~/Projects/travel-magazine/photos"

const AFFINITY_APP_CANDIDATES: readonly string[] = [
  "Affinity",
  "Affinity Photo 2",
  "Affinity Photo",
  "Affinity Publisher 2",
  "Affinity Designer 2",
] as const

const SHEET_DIMENSIONS_IN: Readonly<Record<string, readonly [number, number]>> = {
  letter: [11, 8.5],
  tabloid: [17, 11],
  a4: [11.69, 8.27],
  a3: [16.54, 11.69],
  superb: [19, 13],
  a3plus: [19, 12.95],
}

function expandTilde(input: string): string {
  const trimmed = input.trim()
  if (trimmed === "~") return os.homedir()
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2))
  }
  return trimmed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.setHeader("Cache-Control", "no-store")
  res.end(body)
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let totalBytes = 0
  const maxBytes = 16 * 1024 * 1024

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    totalBytes += buf.length
    if (totalBytes > maxBytes) {
      throw new Error("Request body too large")
    }
    chunks.push(buf)
  }

  const text = Buffer.concat(chunks).toString("utf8").trim()
  if (!text) return {}
  return JSON.parse(text) as unknown
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

async function isDirectory(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath)
    return stat.isDirectory()
  } catch {
    return false
  }
}

async function checkTypstAvailable(): Promise<boolean> {
  try {
    await execFileAsync("typst", ["--version"], { timeout: 5000 })
    return true
  } catch {
    return false
  }
}

function toHexColor(r: number, g: number, b: number): string {
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0")
  return `#${ch(r)}${ch(g)}${ch(b)}`
}

async function ensureReadableImagePath(
  sourcePath: string,
  cacheDir: string,
  sharpFn: SharpModule | null,
): Promise<string> {
  const ext = path.extname(sourcePath).toLowerCase()
  if (sharpFn) {
    try {
      await sharpFn(sourcePath).metadata()
      return sourcePath
    } catch (err) {
      if (!HEIC_EXTENSIONS.has(ext) || process.platform !== "darwin") {
        throw err
      }
    }
  } else if (!HEIC_EXTENSIONS.has(ext) && ext !== ".webp" && ext !== ".avif") {
    return sourcePath
  }

  if (process.platform !== "darwin") {
    throw new Error(`Unable to decode image ${path.basename(sourcePath)} without sharp`)
  }

  const stat = await fs.stat(sourcePath)
  const key = createHash("sha1")
    .update(`${sourcePath}:${stat.mtimeMs}:${stat.size}`)
    .digest("hex")
    .slice(0, 16)
  const heicCacheDir = path.join(cacheDir, "heic")
  const outPath = path.join(heicCacheDir, `${key}.jpg`)
  if (await pathExists(outPath)) {
    return outPath
  }

  await fs.mkdir(heicCacheDir, { recursive: true })
  await execFileAsync("sips", ["-s", "format", "jpeg", sourcePath, "--out", outPath], {
    timeout: 20000,
  })
  return outPath
}

function extractJpegExifSegment(buf: Buffer): Buffer | undefined {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return undefined
  let offset = 2
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break
    const marker = buf[offset + 1]
    if (marker === 0xda || marker === 0xd9) break
    const segLen = buf.readUInt16BE(offset + 2)
    if (segLen < 2 || offset + 2 + segLen > buf.length) break
    if (
      marker === 0xe1 &&
      buf.subarray(offset + 4, offset + 10).toString("ascii") === "Exif\0\0"
    ) {
      return buf.subarray(offset + 4, offset + 2 + segLen)
    }
    offset += 2 + segLen
  }
  return undefined
}

async function readSipsDimensions(
  filePath: string,
): Promise<{ readonly width: number; readonly height: number }> {
  const { stdout } = await execFileAsync(
    "sips",
    ["-g", "pixelWidth", "-g", "pixelHeight", filePath],
    { timeout: 10000 },
  )
  const wMatch = /pixelWidth:\s*(\d+)/.exec(stdout)
  const hMatch = /pixelHeight:\s*(\d+)/.exec(stdout)
  return {
    width: wMatch ? Number.parseInt(wMatch[1], 10) : 1200,
    height: hMatch ? Number.parseInt(hMatch[1], 10) : 800,
  }
}

function computeStripCalmness(
  data: Buffer,
  width: number,
  channels: number,
  startRow: number,
  endRow: number,
): boolean {
  if (width < 4 || endRow <= startRow) return true
  const lumas: number[] = []
  for (let y = startRow; y < endRow; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = (y * width + x) * channels
      const r = data[idx] ?? 0
      const g = data[idx + 1] ?? r
      const b = data[idx + 2] ?? r
      lumas.push(0.299 * r + 0.587 * g + 0.114 * b)
    }
  }
  if (lumas.length === 0) return true
  const mean = lumas.reduce((acc, v) => acc + v, 0) / lumas.length
  const variance =
    lumas.reduce((acc, v) => acc + (v - mean) ** 2, 0) / lumas.length
  const stdev = Math.sqrt(variance)
  return stdev < 34
}

function computeFocalPointHeuristic(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): { readonly x: number; readonly y: number } {
  if (width < 6 || height < 6) return { x: 50, y: 50 }
  let tx = 0
  let ty = 0
  let total = 0

  const lumaAt = (x: number, y: number): number => {
    const idx = (y * width + x) * channels
    const r = data[idx] ?? 0
    const g = data[idx + 1] ?? r
    const b = data[idx + 2] ?? r
    return 0.299 * r + 0.587 * g + 0.114 * b
  }

  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const idx = (y * width + x) * channels
      const r = data[idx] ?? 0
      const g = data[idx + 1] ?? r
      const b = data[idx + 2] ?? r
      const maxC = Math.max(r, g, b)
      const minC = Math.min(r, g, b)
      const sat = maxC > 0 ? ((maxC - minC) / maxC) * 255 : 0
      const gx = Math.abs(lumaAt(x + 1, y) - lumaAt(x - 1, y))
      const gy = Math.abs(lumaAt(x, y + 1) - lumaAt(x, y - 1))
      const edge = gx + gy
      const cx = x / width - 0.5
      const cy = y / height - 0.5
      const bias = 1 - 0.55 * (cx * cx + cy * cy)
      const weight = (edge + sat * 0.35) * bias
      const w2 = weight * weight
      tx += w2 * x
      ty += w2 * y
      total += w2
    }
  }

  if (total <= 0) return { x: 50, y: 50 }
  return {
    x: Math.max(10, Math.min(90, Math.round((100 * tx) / total / width))),
    y: Math.max(10, Math.min(90, Math.round((100 * ty) / total / height))),
  }
}

async function analyzePhotoFile(
  dir: string,
  filename: string,
  cacheDir: string,
  sharpFn: SharpModule | null,
): Promise<{ readonly photo: StudioPhotoEntry; readonly dominantColor: string }> {
  const filePath = resolveSafeChildPath(dir, filename)
  if (!filePath) {
    throw new Error(`Invalid photo path: ${filename}`)
  }

  const stat = await fs.stat(filePath)
  const mtimeVersion = Math.round(stat.mtimeMs)
  const readablePath = await ensureReadableImagePath(filePath, cacheDir, sharpFn)
  const dirParam = encodeURIComponent(dir)
  const fileParam = encodeURIComponent(filename)

  if (!sharpFn) {
    const dims = await readSipsDimensions(readablePath)
    const rawBytes = await fs.readFile(readablePath)
    const exif = parseExifBuffer(extractJpegExifSegment(rawBytes))
    const width = dims.width
    const height = dims.height
    const ratio = height > 0 ? Number((width / height).toFixed(3)) : 1
    const shape = classifyPhotoShape(width, height)
    const taken = exif.taken ?? stat.mtime.toISOString()

    return {
      photo: {
        filename,
        thumbUrl: `/__studio/api/thumb?dir=${dirParam}&file=${fileParam}&w=480&v=${mtimeVersion}`,
        previewUrl: `/__studio/api/image?dir=${dirParam}&file=${fileParam}&v=${mtimeVersion}`,
        width,
        height,
        ratio,
        shape,
        focalPoint: { x: 50, y: 50 },
        topCalm: true,
        bottomCalm: true,
        averageColor: "#8a7b6c",
        taken,
        ...(exif.camera ? { camera: exif.camera } : {}),
        ...(exif.gps ? { gps: exif.gps } : {}),
        tags: [],
      },
      dominantColor: "#8a7b6c",
    }
  }

  const baseSharp = sharpFn(readablePath)
  const meta = await baseSharp.metadata()
  const exif = parseExifBuffer(meta.exif)

  const rawWidth = meta.width ?? 1200
  const rawHeight = meta.height ?? 800
  const orientation = meta.orientation ?? 1
  const swapsAxes = orientation >= 5 && orientation <= 8
  const width = swapsAxes ? rawHeight : rawWidth
  const height = swapsAxes ? rawWidth : rawHeight
  const ratio = height > 0 ? Number((width / height).toFixed(3)) : 1
  const shape = classifyPhotoShape(width, height)

  const smallPipeline = sharpFn(readablePath)
    .rotate()
    .resize(96, 96, { fit: "inside" })
    .removeAlpha()

  const [smallStats, smallRaw] = await Promise.all([
    smallPipeline.clone().stats(),
    smallPipeline.clone().raw().toBuffer({ resolveWithObject: true }),
  ])

  const channels = smallRaw.info.channels
  const sw = smallRaw.info.width
  const sh = smallRaw.info.height
  const topRows = Math.max(2, Math.round(sh * 0.22))
  const bottomStart = Math.max(0, sh - topRows)

  const topCalm = computeStripCalmness(smallRaw.data, sw, channels, 0, topRows)
  const bottomCalm = computeStripCalmness(
    smallRaw.data,
    sw,
    channels,
    bottomStart,
    sh,
  )
  const focalPoint = computeFocalPointHeuristic(smallRaw.data, sw, sh, channels)

  const c0 = smallStats.channels[0]?.mean ?? 128
  const c1 = smallStats.channels[1]?.mean ?? c0
  const c2 = smallStats.channels[2]?.mean ?? c0
  const averageColor = toHexColor(c0, c1, c2)
  const dominantColor = toHexColor(
    smallStats.dominant.r,
    smallStats.dominant.g,
    smallStats.dominant.b,
  )

  const taken = exif.taken ?? stat.mtime.toISOString()

  return {
    photo: {
      filename,
      thumbUrl: `/__studio/api/thumb?dir=${dirParam}&file=${fileParam}&w=480&v=${mtimeVersion}`,
      previewUrl: `/__studio/api/image?dir=${dirParam}&file=${fileParam}&v=${mtimeVersion}`,
      width,
      height,
      ratio,
      shape,
      focalPoint,
      topCalm,
      bottomCalm,
      averageColor,
      taken,
      ...(exif.camera ? { camera: exif.camera } : {}),
      ...(exif.gps ? { gps: exif.gps } : {}),
      tags: [],
    },
    dominantColor,
  }
}

async function getOrCreateCachedImage(
  dir: string,
  filename: string,
  width: number,
  quality: number,
  cacheDir: string,
): Promise<{ readonly buffer: Buffer; readonly contentType: string }> {
  const filePath = resolveSafeChildPath(dir, filename)
  if (!filePath) {
    throw new Error("Invalid file path")
  }
  const stat = await fs.stat(filePath)
  if (!stat.isFile()) {
    throw new Error("Not a file")
  }

  const sharpFn = await getSharp()
  const extOut = sharpFn ? "webp" : "jpg"
  const contentType = sharpFn ? "image/webp" : "image/jpeg"

  const mtimeVersion = Math.round(stat.mtimeMs)
  const hash = createHash("sha1")
    .update(`${filePath}:${mtimeVersion}:${stat.mtimeMs}:${stat.size}:${width}:${quality}:${extOut}`)
    .digest("hex")
    .slice(0, 20)
  const bucketDir = path.join(cacheDir, "images")
  const cachePath = path.join(bucketDir, `${hash}.${extOut}`)

  if (await pathExists(cachePath)) {
    return { buffer: await fs.readFile(cachePath), contentType }
  }

  const readablePath = await ensureReadableImagePath(filePath, cacheDir, sharpFn)
  await fs.mkdir(bucketDir, { recursive: true })

  if (sharpFn) {
    const buffer = await sharpFn(readablePath)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()
    await fs.writeFile(cachePath, buffer)
    return { buffer, contentType }
  }

  await execFileAsync(
    "sips",
    ["-Z", String(width), "-s", "format", "jpeg", readablePath, "--out", cachePath],
    { timeout: 20000 },
  )
  return { buffer: await fs.readFile(cachePath), contentType }
}

function resolveFilenameFromPhotoSrc(src: string): string | null {
  if (src.startsWith("/__studio/api/")) {
    try {
      const url = new URL(src, "http://localhost")
      const file = url.searchParams.get("file")
      if (file && isSafeChildFilename(file)) return file
    } catch {
      return null
    }
  }
  const base = path.basename(src)
  return isSafeChildFilename(base) ? base : null
}

function mapMagazinePagePhotos(
  page: MagazinePage,
  mapper: (photo: MagazinePhoto) => MagazinePhoto,
): MagazinePage {
  switch (page.type) {
    case "cover":
    case "spread":
    case "full-bleed":
    case "opener":
    case "framed":
    case "back-cover":
    case "bordered":
      return { ...page, photo: mapper(page.photo) }
    case "contents":
    case "story":
    case "glance":
    case "quote":
    case "colophon":
      return page.photo ? { ...page, photo: mapper(page.photo) } : page
    case "route":
      return page.map ? { ...page, map: mapper(page.map) } : page
    case "hero":
    case "hero-side":
      return {
        ...page,
        main: mapper(page.main),
        photos: page.photos.map(mapper),
      }
    case "mosaic":
    case "photo-grid":
    case "strips":
    case "bands":
    case "tiles":
    case "scrapbook":
    case "justified":
      return { ...page, photos: page.photos.map(mapper) }
    case "duo":
    case "pair":
      return {
        ...page,
        first: mapper(page.first),
        second: mapper(page.second),
      }
    case "inset":
      return {
        ...page,
        main: mapper(page.main),
        small: mapper(page.small),
      }
    case "field-notes":
      return {
        ...page,
        items: page.items.map(
          (item): FieldNoteItem => ({ ...item, photo: mapper(item.photo) }),
        ),
      }
    case "best-worst":
      return {
        ...page,
        ...(page.photo ? { photo: mapper(page.photo) } : {}),
        people: page.people.map(
          (person): BestWorstPerson =>
            person.photo
              ? { ...person, photo: mapper(person.photo) }
              : person,
        ),
      }
    case "loved":
      return {
        ...page,
        items: page.items.map(
          (item): LovedItem => ({ ...item, photo: mapper(item.photo) }),
        ),
      }
    case "blank":
      return page
    default:
      return assertNever(page, "Unhandled MagazinePage in mapMagazinePagePhotos")
  }
}

function collectPagePhotoRefs(pages: readonly MagazinePage[]): readonly MagazinePhoto[] {
  const photos: MagazinePhoto[] = []
  for (const page of pages) {
    mapMagazinePagePhotos(page, (p) => {
      photos.push(p)
      return p
    })
  }
  return photos
}

function refreshIssuePhotoVersions(
  issue: MagazineIssue,
  photos: readonly StudioPhotoEntry[],
): MagazineIssue {
  const previewByFilename = new Map<string, string>()
  for (const entry of photos) {
    previewByFilename.set(entry.filename, entry.previewUrl)
  }
  return {
    ...issue,
    pages: issue.pages.map((page) =>
      mapMagazinePagePhotos(page, (photo) => {
        if (!photo.src.startsWith("/__studio/api/")) return photo
        const filename = resolveFilenameFromPhotoSrc(photo.src)
        if (!filename) return photo
        const nextSrc = previewByFilename.get(filename)
        return nextSrc && nextSrc !== photo.src ? { ...photo, src: nextSrc } : photo
      }),
    ),
  }
}

function resolveSheetDimensions(sheetName: string | undefined): readonly [number, number] {
  const normalized = (sheetName ?? "letter").trim().toLowerCase()
  const preset = SHEET_DIMENSIONS_IN[normalized]
  if (preset) return preset
  const match = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(normalized)
  if (match) {
    const a = Number.parseFloat(match[1])
    const b = Number.parseFloat(match[2])
    if (a > 0 && b > 0) {
      return [Math.max(a, b), Math.min(a, b)]
    }
  }
  return SHEET_DIMENSIONS_IN["letter"]
}

async function buildSaddleStitchBooklet(args: {
  readonly outputDir: string
  readonly slug: string
  readonly fontsDir: string
  readonly sheetName?: string
}): Promise<{ readonly pageCount: number; readonly bookletFile: string }> {
  const { outputDir, slug, fontsDir, sheetName } = args
  const typFile = `${slug}.typ`
  const screenPdf = `${slug}.pdf`
  const bookletPdf = `${slug}-booklet.pdf`

  const pdfBytes = await fs.readFile(path.join(outputDir, screenPdf))
  const pdfAscii = pdfBytes.toString("latin1")
  const mediaMatch = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(pdfAscii)
  const pw = mediaMatch ? Number.parseFloat(mediaMatch[1]) / 72 : 8.5
  const ph = mediaMatch ? Number.parseFloat(mediaMatch[2]) / 72 : 11

  const [sw, sh] = resolveSheetDimensions(sheetName)
  const bleedIn = 0.125
  const roomIn = 0.45
  const trimMode =
    sw >= 2 * pw + 2 * (bleedIn + roomIn) && sh >= ph + 2 * (bleedIn + roomIn)

  const svgRelDir = `_booklet_pages_${process.pid}`
  const svgAbsDir = path.join(outputDir, svgRelDir)
  await fs.mkdir(svgAbsDir, { recursive: true })
  const impName = `_booklet_${process.pid}.typ`
  const impPath = path.join(outputDir, impName)

  try {
    const compileArgs = [
      "compile",
      "--font-path",
      fontsDir,
      ...(trimMode ? ["--input", `bleed=${bleedIn}in`] : []),
      typFile,
      path.join(svgRelDir, "p{0p}.svg"),
    ]
    await execFileAsync("typst", compileArgs, { cwd: outputDir, timeout: 60000 })

    const svgFiles = (await fs.readdir(svgAbsDir))
      .filter((f) => f.endsWith(".svg"))
      .sort((a, b) => a.localeCompare(b))
    const pageCount = svgFiles.length
    if (pageCount <= 0) {
      throw new Error("Compiled PDF has zero pages")
    }

    const order: Array<number | null> = []
    for (let i = 1; i <= pageCount; i += 1) order.push(i)
    if (pageCount % 4 !== 0) {
      const padCount = 4 - (pageCount % 4)
      const last = order.pop() ?? pageCount
      for (let i = 0; i < padCount; i += 1) order.push(null)
      order.push(last)
    }

    const m = order.length
    const sides: Array<readonly [number | null, number | null]> = []
    for (let i = 0; i < m / 4; i += 1) {
      sides.push([order[m - 1 - 2 * i] ?? null, order[2 * i] ?? null])
      sides.push([order[2 * i + 1] ?? null, order[m - 2 - 2 * i] ?? null])
    }

    const body: string[] = [`#set page(width: ${sw}in, height: ${sh}in, margin: 0pt)`]

    if (trimMode) {
      const x = (sw - 2 * pw) / 2
      const y = (sh - ph) / 2
      const slot = (pg: number | null, left: boolean): string => {
        if (pg === null) return ""
        const svgName = svgFiles[pg - 1]
        if (!svgName) return ""
        const img = `image("${svgRelDir}/${svgName}", width: ${pw + 2 * bleedIn}in)`
        if (left) {
          return `#place(top + left, dx: ${x - bleedIn}in, dy: ${y - bleedIn}in, box(width: ${pw + bleedIn}in, height: ${ph + 2 * bleedIn}in, clip: true, ${img}))`
        }
        return `#place(top + left, dx: ${x + pw}in, dy: ${y - bleedIn}in, box(width: ${pw + bleedIn}in, height: ${ph + 2 * bleedIn}in, clip: true, place(dx: ${-bleedIn}in, ${img})))`
      }

      const markLen = 0.25
      const offset = bleedIn + 0.06
      const marks: string[] = []
      for (const [cx, sx] of [
        [x, -1],
        [x + 2 * pw, 1],
      ] as const) {
        for (const [cy, sy] of [
          [y, -1],
          [y + ph, 1],
        ] as const) {
          const hx = cx + (sx > 0 ? offset : -offset - markLen)
          const vy = cy + (sy > 0 ? offset : -offset - markLen)
          marks.push(
            `#place(top + left, dx: ${hx}in, dy: ${cy}in, line(length: ${markLen}in, stroke: 0.4pt))`,
          )
          marks.push(
            `#place(top + left, dx: ${cx}in, dy: ${vy}in, line(angle: 90deg, length: ${markLen}in, stroke: 0.4pt))`,
          )
        }
      }
      for (const cy of [y - offset - markLen, y + ph + offset]) {
        marks.push(
          `#place(top + left, dx: ${x + pw}in, dy: ${cy}in, line(angle: 90deg, length: ${markLen}in, stroke: (thickness: 0.4pt, dash: "dashed")))`,
        )
      }
      const marksBlock = marks.join("\n")

      sides.forEach(([leftPage, rightPage], idx) => {
        if (idx > 0) body.push("#pagebreak()")
        body.push(slot(leftPage, true), slot(rightPage, false), marksBlock, "#box()")
      })
    } else {
      const slot = (pg: number | null, dx: number): string => {
        if (pg === null) return ""
        const svgName = svgFiles[pg - 1]
        if (!svgName) return ""
        return `#place(top + left, dx: ${dx}in, box(width: ${sw / 2}in, height: ${sh}in, align(center + horizon, image("${svgRelDir}/${svgName}", width: ${sw / 2}in, height: ${sh}in, fit: "contain"))))`
      }
      sides.forEach(([leftPage, rightPage], idx) => {
        if (idx > 0) body.push("#pagebreak()")
        body.push(slot(leftPage, 0), slot(rightPage, sw / 2), "#box()")
      })
    }

    await fs.writeFile(impPath, body.join("\n"), "utf8")
    await execFileAsync(
      "typst",
      ["compile", "--font-path", fontsDir, impName, bookletPdf],
      { cwd: outputDir, timeout: 60000 },
    )

    return { pageCount, bookletFile: bookletPdf }
  } finally {
    await fs.rm(impPath, { force: true })
    await fs.rm(svgAbsDir, { recursive: true, force: true })
  }
}

function toValidDateIso(rawDate: string, fallbackTaken?: string): string {
  if (fallbackTaken) {
    const parsed = Date.parse(fallbackTaken)
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString().slice(0, 10)
    }
  }
  const direct = Date.parse(rawDate)
  if (Number.isFinite(direct)) {
    return new Date(direct).toISOString().slice(0, 10)
  }
  const monthYearMatch = /([A-Za-z]+)\s+(\d{4})/.exec(rawDate)
  if (monthYearMatch) {
    const guess = Date.parse(`${monthYearMatch[1]} 1, ${monthYearMatch[2]}`)
    if (Number.isFinite(guess)) {
      return new Date(guess).toISOString().slice(0, 10)
    }
  }
  return new Date().toISOString().slice(0, 10)
}

function studioApiPlugin(rootDir: string): Plugin {
  const cacheDir = path.join(rootDir, ".studio-cache")
  const lastSelfSaveMs = new Map<string, number>()

  const handleRequest = async (
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<boolean> => {
    const rawUrl = req.url ?? ""
    if (!rawUrl.startsWith("/__studio/api/")) {
      return false
    }

    if (!isLoopbackAddress(req.socket?.remoteAddress)) {
      sendJson(res, 403, {
        error: "Magazine Studio API is restricted to localhost loopback requests.",
      })
      return true
    }

    const url = new URL(rawUrl, "http://localhost")
    const route = url.pathname
    const method = (req.method ?? "GET").toUpperCase()

    try {
      if (method === "GET" && route === "/__studio/api/status") {
        const typstAvailable = await checkTypstAvailable()
        const samplePath = expandTilde(DEFAULT_SAMPLE_CANDIDATE)
        const defaultSampleDir = (await isDirectory(samplePath))
          ? samplePath
          : null
        sendJson(res, 200, {
          ok: true,
          typstAvailable,
          defaultSampleDir,
        })
        return true
      }

      if (method === "POST" && route === "/__studio/api/pick-folder") {
        if (process.platform !== "darwin") {
          sendJson(res, 400, {
            error:
              "Native folder picker is only available on macOS. Paste the local folder path directly.",
          })
          return true
        }
        try {
          const { stdout } = await execFileAsync(
            "osascript",
            [
              "-e",
              'POSIX path of (choose folder with prompt "Select your trip photos folder")',
            ],
            { timeout: 120000 },
          )
          const picked = stdout.trim().replace(/\/+$/, "") || "/"
          sendJson(res, 200, { dir: picked })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          if (message.includes("-128") || message.toLowerCase().includes("cancel")) {
            sendJson(res, 200, { cancelled: true })
          } else {
            sendJson(res, 500, { error: `Folder picker failed: ${message}` })
          }
        }
        return true
      }

      if (method === "POST" && route === "/__studio/api/scan") {
        const body = await readJsonBody(req)
        if (!isRecord(body) || typeof body["dir"] !== "string" || !body["dir"].trim()) {
          sendJson(res, 400, { error: "Missing 'dir' folder path." })
          return true
        }
        const dir = path.resolve(expandTilde(body["dir"]))
        if (!(await isDirectory(dir))) {
          sendJson(res, 404, { error: `Folder not found: ${dir}` })
          return true
        }

        const dirEntries = await fs.readdir(dir, { withFileTypes: true })
        const imageFiles = dirEntries
          .filter(
            (entry) =>
              entry.isFile() &&
              IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) &&
              !entry.name.startsWith("."),
          )
          .map((entry) => entry.name)
          .sort((a, b) => a.localeCompare(b))

        const sharpFn = await getSharp()
        const analyzed: Array<{
          readonly photo: StudioPhotoEntry
          readonly dominantColor: string
        }> = []
        for (const filename of imageFiles) {
          try {
            analyzed.push(await analyzePhotoFile(dir, filename, cacheDir, sharpFn))
          } catch {
            // Skip unreadable image files gracefully
          }
        }

        // Check existing .magazine-studio.json draft first
        const draftPath = path.join(dir, ".magazine-studio.json")
        let savedState: StudioProjectState | null = null
        if (await pathExists(draftPath)) {
          try {
            const rawDraft = JSON.parse(await fs.readFile(draftPath, "utf8")) as unknown
            const parsed = parseStudioProjectState(rawDraft)
            if (parsed.ok) {
              savedState = parsed.value
            }
          } catch {
            // Ignore corrupted draft and fall back to notes/trip parsing
          }
        }

        const notesPath = path.join(dir, "notes.txt")
        const notesMap = (await pathExists(notesPath))
          ? parseNotesTxt(await fs.readFile(notesPath, "utf8"))
          : new Map()

        const savedPhotoMap = new Map<string, StudioPhotoEntry>()
        if (savedState) {
          for (const sp of savedState.photos) {
            savedPhotoMap.set(sp.filename, sp)
          }
        }

        const photos: StudioPhotoEntry[] = analyzed.map(({ photo }) => {
          const saved = savedPhotoMap.get(photo.filename)
          if (saved) {
            return {
              ...photo,
              focalPoint: saved.focalPoint,
              tags: saved.tags,
              ...(saved.caption ? { caption: saved.caption } : {}),
              ...(saved.day ? { day: saved.day } : {}),
              ...(saved.place ? { place: saved.place } : {}),
            }
          }
          const note = notesMap.get(photo.filename)
          if (note) {
            return {
              ...photo,
              tags: note.tags,
              ...(note.caption ? { caption: note.caption } : {}),
              ...(note.day ? { day: note.day } : {}),
              ...(note.place ? { place: note.place } : {}),
            }
          }
          return photo
        })

        // Sort chronologically by taken -> day -> filename
        photos.sort((a, b) => {
          const ta = a.taken ? Date.parse(a.taken) : Number.NaN
          const tb = b.taken ? Date.parse(b.taken) : Number.NaN
          if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
            return ta - tb
          }
          return a.filename.localeCompare(b.filename)
        })

        const paletteSamples = analyzed
          .filter((_, idx) => {
            const matched = photos[idx]
            return !matched || !matched.tags.includes("skip")
          })
          .map((item) => ({
            hex: item.dominantColor,
            weight: 1,
          }))
        const suggestedTheme: MagazineThemeSpec =
          suggestThemeFromColors(paletteSamples)

        let brief: StudioTripBrief
        let issue: MagazineIssue | null = null

        if (savedState) {
          brief = savedState.brief
          issue = savedState.issue
            ? refreshIssuePhotoVersions(savedState.issue, photos)
            : null
        } else {
          const tripMdPath = path.join(dir, "trip.md")
          const folderName = path.basename(dir)
          if (await pathExists(tripMdPath)) {
            const md = await fs.readFile(tripMdPath, "utf8")
            brief = parseTripMd(md, folderName, suggestedTheme)
          } else {
            brief = createDefaultBrief(folderName, suggestedTheme)
          }
          const firstGpsPhoto = photos.find((p) => p.gps !== undefined)
          if (firstGpsPhoto?.gps) {
            brief = {
              ...brief,
              lat: firstGpsPhoto.gps.lat,
              lng: firstGpsPhoto.gps.lng,
            }
          }
          if (photos.length > 0) {
            issue = generateAutoIssue(photos, brief)
          }
        }

        sendJson(res, 200, {
          dir,
          photos,
          suggestedTheme,
          brief,
          issue,
        })
        return true
      }

      if (method === "GET" && route === "/__studio/api/thumb") {
        const dirParam = url.searchParams.get("dir") ?? ""
        const fileParam = url.searchParams.get("file") ?? ""
        const widthParam = Number.parseInt(url.searchParams.get("w") ?? "480", 10)
        const width = Number.isFinite(widthParam)
          ? Math.max(80, Math.min(1200, widthParam))
          : 480

        if (!dirParam || !isSafeChildFilename(fileParam)) {
          sendJson(res, 400, { error: "Invalid dir or file parameter." })
          return true
        }
        const dir = path.resolve(expandTilde(dirParam))
        const cached = await getOrCreateCachedImage(dir, fileParam, width, 78, cacheDir)
        res.statusCode = 200
        res.setHeader("Content-Type", cached.contentType)
        res.setHeader(
          "Cache-Control",
          url.searchParams.has("v") ? "public, max-age=3600" : "no-store",
        )
        res.end(cached.buffer)
        return true
      }

      if (method === "GET" && route === "/__studio/api/image") {
        const dirParam = url.searchParams.get("dir") ?? ""
        const fileParam = url.searchParams.get("file") ?? ""
        if (!dirParam || !isSafeChildFilename(fileParam)) {
          sendJson(res, 400, { error: "Invalid dir or file parameter." })
          return true
        }
        const dir = path.resolve(expandTilde(dirParam))
        const cached = await getOrCreateCachedImage(dir, fileParam, 2000, 86, cacheDir)
        res.statusCode = 200
        res.setHeader("Content-Type", cached.contentType)
        res.setHeader(
          "Cache-Control",
          url.searchParams.has("v") ? "public, max-age=3600" : "no-store",
        )
        res.end(cached.buffer)
        return true
      }

      if (method === "GET" && route === "/__studio/api/watch") {
        const dirParam = url.searchParams.get("dir") ?? ""
        if (!dirParam.trim()) {
          sendJson(res, 400, { error: "Missing 'dir' query parameter." })
          return true
        }
        const dir = path.resolve(expandTilde(dirParam))
        if (!(await isDirectory(dir))) {
          sendJson(res, 404, { error: `Folder not found: ${dir}` })
          return true
        }

        res.statusCode = 200
        res.setHeader("Content-Type", "text/event-stream")
        res.setHeader("Cache-Control", "no-cache")
        res.setHeader("Connection", "keep-alive")
        res.flushHeaders?.()
        res.write(": connected\n\n")

        let closed = false
        const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()
        let watcher: fsSync.FSWatcher | undefined

        const cleanup = () => {
          if (closed) return
          closed = true
          clearInterval(heartbeat)
          for (const timer of debounceTimers.values()) {
            clearTimeout(timer)
          }
          debounceTimers.clear()
          watcher?.close()
        }

        const heartbeat = setInterval(() => {
          if (!closed && !res.writableEnded) {
            res.write(": keepalive\n\n")
          }
        }, 15000)

        try {
          watcher = fsSync.watch(dir, (_eventType, rawFilename) => {
            if (closed || !rawFilename) return
            const filename = String(rawFilename)
            const isDraft = filename === ".magazine-studio.json"
            const isImage =
              !filename.startsWith(".") &&
              IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase())
            if (!isDraft && !isImage) return

            const existingTimer = debounceTimers.get(filename)
            if (existingTimer !== undefined) {
              clearTimeout(existingTimer)
            }
            const timer = setTimeout(() => {
              debounceTimers.delete(filename)
              if (closed || res.writableEnded) return

              if (isDraft) {
                const lastSave = lastSelfSaveMs.get(dir) ?? 0
                if (Date.now() - lastSave < 1500) return
                res.write(
                  `event: draft-changed\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`,
                )
                return
              }

              const safePath = resolveSafeChildPath(dir, filename)
              if (!safePath) return
              void fs
                .stat(safePath)
                .then((fileStat) => {
                  if (closed || res.writableEnded || !fileStat.isFile()) return
                  res.write(
                    `event: photo-changed\ndata: ${JSON.stringify({
                      file: filename,
                      mtimeMs: Math.round(fileStat.mtimeMs),
                    })}\n\n`,
                  )
                })
                .catch(() => {
                  // Ignore vanished/transient files
                })
            }, 250)
            debounceTimers.set(filename, timer)
          })
        } catch {
          // Directory watching unavailable; keep stream open cleanly
        }

        req.on("close", cleanup)
        res.on("close", cleanup)
        return true
      }

      if (method === "POST" && route === "/__studio/api/open-external") {
        const body = await readJsonBody(req)
        if (
          !isRecord(body) ||
          typeof body["dir"] !== "string" ||
          !body["dir"].trim() ||
          typeof body["file"] !== "string" ||
          !body["file"].trim() ||
          (body["action"] !== "affinity" && body["action"] !== "finder")
        ) {
          sendJson(res, 400, {
            error: "Expected { dir, file, action: 'affinity' | 'finder' }.",
          })
          return true
        }

        const dir = path.resolve(expandTilde(body["dir"]))
        if (!(await isDirectory(dir))) {
          sendJson(res, 404, { error: `Folder not found: ${dir}` })
          return true
        }

        const fullPath = resolveSafeChildPath(dir, body["file"])
        if (!fullPath) {
          sendJson(res, 400, { error: "Invalid file path." })
          return true
        }

        try {
          const stat = await fs.stat(fullPath)
          if (!stat.isFile()) {
            sendJson(res, 400, { error: "Target path is not a file." })
            return true
          }
        } catch {
          sendJson(res, 400, { error: `File not found: ${body["file"]}` })
          return true
        }

        if (process.platform !== "darwin") {
          sendJson(res, 501, {
            error: "External open is supported on macOS.",
          })
          return true
        }

        const action = body["action"]
        if (action === "finder") {
          await execFileAsync("open", ["-R", fullPath], { timeout: 10000 })
          sendJson(res, 200, { ok: true, openedWith: "Finder" })
          return true
        }

        for (const appName of AFFINITY_APP_CANDIDATES) {
          try {
            await execFileAsync("open", ["-a", appName, fullPath], {
              timeout: 10000,
            })
            sendJson(res, 200, { ok: true, openedWith: appName })
            return true
          } catch {
            // Try next installed Affinity variant
          }
        }

        await execFileAsync("open", [fullPath], { timeout: 10000 })
        sendJson(res, 200, { ok: true, openedWith: "default" })
        return true
      }

      if (method === "POST" && route === "/__studio/api/save-draft") {
        const body = await readJsonBody(req)
        if (!isRecord(body) || typeof body["dir"] !== "string" || !body["dir"].trim()) {
          sendJson(res, 400, { error: "Missing 'dir' folder path." })
          return true
        }
        const dir = path.resolve(expandTilde(body["dir"]))
        if (!(await isDirectory(dir))) {
          sendJson(res, 404, { error: `Folder not found: ${dir}` })
          return true
        }

        const candidate = {
          schemaVersion: MAGAZINE_SCHEMA_VERSION,
          brief: body["brief"],
          photos: body["photos"],
          issue: body["issue"] ?? null,
          updatedAt: new Date().toISOString(),
        }
        const parsed = parseStudioProjectState(candidate)
        if (!parsed.ok) {
          sendJson(res, 400, { error: parsed.errors.join("; ") })
          return true
        }

        const draftPath = path.join(dir, ".magazine-studio.json")
        lastSelfSaveMs.set(dir, Date.now())
        await fs.writeFile(
          draftPath,
          `${JSON.stringify(parsed.value, null, 2)}\n`,
          "utf8",
        )
        lastSelfSaveMs.set(dir, Date.now())
        sendJson(res, 200, { ok: true, savedAt: parsed.value.updatedAt })
        return true
      }

      if (method === "POST" && route === "/__studio/api/auto-layout") {
        const body = await readJsonBody(req)
        if (!isRecord(body)) {
          sendJson(res, 400, { error: "Invalid request payload." })
          return true
        }
        const parsedState = parseStudioProjectState({
          schemaVersion: MAGAZINE_SCHEMA_VERSION,
          brief: body["brief"],
          photos: body["photos"],
          issue: null,
          updatedAt: new Date().toISOString(),
        })
        if (!parsedState.ok) {
          sendJson(res, 400, { error: parsedState.errors.join("; ") })
          return true
        }

        const fillPlaceholders =
          typeof body["fillPlaceholders"] === "boolean"
            ? body["fillPlaceholders"]
            : undefined
        const variation =
          typeof body["variation"] === "number" && Number.isFinite(body["variation"])
            ? body["variation"]
            : undefined
        const issue = generateAutoIssue(
          parsedState.value.photos,
          parsedState.value.brief,
          {
            ...(fillPlaceholders !== undefined ? { fillPlaceholders } : {}),
            ...(variation !== undefined ? { variation } : {}),
          },
        )
        const warnings = validateMagazineIssue(issue, { printMode: true })
        sendJson(res, 200, { issue, warnings })
        return true
      }

      if (method === "POST" && route === "/__studio/api/publish") {
        const body = await readJsonBody(req)
        if (!isRecord(body) || typeof body["dir"] !== "string" || !body["dir"].trim()) {
          sendJson(res, 400, { error: "Missing 'dir' folder path." })
          return true
        }
        const dir = path.resolve(expandTilde(body["dir"]))
        if (!(await isDirectory(dir))) {
          sendJson(res, 404, { error: `Folder not found: ${dir}` })
          return true
        }

        const parsedIssue = parseMagazineIssue(body["issue"])
        if (!parsedIssue.ok) {
          sendJson(res, 400, { error: parsedIssue.errors.join("; ") })
          return true
        }

        const placeholderCount = countPlaceholderPhotos(parsedIssue.value)
        if (placeholderCount > 0 && body["allowPlaceholders"] !== true) {
          sendJson(res, 400, {
            error: `Cannot publish to live site while ${placeholderCount} placeholder photo slot(s) remain. Replace placeholders first or confirm override.`,
            placeholderCount,
          })
          return true
        }

        const parsedBriefState = parseStudioProjectState({
          schemaVersion: MAGAZINE_SCHEMA_VERSION,
          brief: body["brief"],
          photos: [],
          issue: null,
          updatedAt: new Date().toISOString(),
        })
        if (!parsedBriefState.ok) {
          sendJson(res, 400, { error: parsedBriefState.errors.join("; ") })
          return true
        }

        const brief = parsedBriefState.value.brief
        const slug = sanitizeSlug(brief.slug || parsedIssue.value.slug)
        if (!isValidSlug(slug)) {
          sendJson(res, 400, { error: `Invalid slug: ${slug}` })
          return true
        }

        const publicImgDir = path.join(rootDir, "public", "images", "travel", slug)
        await fs.mkdir(publicImgDir, { recursive: true })

        const filesWritten: string[] = []
        const srcToPublicUrl = new Map<string, string>()
        const usedNames = new Set<string>()
        const photoDims = new Map<
          string,
          { readonly width: number; readonly height: number }
        >()

        const sharpFn = await getSharp()
        const refs = collectPagePhotoRefs(parsedIssue.value.pages)
        for (const ref of refs) {
          if (isPlaceholderPhoto(ref)) continue
          if (srcToPublicUrl.has(ref.src)) continue
          const filename = resolveFilenameFromPhotoSrc(ref.src)
          if (!filename) continue
          const sourcePath = resolveSafeChildPath(dir, filename)
          if (!sourcePath || !(await pathExists(sourcePath))) continue

          const baseStem = sanitizeSlug(
            path.basename(filename, path.extname(filename)),
          )
          const extOut = sharpFn ? "webp" : "jpg"
          let outName = `${baseStem}.${extOut}`
          let counter = 2
          while (usedNames.has(outName)) {
            outName = `${baseStem}-${counter}.${extOut}`
            counter += 1
          }
          usedNames.add(outName)

          const destPath = path.join(publicImgDir, outName)
          const readablePath = await ensureReadableImagePath(sourcePath, cacheDir, sharpFn)
          if (sharpFn) {
            const outInfo = await sharpFn(readablePath)
              .rotate()
              .resize({ width: 2200, withoutEnlargement: true })
              .webp({ quality: 84 })
              .toFile(destPath)
            photoDims.set(ref.src, {
              width: outInfo.width,
              height: outInfo.height,
            })
          } else {
            await execFileAsync(
              "sips",
              ["-Z", "2200", "-s", "format", "jpeg", readablePath, "--out", destPath],
              { timeout: 20000 },
            )
            photoDims.set(ref.src, await readSipsDimensions(destPath))
          }

          const publicUrl = `/images/travel/${slug}/${outName}`
          srcToPublicUrl.set(ref.src, publicUrl)
          filesWritten.push(path.relative(rootDir, destPath))
        }

        const rewrittenPages = parsedIssue.value.pages.map((page) =>
          mapMagazinePagePhotos(page, (photo) => {
            const nextSrc = srcToPublicUrl.get(photo.src) ?? photo.src
            const dims = photoDims.get(photo.src)
            return {
              ...photo,
              src: nextSrc,
              ...(dims ? { width: dims.width, height: dims.height } : {}),
            }
          }),
        )

        const candidateIssue: MagazineIssue = {
          ...parsedIssue.value,
          slug,
          magazineTitle: brief.magazineTitle,
          issue: brief.issue,
          tripTitle: brief.tripTitle,
          date: brief.date,
          theme: brief.theme,
          pages: rewrittenPages,
        }

        const validated = parseMagazineIssue(candidateIssue)
        if (!validated.ok) {
          sendJson(res, 400, { error: validated.errors.join("; ") })
          return true
        }

        const magJsonDir = path.join(rootDir, "src", "data", "magazines")
        await fs.mkdir(magJsonDir, { recursive: true })
        const magJsonPath = path.join(magJsonDir, `${slug}.json`)
        await fs.writeFile(
          magJsonPath,
          `${JSON.stringify(validated.value, null, 2)}\n`,
          "utf8",
        )
        filesWritten.push(path.relative(rootDir, magJsonPath))

        const firstCoverPhoto =
          validated.value.pages[0]?.type === "cover"
            ? validated.value.pages[0].photo
            : undefined
        const highlights =
          brief.routeStops.length > 0
            ? brief.routeStops.map((s) =>
                s.when ? `${s.place} (${s.when})` : s.place,
              )
            : (brief.thingsWeLoved ?? []).map((item) => item.name)
        const firstTaken = refs.find((r) => r.taken)?.taken
        const dateIso = toValidDateIso(brief.date, firstTaken)

        const travelMd = formatTravelMarkdown({
          title: brief.tripTitle,
          city: brief.city,
          country: brief.country,
          region: brief.region,
          stampCode: brief.stampCode,
          dateIso,
          lat: brief.lat,
          lng: brief.lng,
          summary: brief.summary,
          highlights,
          ...(firstCoverPhoto
            ? {
                coverImage: firstCoverPhoto.src,
                coverImageAlt: firstCoverPhoto.alt,
              }
            : {}),
          magazineIssue: slug,
          body: brief.aboutTrip?.body,
        })

        const travelMdDir = path.join(rootDir, "src", "content", "travel")
        await fs.mkdir(travelMdDir, { recursive: true })
        const travelMdPath = path.join(travelMdDir, `${slug}.md`)
        await fs.writeFile(travelMdPath, travelMd, "utf8")
        filesWritten.push(path.relative(rootDir, travelMdPath))

        sendJson(res, 200, {
          ok: true,
          travelUrl: `/travel/${slug}/`,
          filesWritten,
        })
        return true
      }

      if (method === "POST" && route === "/__studio/api/export-print") {
        const body = await readJsonBody(req)
        if (!isRecord(body)) {
          sendJson(res, 400, { error: "Invalid request payload." })
          return true
        }
        const rawDir = typeof body["dir"] === "string" ? body["dir"].trim() : ""
        let dir: string | null = null
        if (rawDir) {
          dir = path.resolve(expandTilde(rawDir))
          if (!(await isDirectory(dir))) {
            sendJson(res, 404, { error: `Folder not found: ${dir}` })
            return true
          }
        }
        const parsedIssue = parseMagazineIssue(body["issue"])
        if (!parsedIssue.ok) {
          sendJson(res, 400, { error: parsedIssue.errors.join("; ") })
          return true
        }
        const sheet =
          typeof body["sheet"] === "string" ? body["sheet"] : undefined
        const slug = sanitizeSlug(parsedIssue.value.slug)

        const outputDir = path.join(rootDir, "print-output", slug)
        const photosDir = path.join(outputDir, "photos")
        await fs.mkdir(outputDir, { recursive: true })

        const toolsDir = path.join(rootDir, "tools", "magazine")
        const toolsTyp = path.join(toolsDir, "magazine.typ")
        const fontsDir = path.join(toolsDir, "fonts")
        if (!(await pathExists(toolsTyp))) {
          sendJson(res, 500, {
            error: "Missing tools/magazine/magazine.typ print template.",
          })
          return true
        }
        await fs.copyFile(toolsTyp, path.join(outputDir, "magazine.typ"))

        const sharpPrint = await getSharp()
        const photoPathMap: Record<string, string> = {}
        const refs = collectPagePhotoRefs(parsedIssue.value.pages)
        const usedStagedNames = new Set<string>()
        let photosDirCreated = false

        for (const ref of refs) {
          if (!dir || isPlaceholderPhoto(ref)) continue
          if (ref.src in photoPathMap) continue
          const filename = resolveFilenameFromPhotoSrc(ref.src)
          if (!filename) continue
          const sourcePath = resolveSafeChildPath(dir, filename)
          if (!sourcePath || !(await pathExists(sourcePath))) continue

          if (!photosDirCreated) {
            await fs.mkdir(photosDir, { recursive: true })
            photosDirCreated = true
          }

          const ext = path.extname(filename).toLowerCase()
          const stem = sanitizeSlug(path.basename(filename, ext))

          if (TYPST_DIRECT_EXTENSIONS.has(ext)) {
            let targetName = `${stem}${ext}`
            let c = 2
            while (usedStagedNames.has(targetName)) {
              targetName = `${stem}-${c}${ext}`
              c += 1
            }
            usedStagedNames.add(targetName)
            const dest = path.join(photosDir, targetName)
            await fs.rm(dest, { force: true })
            try {
              await fs.symlink(sourcePath, dest)
            } catch {
              await fs.copyFile(sourcePath, dest)
            }
            photoPathMap[ref.src] = `photos/${targetName}`
          } else {
            let targetName = `${stem}.jpg`
            let c = 2
            while (usedStagedNames.has(targetName)) {
              targetName = `${stem}-${c}.jpg`
              c += 1
            }
            usedStagedNames.add(targetName)
            const dest = path.join(photosDir, targetName)
            const readablePath = await ensureReadableImagePath(
              sourcePath,
              cacheDir,
              sharpPrint,
            )
            if (sharpPrint) {
              await sharpPrint(readablePath)
                .rotate()
                .jpeg({ quality: 94 })
                .toFile(dest)
            } else {
              await execFileAsync(
                "sips",
                ["-s", "format", "jpeg", readablePath, "--out", dest],
                { timeout: 20000 },
              )
            }
            photoPathMap[ref.src] = `photos/${targetName}`
          }
        }

        const typstSource = exportIssueToTypst(parsedIssue.value, {
          photoPathMap,
        })
        const typFileName = `${slug}.typ`
        const typPath = path.join(outputDir, typFileName)
        await fs.writeFile(typPath, typstSource, "utf8")

        const files: string[] = [typFileName]
        const warnings: string[] = validateMagazineIssue(parsedIssue.value, {
          printMode: true,
        }).map((w) => w.message)

        const typstAvailable = await checkTypstAvailable()
        if (typstAvailable) {
          const screenPdf = `${slug}.pdf`
          const printPdf = `${slug}-print.pdf`
          await execFileAsync(
            "typst",
            ["compile", "--font-path", fontsDir, typFileName, screenPdf],
            { cwd: outputDir, timeout: 60000 },
          )
          files.push(screenPdf)

          await execFileAsync(
            "typst",
            [
              "compile",
              "--font-path",
              fontsDir,
              "--input",
              "bleed=0.125in",
              typFileName,
              printPdf,
            ],
            { cwd: outputDir, timeout: 60000 },
          )
          files.push(printPdf)

          try {
            const { stdout: warnOut } = await execFileAsync(
              "typst",
              [
                "query",
                "--font-path",
                fontsDir,
                typFileName,
                "<mag-warn>",
                "--field",
                "value",
              ],
              { cwd: outputDir, timeout: 15000 },
            )
            const parsedWarns = JSON.parse(warnOut.trim() || "[]") as unknown
            if (Array.isArray(parsedWarns)) {
              for (const item of parsedWarns) {
                if (typeof item === "string" && item.trim()) {
                  warnings.push(item)
                }
              }
            }
          } catch {
            // Query may return empty or fail silently if no labels
          }

          const { bookletFile } = await buildSaddleStitchBooklet({
            outputDir,
            slug,
            fontsDir,
            sheetName: sheet,
          })
          files.push(bookletFile)
        } else {
          warnings.push(
            "Typst CLI is not installed. Wrote the .typ source file; install Typst (brew install typst) to compile PDFs.",
          )
        }

        sendJson(res, 200, {
          ok: true,
          outputDir,
          files,
          warnings,
          typstAvailable,
        })
        return true
      }

      sendJson(res, 404, { error: `Unknown Studio API route: ${method} ${route}` })
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      sendJson(res, 500, { error: message })
      return true
    }
  }

  return {
    name: "magazine-studio-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        void handleRequest(req, res).then((handled) => {
          if (!handled) next()
        })
      })
    },
  }
}

export function magazineStudio(): AstroIntegration {
  return {
    name: "magazine-studio",
    hooks: {
      "astro:config:setup": ({ command, config, injectRoute, updateConfig }) => {
        if (command !== "dev") return

        const rootDir = fileURLToPath(config.root)
        injectRoute({
          pattern: "/studio",
          entrypoint: "./src/studio/StudioPage.astro",
        })
        updateConfig({
          vite: {
            plugins: [studioApiPlugin(rootDir)],
          },
        })
      },
    },
  }
}
