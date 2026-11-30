import {
  MAGAZINE_SCHEMA_VERSION,
  type ColophonCredit,
  type GlanceFact,
  type MagazineIssue,
  type MagazineThemeSpec,
  type PhotoShape,
  type PhotoTag,
  type RouteStop,
  type StudioAboutTrip,
  type StudioBestWorstEntry,
  type StudioLovedEntry,
  type StudioPhotoEntry,
  type StudioProjectState,
  type StudioQuoteBrief,
  type StudioTripBrief,
} from "../../types/magazine.ts"
import type { TravelRegion } from "../../types/domain.ts"
import { parseMagazineIssue, type ParseResult } from "./schema.ts"
import { isMagazineThemeName, isValidHexColor } from "./themes.ts"

const KNOWN_PHOTO_TAGS: ReadonlySet<PhotoTag> = new Set([
  "fav",
  "cover",
  "back",
  "spread",
  "us",
  "food",
  "detail",
  "skip",
])

export const ALL_PHOTO_TAGS: readonly PhotoTag[] = [
  "fav",
  "cover",
  "back",
  "spread",
  "us",
  "food",
  "detail",
  "skip",
] as const

export const TRAVEL_REGIONS: readonly TravelRegion[] = [
  "North America",
  "Europe",
  "Asia",
  "South America",
  "Africa",
  "Oceania",
] as const

export function isPhotoTag(value: string): value is PhotoTag {
  return KNOWN_PHOTO_TAGS.has(value as PhotoTag)
}

export function isTravelRegion(value: string): value is TravelRegion {
  return TRAVEL_REGIONS.includes(value as TravelRegion)
}

export function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return cleaned || "untitled-trip"
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9-]+$/.test(slug)
}

export function isSafeChildFilename(filename: string): boolean {
  if (!filename || filename === "." || filename === "..") return false
  if (filename.includes("/") || filename.includes("\\") || filename.includes("\0")) {
    return false
  }
  return true
}

export function classifyPhotoShape(width: number, height: number): PhotoShape {
  if (width <= 0 || height <= 0) return "square"
  const ratio = width / height
  if (ratio >= 1.9) return "panorama"
  if (ratio <= 1 / 1.9) return "tall"
  if (Math.abs(ratio - 1) < 0.08) return "square"
  return ratio > 1 ? "landscape" : "portrait"
}

export type ParsedNoteEntry = {
  readonly caption?: string
  readonly tags: readonly PhotoTag[]
  readonly day?: string
  readonly place?: string
}

function titleCaseWord(raw: string): string {
  return raw
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ")
}

const NOTE_LINE_RE = /^\s*([^:#][^:]*?\.[A-Za-z0-9]+)\s*:\s*(.*)$/

export function parseNotesTxt(
  content: string,
): ReadonlyMap<string, ParsedNoteEntry> {
  const result = new Map<string, ParsedNoteEntry>()

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const match = NOTE_LINE_RE.exec(rawLine)
    if (!match) continue

    const filename = match[1].trim()
    if (!isSafeChildFilename(filename)) continue

    const rest = match[2] ?? ""
    const tags: PhotoTag[] = []
    let day: string | undefined
    let place: string | undefined

    const tagMatches = rest.matchAll(/#([\w:-]+)/g)
    for (const tm of tagMatches) {
      const token = tm[1].toLowerCase()
      if (isPhotoTag(token)) {
        if (!tags.includes(token)) tags.push(token)
      } else if (/^day\d+$/i.test(token)) {
        if (!day) day = token
      } else if (token !== "people" && !token.startsWith("group:")) {
        if (!place) place = titleCaseWord(token)
      }
    }

    const captionText = rest
      .replace(/#[\w:-]+/g, "")
      .replace(/\s+/g, " ")
      .trim()

    result.set(filename, {
      ...(captionText ? { caption: captionText } : {}),
      tags,
      ...(day ? { day } : {}),
      ...(place ? { place } : {}),
    })
  }

  return result
}

function stripHtmlComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, "")
}

function hasTemplatePlaceholder(value: string): boolean {
  return /<[^>]+>/.test(value)
}

function deriveStampCode(cityOrSlug: string): string {
  const letters = cityOrSlug.replace(/[^a-zA-Z]/g, "").toUpperCase()
  if (letters.length >= 3) return letters.slice(0, 3)
  if (letters.length >= 2) return letters
  return "TRP"
}

export function createDefaultBrief(
  folderName: string,
  suggestedTheme?: MagazineThemeSpec,
): StudioTripBrief {
  const cleanTitle = titleCaseWord(folderName) || "Untitled Trip"
  const slug = sanitizeSlug(folderName)
  const monthYear = new Date().toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  })

  return {
    slug,
    magazineTitle: "Wander",
    issue: "No. 01",
    tripTitle: cleanTitle,
    date: monthYear,
    city: cleanTitle,
    country: "Portugal",
    region: "Europe",
    stampCode: deriveStampCode(cleanTitle),
    lat: 38.7223,
    lng: -9.1393,
    summary: `Field notes and frames from ${cleanTitle}.`,
    targetPages: 16,
    theme: suggestedTheme ?? { kind: "named", name: "terracotta" },
    routeStops: [],
    numbers: [],
  }
}

export function parseTripMd(
  content: string,
  fallbackFolderName: string,
  suggestedTheme?: MagazineThemeSpec,
): StudioTripBrief {
  const base = createDefaultBrief(fallbackFolderName, suggestedTheme)
  const cleaned = stripHtmlComments(content)

  let section = ""
  let magazineTitle = base.magazineTitle
  let issue = base.issue
  let tripTitle = base.tripTitle
  let date = base.date
  let city = ""
  let country = ""
  let region: TravelRegion = base.region
  let stampCode = ""
  let lat = base.lat
  let lng = base.lng
  let summary = ""
  let targetPages = base.targetPages
  let theme: MagazineThemeSpec = base.theme

  const routeStops: RouteStop[] = []
  const numbers: GlanceFact[] = []
  const aboutLines: string[] = []
  const bwMap = new Map<string, { best: string; worst: string }>()
  const loved: StudioLovedEntry[] = []
  let quoteBody = ""
  let quoteBy = ""
  const credits: ColophonCredit[] = []

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    if (trimmed.startsWith("## ")) {
      section = trimmed.slice(3).trim().toLowerCase()
      continue
    }
    if (trimmed.startsWith("# ")) {
      continue
    }

    if (section.startsWith("basics")) {
      const m = /^-\s*([^:]+):\s*(.*)$/.exec(trimmed)
      if (!m) continue
      const key = m[1].trim().toLowerCase()
      const val = m[2].trim()
      if (!val || hasTemplatePlaceholder(val)) continue

      if (key === "magazine name" || key === "magazine") {
        magazineTitle = val
      } else if (key === "issue") {
        issue = val
      } else if (key === "trip title" || key === "title") {
        tripTitle = val
      } else if (key === "when" || key === "date") {
        date = val
      } else if (key === "city") {
        city = val
      } else if (key === "country") {
        country = val
      } else if (key === "region" && isTravelRegion(val)) {
        region = val
      } else if (key === "stamp" || key === "stamp code") {
        stampCode = val.toUpperCase().slice(0, 5)
      } else if (key === "lat") {
        const parsed = Number.parseFloat(val)
        if (Number.isFinite(parsed) && parsed >= -90 && parsed <= 90) lat = parsed
      } else if (key === "lng" || key === "lon") {
        const parsed = Number.parseFloat(val)
        if (Number.isFinite(parsed) && parsed >= -180 && parsed <= 180) lng = parsed
      } else if (key === "pages") {
        const num = Number.parseInt(val, 10)
        if (Number.isFinite(num) && num >= 4) targetPages = num
      } else if (key === "mood" || key === "summary") {
        summary = val
      } else if (key === "theme") {
        const lower = val.toLowerCase()
        if (lower === "auto") {
          theme = suggestedTheme ?? { kind: "named", name: "terracotta" }
        } else if (isMagazineThemeName(lower)) {
          theme = { kind: "named", name: lower }
        } else if (isValidHexColor(val)) {
          theme = {
            kind: "named",
            name: "terracotta",
            accentOverride: val,
          }
        }
      }
      continue
    }

    if (section.startsWith("route")) {
      if (!trimmed.startsWith("-")) continue
      const item = trimmed.slice(1).trim()
      if (!item) continue
      const parts = item.split(",").map((p) => p.trim())
      const place = parts[0]
      if (!place) continue
      const when = parts[1] || undefined
      const note = parts.slice(2).join(", ") || undefined
      routeStops.push({
        place,
        ...(when ? { when } : {}),
        ...(note ? { note } : {}),
      })
      continue
    }

    if (section.startsWith("numbers")) {
      if (!trimmed.startsWith("-")) continue
      const item = trimmed.slice(1).trim()
      if (!item) continue
      const spaceIdx = item.search(/\s+/)
      if (spaceIdx > 0) {
        const value = item.slice(0, spaceIdx).trim()
        const label = item.slice(spaceIdx).trim()
        if (value && label) {
          numbers.push({ value, label })
        }
      } else {
        numbers.push({ value: item, label: "count" })
      }
      continue
    }

    if (section.startsWith("article 1")) {
      aboutLines.push(trimmed)
      continue
    }

    if (section.startsWith("article 2")) {
      const m = /^-\s*([^,]+),\s*(best|worst)\s*:\s*(.*)$/i.exec(trimmed)
      if (!m) continue
      const personName = m[1].trim()
      const kind = m[2].toLowerCase()
      const text = m[3].trim()
      if (!personName || !text || hasTemplatePlaceholder(personName)) continue
      const existing = bwMap.get(personName) ?? { best: "", worst: "" }
      if (kind === "best") existing.best = text
      else existing.worst = text
      bwMap.set(personName, existing)
      continue
    }

    if (section.startsWith("article 3")) {
      if (!trimmed.startsWith("-")) continue
      const item = trimmed.slice(1).trim()
      if (!item) continue
      const cleanedItem = item.replace(/\([^)]*\.[A-Za-z0-9]+\)\s*$/, "").trim()
      const colonIdx = cleanedItem.indexOf(":")
      if (colonIdx > 0) {
        const name = cleanedItem.slice(0, colonIdx).trim()
        const note = cleanedItem.slice(colonIdx + 1).trim()
        if (name) {
          loved.push({ name, ...(note ? { note } : {}) })
        }
      } else if (cleanedItem) {
        loved.push({ name: cleanedItem })
      }
      continue
    }

    if (section.startsWith("anything else")) {
      const qm = /^-\s*quote\s*:\s*(.+)$/i.exec(trimmed)
      if (qm) {
        const rawQuote = qm[1].trim().replace(/^["“]|["”]$/g, "")
        if (rawQuote) {
          quoteBody = rawQuote
        }
      }
      continue
    }

    if (section.startsWith("colophon")) {
      const cm = /^-\s*([^:]+):\s*(.*)$/.exec(trimmed)
      if (!cm) continue
      const label = cm[1].trim()
      const value = cm[2].trim()
      if (label && value && !hasTemplatePlaceholder(value)) {
        credits.push({ label, value })
      }
    }
  }

  const resolvedCity = city || routeStops[0]?.place || tripTitle
  const resolvedCountry = country || inferCountryFromTitle(tripTitle) || base.country
  const resolvedStamp = stampCode || deriveStampCode(resolvedCity)
  const resolvedSlug = sanitizeSlug(tripTitle || fallbackFolderName)

  const bestWorst: StudioBestWorstEntry[] = []
  for (const [name, bw] of bwMap.entries()) {
    if (bw.best || bw.worst) {
      bestWorst.push({
        name,
        best: bw.best || "—",
        worst: bw.worst || "—",
      })
    }
  }

  const aboutBody = aboutLines.join("\n\n").trim()
  const aboutTrip: StudioAboutTrip | undefined = aboutBody
    ? { title: "About the trip", kicker: "The trip", body: aboutBody }
    : undefined

  const quote: StudioQuoteBrief | undefined = quoteBody
    ? { body: quoteBody, ...(quoteBy ? { by: quoteBy } : {}) }
    : undefined

  return {
    slug: resolvedSlug,
    magazineTitle,
    issue,
    tripTitle,
    date,
    city: resolvedCity,
    country: resolvedCountry,
    region,
    stampCode: resolvedStamp,
    lat,
    lng,
    summary: summary || `${tripTitle} (${date}).`,
    targetPages,
    theme,
    routeStops,
    numbers,
    ...(aboutTrip ? { aboutTrip } : {}),
    ...(bestWorst.length > 0 ? { bestWorst } : {}),
    ...(loved.length > 0 ? { thingsWeLoved: loved } : {}),
    ...(quote ? { quote } : {}),
    ...(credits.length > 0 ? { credits } : {}),
  }
}

function inferCountryFromTitle(title: string): string | null {
  const beforeComma = title.split(",")[0]?.trim()
  if (beforeComma && beforeComma.length >= 3 && beforeComma.length <= 32) {
    return beforeComma
  }
  return null
}

function hexToRgb(hex: string): readonly [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "")
  if (clean.length !== 6) return null
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null
  return [r, g, b]
}

function rgbToHex(r: number, g: number, b: number): string {
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0")
  return `#${ch(r)}${ch(g)}${ch(b)}`
}

function rgbToHls(
  r: number,
  g: number,
  b: number,
): readonly [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, l, 0]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h / 6, l, s]
}

function hueToRgb(p: number, q: number, t: number): number {
  let tt = t
  if (tt < 0) tt += 1
  if (tt > 1) tt -= 1
  if (tt < 1 / 6) return p + (q - p) * 6 * tt
  if (tt < 1 / 2) return q
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
  return p
}

function hlsToHex(h: number, l: number, s: number): string {
  if (s === 0) {
    const v = Math.round(l * 255)
    return rgbToHex(v, v, v)
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const r = hueToRgb(p, q, h + 1 / 3) * 255
  const g = hueToRgb(p, q, h) * 255
  const b = hueToRgb(p, q, h - 1 / 3) * 255
  return rgbToHex(r, g, b)
}

export function suggestThemeFromColors(
  samples: readonly { readonly hex: string; readonly weight?: number }[],
): MagazineThemeSpec {
  if (samples.length === 0) {
    return { kind: "named", name: "terracotta" }
  }

  let sx = 0
  let sy = 0
  let tw = 0
  let bestAccentScore = -1
  let bestAccentHue = 0.06
  let bestAccentSat = 0.55

  for (const sample of samples) {
    const rgb = hexToRgb(sample.hex)
    if (!rgb) continue
    const wt = sample.weight ?? 1
    const [h, l, s] = rgbToHls(rgb[0], rgb[1], rgb[2])
    const angle = 2 * Math.PI * h
    sx += Math.cos(angle) * s * wt
    sy += Math.sin(angle) * s * wt
    tw += s * wt

    if (s >= 0.18 && l >= 0.14 && l <= 0.86) {
      const score = s * Math.sqrt(wt)
      if (score > bestAccentScore) {
        bestAccentScore = score
        bestAccentHue = h
        bestAccentSat = Math.min(0.62, Math.max(0.38, s))
      }
    }
  }

  const baseHue =
    tw > 0
      ? ((Math.atan2(sy, sx) / (2 * Math.PI)) % 1 + 1) % 1
      : 0.08
  const accentHue = bestAccentScore >= 0 ? bestAccentHue : baseHue

  return {
    kind: "custom",
    colors: {
      accent: hlsToHex(accentHue, 0.4, bestAccentSat),
      paper: hlsToHex(baseHue, 0.97, 0.3),
      ink: hlsToHex(baseHue, 0.11, 0.15),
      muted: hlsToHex(baseHue, 0.5, 0.1),
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseStudioPhotoEntry(
  raw: unknown,
  path: string,
  errors: string[],
): StudioPhotoEntry | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected object`)
    return null
  }
  const filename = typeof raw["filename"] === "string" ? raw["filename"] : ""
  const previewUrl = typeof raw["previewUrl"] === "string" ? raw["previewUrl"] : ""
  const thumbUrl = typeof raw["thumbUrl"] === "string" ? raw["thumbUrl"] : ""
  const width = typeof raw["width"] === "number" ? raw["width"] : 0
  const height = typeof raw["height"] === "number" ? raw["height"] : 0
  const ratio = typeof raw["ratio"] === "number" ? raw["ratio"] : 1
  const shapeRaw = typeof raw["shape"] === "string" ? raw["shape"] : "landscape"
  const shape: PhotoShape =
    shapeRaw === "landscape" ||
    shapeRaw === "portrait" ||
    shapeRaw === "square" ||
    shapeRaw === "panorama" ||
    shapeRaw === "tall"
      ? shapeRaw
      : classifyPhotoShape(width, height)

  if (!filename || !isSafeChildFilename(filename)) {
    errors.push(`${path}.filename: invalid filename`)
    return null
  }

  const fpRaw = raw["focalPoint"]
  const focalPoint = isRecord(fpRaw)
    ? {
        x: typeof fpRaw["x"] === "number" ? fpRaw["x"] : 50,
        y: typeof fpRaw["y"] === "number" ? fpRaw["y"] : 50,
      }
    : { x: 50, y: 50 }

  const tagsRaw = Array.isArray(raw["tags"]) ? raw["tags"] : []
  const tags = tagsRaw.filter(
    (t): t is PhotoTag => typeof t === "string" && isPhotoTag(t),
  )

  const gpsRaw = raw["gps"]
  const gps =
    isRecord(gpsRaw) &&
    typeof gpsRaw["lat"] === "number" &&
    typeof gpsRaw["lng"] === "number"
      ? { lat: gpsRaw["lat"], lng: gpsRaw["lng"] }
      : undefined

  return {
    filename,
    previewUrl,
    thumbUrl,
    width,
    height,
    ratio,
    shape,
    focalPoint,
    topCalm: Boolean(raw["topCalm"]),
    bottomCalm: Boolean(raw["bottomCalm"]),
    averageColor:
      typeof raw["averageColor"] === "string" ? raw["averageColor"] : "#808080",
    ...(typeof raw["taken"] === "string" ? { taken: raw["taken"] } : {}),
    ...(typeof raw["camera"] === "string" ? { camera: raw["camera"] } : {}),
    ...(gps ? { gps } : {}),
    ...(typeof raw["caption"] === "string" ? { caption: raw["caption"] } : {}),
    tags,
    ...(typeof raw["day"] === "string" ? { day: raw["day"] } : {}),
    ...(typeof raw["place"] === "string" ? { place: raw["place"] } : {}),
  }
}

function parseStudioBrief(
  raw: unknown,
  errors: string[],
): StudioTripBrief | null {
  if (!isRecord(raw)) {
    errors.push("brief: expected object")
    return null
  }
  const slug = sanitizeSlug(typeof raw["slug"] === "string" ? raw["slug"] : "")
  const magazineTitle =
    typeof raw["magazineTitle"] === "string" && raw["magazineTitle"].trim()
      ? raw["magazineTitle"]
      : "Wander"
  const issue =
    typeof raw["issue"] === "string" && raw["issue"].trim()
      ? raw["issue"]
      : "No. 01"
  const tripTitle =
    typeof raw["tripTitle"] === "string" && raw["tripTitle"].trim()
      ? raw["tripTitle"]
      : "Untitled Trip"
  const date =
    typeof raw["date"] === "string" && raw["date"].trim()
      ? raw["date"]
      : "2026"
  const city =
    typeof raw["city"] === "string" && raw["city"].trim()
      ? raw["city"]
      : tripTitle
  const country =
    typeof raw["country"] === "string" && raw["country"].trim()
      ? raw["country"]
      : "Portugal"
  const regionRaw = typeof raw["region"] === "string" ? raw["region"] : "Europe"
  const region: TravelRegion = isTravelRegion(regionRaw) ? regionRaw : "Europe"
  const stampCode =
    typeof raw["stampCode"] === "string" && raw["stampCode"].trim().length >= 2
      ? raw["stampCode"].trim().slice(0, 5).toUpperCase()
      : deriveStampCode(city)
  const lat =
    typeof raw["lat"] === "number" && Number.isFinite(raw["lat"])
      ? raw["lat"]
      : 0
  const lng =
    typeof raw["lng"] === "number" && Number.isFinite(raw["lng"])
      ? raw["lng"]
      : 0
  const summary =
    typeof raw["summary"] === "string" && raw["summary"].trim()
      ? raw["summary"]
      : tripTitle
  const targetPages =
    typeof raw["targetPages"] === "number" && raw["targetPages"] >= 4
      ? Math.round(raw["targetPages"])
      : 16

  let theme: MagazineThemeSpec = { kind: "named", name: "terracotta" }
  const themeRaw = raw["theme"]
  if (isRecord(themeRaw)) {
    if (
      themeRaw["kind"] === "named" &&
      typeof themeRaw["name"] === "string" &&
      isMagazineThemeName(themeRaw["name"])
    ) {
      const override =
        typeof themeRaw["accentOverride"] === "string"
          ? themeRaw["accentOverride"]
          : undefined
      theme = {
        kind: "named",
        name: themeRaw["name"],
        ...(override ? { accentOverride: override } : {}),
      }
    } else if (
      themeRaw["kind"] === "custom" &&
      isRecord(themeRaw["colors"])
    ) {
      const c = themeRaw["colors"]
      if (
        typeof c["accent"] === "string" &&
        typeof c["ink"] === "string" &&
        typeof c["paper"] === "string" &&
        typeof c["muted"] === "string"
      ) {
        theme = {
          kind: "custom",
          colors: {
            accent: c["accent"],
            ink: c["ink"],
            paper: c["paper"],
            muted: c["muted"],
          },
        }
      }
    }
  }

  const routeStops: RouteStop[] = Array.isArray(raw["routeStops"])
    ? raw["routeStops"]
        .filter(isRecord)
        .map((s) => ({
          place: typeof s["place"] === "string" ? s["place"] : "",
          ...(typeof s["when"] === "string" && s["when"] ? { when: s["when"] } : {}),
          ...(typeof s["note"] === "string" && s["note"] ? { note: s["note"] } : {}),
        }))
        .filter((s) => s.place.length > 0)
    : []

  const numbers: GlanceFact[] = Array.isArray(raw["numbers"])
    ? raw["numbers"]
        .filter(isRecord)
        .map((n) => ({
          value: typeof n["value"] === "string" ? n["value"] : "",
          label: typeof n["label"] === "string" ? n["label"] : "",
        }))
        .filter((n) => n.value.length > 0 && n.label.length > 0)
    : []

  let aboutTrip: StudioAboutTrip | undefined
  if (isRecord(raw["aboutTrip"]) && typeof raw["aboutTrip"]["body"] === "string") {
    aboutTrip = {
      body: raw["aboutTrip"]["body"],
      ...(typeof raw["aboutTrip"]["title"] === "string"
        ? { title: raw["aboutTrip"]["title"] }
        : {}),
      ...(typeof raw["aboutTrip"]["kicker"] === "string"
        ? { kicker: raw["aboutTrip"]["kicker"] }
        : {}),
      ...(typeof raw["aboutTrip"]["standfirst"] === "string"
        ? { standfirst: raw["aboutTrip"]["standfirst"] }
        : {}),
      ...(typeof raw["aboutTrip"]["byline"] === "string"
        ? { byline: raw["aboutTrip"]["byline"] }
        : {}),
      ...(typeof raw["aboutTrip"]["lead"] === "string"
        ? { lead: raw["aboutTrip"]["lead"] }
        : {}),
    }
  }

  const bestWorst: StudioBestWorstEntry[] | undefined = Array.isArray(
    raw["bestWorst"],
  )
    ? raw["bestWorst"]
        .filter(isRecord)
        .map((b) => ({
          name: typeof b["name"] === "string" ? b["name"] : "",
          best: typeof b["best"] === "string" ? b["best"] : "",
          worst: typeof b["worst"] === "string" ? b["worst"] : "",
        }))
        .filter((b) => b.name.length > 0)
    : undefined

  const thingsWeLoved: StudioLovedEntry[] | undefined = Array.isArray(
    raw["thingsWeLoved"],
  )
    ? raw["thingsWeLoved"]
        .filter(isRecord)
        .map((l) => ({
          name: typeof l["name"] === "string" ? l["name"] : "",
          ...(typeof l["note"] === "string" && l["note"]
            ? { note: l["note"] }
            : {}),
        }))
        .filter((l) => l.name.length > 0)
    : undefined

  const quote: StudioQuoteBrief | undefined =
    isRecord(raw["quote"]) && typeof raw["quote"]["body"] === "string"
      ? {
          body: raw["quote"]["body"],
          ...(typeof raw["quote"]["by"] === "string"
            ? { by: raw["quote"]["by"] }
            : {}),
        }
      : undefined

  const credits: ColophonCredit[] | undefined = Array.isArray(raw["credits"])
    ? raw["credits"]
        .filter(isRecord)
        .map((c) => ({
          label: typeof c["label"] === "string" ? c["label"] : "",
          value: typeof c["value"] === "string" ? c["value"] : "",
        }))
        .filter((c) => c.label.length > 0 && c.value.length > 0)
    : undefined

  return {
    slug,
    magazineTitle,
    issue,
    tripTitle,
    date,
    city,
    country,
    region,
    stampCode,
    lat,
    lng,
    summary,
    targetPages,
    theme,
    routeStops,
    numbers,
    ...(aboutTrip ? { aboutTrip } : {}),
    ...(bestWorst && bestWorst.length > 0 ? { bestWorst } : {}),
    ...(thingsWeLoved && thingsWeLoved.length > 0 ? { thingsWeLoved } : {}),
    ...(quote ? { quote } : {}),
    ...(credits && credits.length > 0 ? { credits } : {}),
  }
}

export function parseStudioProjectState(
  raw: unknown,
): ParseResult<StudioProjectState> {
  if (!isRecord(raw)) {
    return { ok: false, errors: ["project: expected object"] }
  }
  if (raw["schemaVersion"] !== MAGAZINE_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [
        `project.schemaVersion: expected ${MAGAZINE_SCHEMA_VERSION}, received ${String(raw["schemaVersion"])}`,
      ],
    }
  }

  const errors: string[] = []
  const brief = parseStudioBrief(raw["brief"], errors)
  const photosRaw = Array.isArray(raw["photos"]) ? raw["photos"] : []
  const photos: StudioPhotoEntry[] = []
  for (let i = 0; i < photosRaw.length; i += 1) {
    const parsed = parseStudioPhotoEntry(photosRaw[i], `photos[${i}]`, errors)
    if (parsed) photos.push(parsed)
  }

  let issue: MagazineIssue | null = null
  if (raw["issue"] !== null && raw["issue"] !== undefined) {
    const parsedIssue = parseMagazineIssue(raw["issue"])
    if (parsedIssue.ok) {
      issue = parsedIssue.value
    } else {
      errors.push(...parsedIssue.errors)
    }
  }

  if (errors.length > 0 || !brief) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      schemaVersion: MAGAZINE_SCHEMA_VERSION,
      brief,
      photos,
      issue,
      updatedAt:
        typeof raw["updatedAt"] === "string"
          ? raw["updatedAt"]
          : new Date().toISOString(),
    },
  }
}

function escapeYamlDoubleQuoted(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\r", "")
    .replaceAll("\n", " ")
}

export function formatTravelMarkdown(input: {
  readonly title: string
  readonly city: string
  readonly country: string
  readonly region: TravelRegion
  readonly stampCode: string
  readonly dateIso: string
  readonly lat: number
  readonly lng: number
  readonly summary: string
  readonly highlights: readonly string[]
  readonly coverImage?: string
  readonly coverImageAlt?: string
  readonly magazineIssue: string
  readonly body?: string
}): string {
  const lines: string[] = [
    "---",
    `title: "${escapeYamlDoubleQuoted(input.title)}"`,
    `city: "${escapeYamlDoubleQuoted(input.city)}"`,
    `country: "${escapeYamlDoubleQuoted(input.country)}"`,
    `region: "${escapeYamlDoubleQuoted(input.region)}"`,
    `stampCode: "${escapeYamlDoubleQuoted(input.stampCode)}"`,
    `date: ${input.dateIso}`,
    `lat: ${Number(input.lat.toFixed(5))}`,
    `lng: ${Number(input.lng.toFixed(5))}`,
    `summary: "${escapeYamlDoubleQuoted(input.summary)}"`,
  ]

  if (input.highlights.length > 0) {
    lines.push("highlights:")
    for (const h of input.highlights) {
      lines.push(`  - "${escapeYamlDoubleQuoted(h)}"`)
    }
  } else {
    lines.push("highlights: []")
  }

  if (input.coverImage) {
    lines.push(`coverImage: "${escapeYamlDoubleQuoted(input.coverImage)}"`)
  }
  if (input.coverImageAlt) {
    lines.push(`coverImageAlt: "${escapeYamlDoubleQuoted(input.coverImageAlt)}"`)
  }
  lines.push(`magazineIssue: "${escapeYamlDoubleQuoted(input.magazineIssue)}"`)
  lines.push("draft: false")
  lines.push("---")

  if (input.body && input.body.trim()) {
    lines.push("", input.body.trim())
  }

  return `${lines.join("\n")}\n`
}
