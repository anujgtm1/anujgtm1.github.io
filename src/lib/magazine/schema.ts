import {
  MAGAZINE_SCHEMA_VERSION,
  type BestWorstPerson,
  type ColophonCredit,
  type ContentsEntry,
  type CornerPosition,
  type CoverLine,
  type FieldNoteItem,
  type GlanceFact,
  type LovedItem,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type MagazineThemeColors,
  type MagazineThemeSpec,
  type PhotoShape,
  type RouteStop,
} from "../../types/magazine.ts"
import {
  assertNever,
  getPageWeight,
  isMagazinePageType,
  LAYOUT_REGISTRY,
} from "./layouts.ts"
import {
  buildSpreadViews,
  computePageSlots,
  extractIssuePhotos,
} from "./pagination.ts"
import { isMagazineThemeName } from "./themes.ts"

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] }

export type MagazineWarningCode =
  | "cover-not-first"
  | "back-cover-not-last"
  | "duplicate-photo"
  | "placeholder-slot"
  | "spread-odd-page"
  | "consecutive-heavy"
  | "print-multiple-of-4"
  | "max-per-issue-exceeded"

export function isPlaceholderPhoto(photo: MagazinePhoto): boolean {
  return photo.isPlaceholder === true || photo.src.trim().length === 0
}

export function countPlaceholderPhotos(issue: MagazineIssue): number {
  return extractIssuePhotos(issue.pages).filter((entry) =>
    isPlaceholderPhoto(entry.photo),
  ).length
}

export type MagazineValidationWarning = {
  readonly code: MagazineWarningCode
  readonly severity: "error" | "warning"
  readonly message: string
  readonly pageIndex?: number
  readonly printPage?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readNonEmptyString(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): string | null {
  const val = obj[key]
  if (typeof val !== "string" || val.trim().length === 0) {
    errors.push(`${path}.${key}: expected non-empty string`)
    return null
  }
  return val
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): string | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (typeof val !== "string") {
    errors.push(`${path}.${key}: expected string`)
    return undefined
  }
  return val
}

function readOptionalNumber(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): number | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (typeof val !== "number" || !Number.isFinite(val)) {
    errors.push(`${path}.${key}: expected finite number`)
    return undefined
  }
  return val
}

function readOptionalBoolean(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): boolean | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (typeof val !== "boolean") {
    errors.push(`${path}.${key}: expected boolean`)
    return undefined
  }
  return val
}

function readOptionalCorner(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): CornerPosition | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (
    val === "top-left" ||
    val === "top-right" ||
    val === "bottom-left" ||
    val === "bottom-right"
  ) {
    return val
  }
  errors.push(
    `${path}.${key}: expected one of top-left, top-right, bottom-left, bottom-right`,
  )
  return undefined
}

function readOptionalCols(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): 2 | 3 | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (val === 2 || val === 3) return val
  errors.push(`${path}.${key}: expected 2 or 3`)
  return undefined
}

function readOptionalColumns(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): 1 | 2 | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (val === 1 || val === 2) return val
  errors.push(`${path}.${key}: expected 1 or 2`)
  return undefined
}

function readOptionalPhotoShape(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): PhotoShape | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (
    val === "landscape" ||
    val === "portrait" ||
    val === "square" ||
    val === "panorama" ||
    val === "tall"
  ) {
    return val
  }
  errors.push(`${path}.${key}: expected valid PhotoShape`)
  return undefined
}

function parsePhoto(
  raw: unknown,
  path: string,
  errors: string[],
): MagazinePhoto | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected photo object`)
    return null
  }
  const isPlaceholder = readOptionalBoolean(raw, "isPlaceholder", path, errors)
  const placeholderLabel = readOptionalString(
    raw,
    "placeholderLabel",
    path,
    errors,
  )
  const placeholderShape = readOptionalPhotoShape(
    raw,
    "placeholderShape",
    path,
    errors,
  )

  let src: string | null = null
  if (isPlaceholder === true) {
    if (typeof raw["src"] === "string") {
      src = raw["src"]
    } else {
      errors.push(`${path}.src: expected string`)
    }
  } else {
    src = readNonEmptyString(raw, "src", path, errors)
  }

  const altVal = raw["alt"]
  if (typeof altVal !== "string") {
    errors.push(`${path}.alt: expected string`)
  }
  const caption = readOptionalString(raw, "caption", path, errors)
  const x = readOptionalNumber(raw, "x", path, errors)
  const y = readOptionalNumber(raw, "y", path, errors)
  const camera = readOptionalString(raw, "camera", path, errors)
  const taken = readOptionalString(raw, "taken", path, errors)
  const location = readOptionalString(raw, "location", path, errors)
  const width = readOptionalNumber(raw, "width", path, errors)
  const height = readOptionalNumber(raw, "height", path, errors)

  if (src === null || typeof altVal !== "string") {
    return null
  }

  return {
    src,
    alt: altVal,
    ...(caption !== undefined ? { caption } : {}),
    ...(x !== undefined ? { x } : {}),
    ...(y !== undefined ? { y } : {}),
    ...(camera !== undefined ? { camera } : {}),
    ...(taken !== undefined ? { taken } : {}),
    ...(location !== undefined ? { location } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(isPlaceholder !== undefined ? { isPlaceholder } : {}),
    ...(placeholderLabel !== undefined ? { placeholderLabel } : {}),
    ...(placeholderShape !== undefined ? { placeholderShape } : {}),
  }
}

function parseRequiredPhotoField(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): MagazinePhoto | null {
  if (!(key in obj) || obj[key] === undefined) {
    errors.push(`${path}.${key}: required photo is missing`)
    return null
  }
  return parsePhoto(obj[key], `${path}.${key}`, errors)
}

function parseOptionalPhotoField(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): MagazinePhoto | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  const parsed = parsePhoto(val, `${path}.${key}`, errors)
  return parsed ?? undefined
}

function parsePhotoArrayField(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
  minItems = 0,
): readonly MagazinePhoto[] | null {
  const val = obj[key]
  if (!Array.isArray(val)) {
    errors.push(`${path}.${key}: expected array of photos`)
    return null
  }
  if (val.length < minItems) {
    errors.push(`${path}.${key}: expected at least ${minItems} photo(s)`)
    return null
  }
  const result: MagazinePhoto[] = []
  for (let i = 0; i < val.length; i += 1) {
    const photo = parsePhoto(val[i], `${path}.${key}[${i}]`, errors)
    if (photo) result.push(photo)
  }
  return result
}

function parseNumberArrayOptional(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): readonly number[] | undefined {
  const val = obj[key]
  if (val === undefined) return undefined
  if (!Array.isArray(val)) {
    errors.push(`${path}.${key}: expected array of numbers`)
    return undefined
  }
  const result: number[] = []
  for (let i = 0; i < val.length; i += 1) {
    const item = val[i]
    if (typeof item !== "number" || !Number.isFinite(item)) {
      errors.push(`${path}.${key}[${i}]: expected finite number`)
    } else {
      result.push(item)
    }
  }
  return result
}

function parseThemeColors(
  raw: unknown,
  path: string,
  errors: string[],
): MagazineThemeColors | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected theme colors object`)
    return null
  }
  const accent = readNonEmptyString(raw, "accent", path, errors)
  const ink = readNonEmptyString(raw, "ink", path, errors)
  const paper = readNonEmptyString(raw, "paper", path, errors)
  const muted = readNonEmptyString(raw, "muted", path, errors)
  if (!accent || !ink || !paper || !muted) return null
  return { accent, ink, paper, muted }
}

function parseThemeSpec(
  raw: unknown,
  path: string,
  errors: string[],
): MagazineThemeSpec | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected theme spec object`)
    return null
  }
  const kind = raw["kind"]
  if (kind === "named") {
    const nameRaw = raw["name"]
    if (typeof nameRaw !== "string" || !isMagazineThemeName(nameRaw)) {
      errors.push(`${path}.name: invalid named theme`)
      return null
    }
    const accentOverride = readOptionalString(
      raw,
      "accentOverride",
      path,
      errors,
    )
    return {
      kind: "named",
      name: nameRaw,
      ...(accentOverride !== undefined ? { accentOverride } : {}),
    }
  }
  if (kind === "custom") {
    const colors = parseThemeColors(raw["colors"], `${path}.colors`, errors)
    if (!colors) return null
    return { kind: "custom", colors }
  }
  errors.push(`${path}.kind: expected "named" or "custom"`)
  return null
}

function parsePageByType(
  type: MagazinePageType,
  raw: Record<string, unknown>,
  path: string,
  errors: string[],
): MagazinePage | null {
  switch (type) {
    case "cover": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const tagline = readOptionalString(raw, "tagline", path, errors)
      const titleSize = readOptionalNumber(raw, "titleSize", path, errors)
      const darkText = readOptionalBoolean(raw, "darkText", path, errors)
      let lines: CoverLine[] | undefined
      if (raw["lines"] !== undefined) {
        if (!Array.isArray(raw["lines"])) {
          errors.push(`${path}.lines: expected array`)
        } else {
          lines = []
          for (let i = 0; i < raw["lines"].length; i += 1) {
            const lineRaw = raw["lines"][i]
            const lp = `${path}.lines[${i}]`
            if (!isRecord(lineRaw)) {
              errors.push(`${lp}: expected object`)
            } else {
              const big = readNonEmptyString(lineRaw, "big", lp, errors)
              const small = readOptionalString(lineRaw, "small", lp, errors)
              if (big !== null) {
                lines.push({
                  big,
                  ...(small !== undefined ? { small } : {}),
                })
              }
            }
          }
        }
      }
      if (!photo) return null
      return {
        type: "cover",
        photo,
        ...(title !== undefined ? { title } : {}),
        ...(tagline !== undefined ? { tagline } : {}),
        ...(lines !== undefined ? { lines } : {}),
        ...(titleSize !== undefined ? { titleSize } : {}),
        ...(darkText !== undefined ? { darkText } : {}),
      }
    }
    case "contents": {
      const title = readOptionalString(raw, "title", path, errors)
      const intro = readOptionalString(raw, "intro", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      let entries: "auto" | ContentsEntry[] | undefined
      const entriesRaw = raw["entries"]
      if (entriesRaw === "auto") {
        entries = "auto"
      } else if (entriesRaw !== undefined) {
        if (!Array.isArray(entriesRaw)) {
          errors.push(`${path}.entries: expected "auto" or array`)
        } else {
          entries = []
          for (let i = 0; i < entriesRaw.length; i += 1) {
            const item = entriesRaw[i]
            const ep = `${path}.entries[${i}]`
            if (!isRecord(item)) {
              errors.push(`${ep}: expected object`)
            } else {
              const pageNum = item["page"]
              if (typeof pageNum !== "number" || !Number.isFinite(pageNum)) {
                errors.push(`${ep}.page: expected finite number`)
              }
              const entryTitle = readNonEmptyString(item, "title", ep, errors)
              const note = readOptionalString(item, "note", ep, errors)
              if (
                typeof pageNum === "number" &&
                Number.isFinite(pageNum) &&
                entryTitle !== null
              ) {
                entries.push({
                  page: pageNum,
                  title: entryTitle,
                  ...(note !== undefined ? { note } : {}),
                })
              }
            }
          }
        }
      }
      return {
        type: "contents",
        ...(title !== undefined ? { title } : {}),
        ...(intro !== undefined ? { intro } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(entries !== undefined ? { entries } : {}),
      }
    }
    case "story": {
      const title = readNonEmptyString(raw, "title", path, errors)
      const body = readNonEmptyString(raw, "body", path, errors)
      const lead = readOptionalString(raw, "lead", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const standfirst = readOptionalString(raw, "standfirst", path, errors)
      const byline = readOptionalString(raw, "byline", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      const photoSize = readOptionalNumber(raw, "photoSize", path, errors)
      const columns = readOptionalColumns(raw, "columns", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (title === null || body === null) return null
      return {
        type: "story",
        title,
        body,
        ...(lead !== undefined ? { lead } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(standfirst !== undefined ? { standfirst } : {}),
        ...(byline !== undefined ? { byline } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(photoSize !== undefined ? { photoSize } : {}),
        ...(columns !== undefined ? { columns } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "spread": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const caption = readOptionalString(raw, "caption", path, errors)
      let captionAt: "left" | "right" | undefined
      if (raw["captionAt"] !== undefined) {
        if (raw["captionAt"] === "left" || raw["captionAt"] === "right") {
          captionAt = raw["captionAt"]
        } else {
          errors.push(`${path}.captionAt: expected "left" or "right"`)
        }
      }
      if (!photo) return null
      return {
        type: "spread",
        photo,
        ...(title !== undefined ? { title } : {}),
        ...(caption !== undefined ? { caption } : {}),
        ...(captionAt !== undefined ? { captionAt } : {}),
      }
    }
    case "full-bleed": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const caption = readOptionalString(raw, "caption", path, errors)
      const captionAt = readOptionalCorner(raw, "captionAt", path, errors)
      if (!photo) return null
      return {
        type: "full-bleed",
        photo,
        ...(title !== undefined ? { title } : {}),
        ...(caption !== undefined ? { caption } : {}),
        ...(captionAt !== undefined ? { captionAt } : {}),
      }
    }
    case "opener": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const title = readNonEmptyString(raw, "title", path, errors)
      const number = readOptionalString(raw, "number", path, errors)
      const sub = readOptionalString(raw, "sub", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (!photo || title === null) return null
      return {
        type: "opener",
        photo,
        title,
        ...(number !== undefined ? { number } : {}),
        ...(sub !== undefined ? { sub } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "hero": {
      const main = parseRequiredPhotoField(raw, "main", path, errors)
      const photos = parsePhotoArrayField(raw, "photos", path, errors)
      let heroAt: "top" | "bottom" | undefined
      if (raw["heroAt"] !== undefined) {
        if (raw["heroAt"] === "top" || raw["heroAt"] === "bottom") {
          heroAt = raw["heroAt"]
        } else {
          errors.push(`${path}.heroAt: expected "top" or "bottom"`)
        }
      }
      const size = readOptionalNumber(raw, "size", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      if (!main || !photos) return null
      return {
        type: "hero",
        main,
        photos,
        ...(heroAt !== undefined ? { heroAt } : {}),
        ...(size !== undefined ? { size } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(body !== undefined ? { body } : {}),
      }
    }
    case "hero-side": {
      const main = parseRequiredPhotoField(raw, "main", path, errors)
      const photos = parsePhotoArrayField(raw, "photos", path, errors)
      const width = readOptionalNumber(raw, "width", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      if (!main || !photos) return null
      return {
        type: "hero-side",
        main,
        photos,
        ...(width !== undefined ? { width } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(body !== undefined ? { body } : {}),
      }
    }
    case "mosaic": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      const flip = readOptionalBoolean(raw, "flip", path, errors)
      if (!photos) return null
      return {
        type: "mosaic",
        photos,
        ...(flip !== undefined ? { flip } : {}),
      }
    }
    case "photo-grid": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      const cols = readOptionalCols(raw, "cols", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      if (!photos) return null
      return {
        type: "photo-grid",
        photos,
        ...(cols !== undefined ? { cols } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
      }
    }
    case "framed": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const caption = readOptionalString(raw, "caption", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const scale = readOptionalNumber(raw, "scale", path, errors)
      if (!photo) return null
      return {
        type: "framed",
        photo,
        ...(caption !== undefined ? { caption } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(scale !== undefined ? { scale } : {}),
      }
    }
    case "duo": {
      const first = parseRequiredPhotoField(raw, "first", path, errors)
      const second = parseRequiredPhotoField(raw, "second", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      const flip = readOptionalBoolean(raw, "flip", path, errors)
      if (!first || !second) return null
      return {
        type: "duo",
        first,
        second,
        ...(title !== undefined ? { title } : {}),
        ...(body !== undefined ? { body } : {}),
        ...(flip !== undefined ? { flip } : {}),
      }
    }
    case "field-notes": {
      const itemsRaw = raw["items"]
      const items: FieldNoteItem[] = []
      if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
        errors.push(`${path}.items: expected non-empty array`)
      } else {
        for (let i = 0; i < itemsRaw.length; i += 1) {
          const item = itemsRaw[i]
          const ip = `${path}.items[${i}]`
          if (!isRecord(item)) {
            errors.push(`${ip}: expected object`)
          } else {
            const photo = parseRequiredPhotoField(item, "photo", ip, errors)
            const itemTitle = readOptionalString(item, "title", ip, errors)
            const text = readNonEmptyString(item, "text", ip, errors)
            if (photo && text !== null) {
              items.push({
                photo,
                text,
                ...(itemTitle !== undefined ? { title: itemTitle } : {}),
              })
            }
          }
        }
      }
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const intro = readOptionalString(raw, "intro", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (items.length === 0) return null
      return {
        type: "field-notes",
        items,
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(intro !== undefined ? { intro } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "best-worst": {
      const peopleRaw = raw["people"]
      const people: BestWorstPerson[] = []
      if (!Array.isArray(peopleRaw) || peopleRaw.length === 0) {
        errors.push(`${path}.people: expected non-empty array`)
      } else {
        for (let i = 0; i < peopleRaw.length; i += 1) {
          const person = peopleRaw[i]
          const pp = `${path}.people[${i}]`
          if (!isRecord(person)) {
            errors.push(`${pp}: expected object`)
          } else {
            const name = readNonEmptyString(person, "name", pp, errors)
            const personPhoto = parseOptionalPhotoField(
              person,
              "photo",
              pp,
              errors,
            )
            const best = readNonEmptyString(person, "best", pp, errors)
            const worst = readNonEmptyString(person, "worst", pp, errors)
            if (name !== null && best !== null && worst !== null) {
              people.push({
                name,
                best,
                worst,
                ...(personPhoto !== undefined ? { photo: personPhoto } : {}),
              })
            }
          }
        }
      }
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (people.length === 0) return null
      return {
        type: "best-worst",
        people,
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "loved": {
      const itemsRaw = raw["items"]
      const items: LovedItem[] = []
      if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
        errors.push(`${path}.items: expected non-empty array`)
      } else {
        for (let i = 0; i < itemsRaw.length; i += 1) {
          const item = itemsRaw[i]
          const ip = `${path}.items[${i}]`
          if (!isRecord(item)) {
            errors.push(`${ip}: expected object`)
          } else {
            const photo = parseRequiredPhotoField(item, "photo", ip, errors)
            const name = readNonEmptyString(item, "name", ip, errors)
            const note = readOptionalString(item, "note", ip, errors)
            if (photo && name !== null) {
              items.push({
                photo,
                name,
                ...(note !== undefined ? { note } : {}),
              })
            }
          }
        }
      }
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const intro = readOptionalString(raw, "intro", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (items.length === 0) return null
      return {
        type: "loved",
        items,
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(intro !== undefined ? { intro } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "glance": {
      const factsRaw = raw["facts"]
      const facts: GlanceFact[] = []
      if (!Array.isArray(factsRaw) || factsRaw.length === 0) {
        errors.push(`${path}.facts: expected non-empty array`)
      } else {
        for (let i = 0; i < factsRaw.length; i += 1) {
          const fact = factsRaw[i]
          const fp = `${path}.facts[${i}]`
          if (!isRecord(fact)) {
            errors.push(`${fp}: expected object`)
          } else {
            const value = readNonEmptyString(fact, "value", fp, errors)
            const label = readNonEmptyString(fact, "label", fp, errors)
            if (value !== null && label !== null) {
              facts.push({ value, label })
            }
          }
        }
      }
      const title = readOptionalString(raw, "title", path, errors)
      const route = readOptionalString(raw, "route", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (facts.length === 0) return null
      return {
        type: "glance",
        facts,
        ...(title !== undefined ? { title } : {}),
        ...(route !== undefined ? { route } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(body !== undefined ? { body } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "route": {
      const stopsRaw = raw["stops"]
      const stops: RouteStop[] = []
      if (!Array.isArray(stopsRaw) || stopsRaw.length === 0) {
        errors.push(`${path}.stops: expected non-empty array`)
      } else {
        for (let i = 0; i < stopsRaw.length; i += 1) {
          const stop = stopsRaw[i]
          const sp = `${path}.stops[${i}]`
          if (!isRecord(stop)) {
            errors.push(`${sp}: expected object`)
          } else {
            const place = readNonEmptyString(stop, "place", sp, errors)
            const when = readOptionalString(stop, "when", sp, errors)
            const note = readOptionalString(stop, "note", sp, errors)
            if (place !== null) {
              stops.push({
                place,
                ...(when !== undefined ? { when } : {}),
                ...(note !== undefined ? { note } : {}),
              })
            }
          }
        }
      }
      const title = readOptionalString(raw, "title", path, errors)
      const kicker = readOptionalString(raw, "kicker", path, errors)
      const map = parseOptionalPhotoField(raw, "map", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      let style: "auto" | "across" | "down" | undefined
      if (raw["style"] !== undefined) {
        if (
          raw["style"] === "auto" ||
          raw["style"] === "across" ||
          raw["style"] === "down"
        ) {
          style = raw["style"]
        } else {
          errors.push(`${path}.style: expected "auto", "across", or "down"`)
        }
      }
      const toc = readOptionalBoolean(raw, "toc", path, errors)
      if (stops.length === 0) return null
      return {
        type: "route",
        stops,
        ...(title !== undefined ? { title } : {}),
        ...(kicker !== undefined ? { kicker } : {}),
        ...(map !== undefined ? { map } : {}),
        ...(body !== undefined ? { body } : {}),
        ...(style !== undefined ? { style } : {}),
        ...(toc !== undefined ? { toc } : {}),
      }
    }
    case "quote": {
      const body = readNonEmptyString(raw, "body", path, errors)
      const by = readOptionalString(raw, "by", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      const fill = readOptionalString(raw, "fill", path, errors)
      if (body === null) return null
      return {
        type: "quote",
        body,
        ...(by !== undefined ? { by } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(fill !== undefined ? { fill } : {}),
      }
    }
    case "colophon": {
      const creditsRaw = raw["credits"]
      const credits: ColophonCredit[] = []
      if (!Array.isArray(creditsRaw)) {
        errors.push(`${path}.credits: expected array`)
      } else {
        for (let i = 0; i < creditsRaw.length; i += 1) {
          const credit = creditsRaw[i]
          const cp = `${path}.credits[${i}]`
          if (!isRecord(credit)) {
            errors.push(`${cp}: expected object`)
          } else {
            const label = readNonEmptyString(credit, "label", cp, errors)
            const value = readNonEmptyString(credit, "value", cp, errors)
            if (label !== null && value !== null) {
              credits.push({ label, value })
            }
          }
        }
      }
      const body = readOptionalString(raw, "body", path, errors)
      const photo = parseOptionalPhotoField(raw, "photo", path, errors)
      const title = readOptionalString(raw, "title", path, errors)
      if (!Array.isArray(creditsRaw)) return null
      return {
        type: "colophon",
        credits,
        ...(body !== undefined ? { body } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(title !== undefined ? { title } : {}),
      }
    }
    case "back-cover": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const body = readOptionalString(raw, "body", path, errors)
      if (!photo) return null
      return {
        type: "back-cover",
        photo,
        ...(body !== undefined ? { body } : {}),
      }
    }
    case "blank":
      return { type: "blank" }
    case "strips": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      if (!photos) return null
      return { type: "strips", photos }
    }
    case "bands": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      const sizes = parseNumberArrayOptional(raw, "sizes", path, errors)
      if (!photos) return null
      return {
        type: "bands",
        photos,
        ...(sizes !== undefined ? { sizes } : {}),
      }
    }
    case "tiles": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      const cols = readOptionalCols(raw, "cols", path, errors)
      if (!photos) return null
      return {
        type: "tiles",
        photos,
        ...(cols !== undefined ? { cols } : {}),
      }
    }
    case "inset": {
      const main = parseRequiredPhotoField(raw, "main", path, errors)
      const small = parseRequiredPhotoField(raw, "small", path, errors)
      const at = readOptionalCorner(raw, "at", path, errors)
      const size = readOptionalNumber(raw, "size", path, errors)
      if (!main || !small) return null
      return {
        type: "inset",
        main,
        small,
        ...(at !== undefined ? { at } : {}),
        ...(size !== undefined ? { size } : {}),
      }
    }
    case "bordered": {
      const photo = parseRequiredPhotoField(raw, "photo", path, errors)
      const dark = readOptionalBoolean(raw, "dark", path, errors)
      if (!photo) return null
      return {
        type: "bordered",
        photo,
        ...(dark !== undefined ? { dark } : {}),
      }
    }
    case "pair": {
      const first = parseRequiredPhotoField(raw, "first", path, errors)
      const second = parseRequiredPhotoField(raw, "second", path, errors)
      const stagger = readOptionalBoolean(raw, "stagger", path, errors)
      if (!first || !second) return null
      return {
        type: "pair",
        first,
        second,
        ...(stagger !== undefined ? { stagger } : {}),
      }
    }
    case "scrapbook": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      if (!photos) return null
      return { type: "scrapbook", photos }
    }
    case "justified": {
      const photos = parsePhotoArrayField(raw, "photos", path, errors, 1)
      const rows = parseNumberArrayOptional(raw, "rows", path, errors)
      if (!photos) return null
      return {
        type: "justified",
        photos,
        ...(rows !== undefined ? { rows } : {}),
      }
    }
    default:
      return assertNever(type, "Unhandled MagazinePageType in parsePageByType")
  }
}

export function parseMagazineIssue(raw: unknown): ParseResult<MagazineIssue> {
  const errors: string[] = []
  if (!isRecord(raw)) {
    return { ok: false, errors: ["issue: expected object"] }
  }

  const schemaVersion = raw["schemaVersion"]
  if (schemaVersion !== MAGAZINE_SCHEMA_VERSION) {
    errors.push(
      `issue.schemaVersion: expected ${MAGAZINE_SCHEMA_VERSION}, received ${String(schemaVersion)}`,
    )
  }

  const slug = readNonEmptyString(raw, "slug", "issue", errors)
  const magazineTitle = readNonEmptyString(
    raw,
    "magazineTitle",
    "issue",
    errors,
  )
  const issueLabel = readNonEmptyString(raw, "issue", "issue", errors)
  const tripTitle = readNonEmptyString(raw, "tripTitle", "issue", errors)
  const date = readNonEmptyString(raw, "date", "issue", errors)
  const theme = parseThemeSpec(raw["theme"], "issue.theme", errors)

  const pagesRaw = raw["pages"]
  const pages: MagazinePage[] = []
  if (!Array.isArray(pagesRaw)) {
    errors.push("issue.pages: expected array")
  } else {
    for (let i = 0; i < pagesRaw.length; i += 1) {
      const pageRaw = pagesRaw[i]
      const pagePath = `issue.pages[${i}]`
      if (!isRecord(pageRaw)) {
        errors.push(`${pagePath}: expected page object`)
        continue
      }
      const typeRaw = pageRaw["type"]
      if (typeof typeRaw !== "string" || !isMagazinePageType(typeRaw)) {
        errors.push(
          `${pagePath}.type: invalid page type ${String(typeRaw)}`,
        )
        continue
      }
      const parsedPage = parsePageByType(typeRaw, pageRaw, pagePath, errors)
      if (parsedPage) {
        pages.push(parsedPage)
      }
    }
  }

  if (
    errors.length > 0 ||
    slug === null ||
    magazineTitle === null ||
    issueLabel === null ||
    tripTitle === null ||
    date === null ||
    theme === null
  ) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      schemaVersion: MAGAZINE_SCHEMA_VERSION,
      slug,
      magazineTitle,
      issue: issueLabel,
      tripTitle,
      date,
      theme,
      pages,
    },
  }
}

export function validateMagazineIssue(
  issue: MagazineIssue,
  opts?: { readonly printMode?: boolean },
): readonly MagazineValidationWarning[] {
  const warnings: MagazineValidationWarning[] = []
  const { pages } = issue

  if (pages.length === 0 || pages[0].type !== "cover") {
    warnings.push({
      code: "cover-not-first",
      severity: "error",
      message: "Page 1 must be a cover layout.",
      pageIndex: 0,
      printPage: 1,
    })
  }

  if (pages.length === 0 || pages[pages.length - 1].type !== "back-cover") {
    warnings.push({
      code: "back-cover-not-last",
      severity: "error",
      message: "The final page must be a back-cover layout.",
      pageIndex: Math.max(0, pages.length - 1),
    })
  }

  const slots = computePageSlots(pages)
  const spreadPlan = buildSpreadViews(pages)

  // Spread parity check
  for (const slot of slots) {
    if (slot.type === "spread" && !slot.isEvenStart) {
      warnings.push({
        code: "spread-odd-page",
        severity: "error",
        message: `Double spread on print page ${slot.startPage} must start on an even (left-hand) page.`,
        pageIndex: slot.pageIndex,
        printPage: slot.startPage,
      })
    }
  }

  // Duplicate photo srcs (skip placeholder slots)
  const seenSrcs = new Map<string, number>()
  const extractedPhotos = extractIssuePhotos(pages)
  for (const entry of extractedPhotos) {
    if (isPlaceholderPhoto(entry.photo)) continue
    const firstPage = seenSrcs.get(entry.photo.src)
    if (firstPage !== undefined) {
      warnings.push({
        code: "duplicate-photo",
        severity: "warning",
        message: `Photo "${entry.photo.src}" is used multiple times (first on print page ${firstPage}, again on print page ${entry.printPage}).`,
        pageIndex: entry.pageIndex,
        printPage: entry.printPage,
      })
    } else {
      seenSrcs.set(entry.photo.src, entry.printPage)
    }
  }

  const placeholderEntries = extractedPhotos.filter((e) =>
    isPlaceholderPhoto(e.photo),
  )
  if (placeholderEntries.length > 0) {
    warnings.push({
      code: "placeholder-slot",
      severity: "warning",
      message: `${placeholderEntries.length} placeholder photo slot${placeholderEntries.length === 1 ? "" : "s"} remaining — replace before publishing to the live site.`,
      pageIndex: placeholderEntries[0].pageIndex,
      printPage: placeholderEntries[0].printPage,
    })
  }

  // Facing heavy pairs & consecutive interior heavy pages
  const reportedHeavyIndices = new Set<number>()
  for (const spread of spreadPlan.spreads) {
    if (
      spread.kind === "facing" &&
      getPageWeight(spread.left.page) === "heavy" &&
      getPageWeight(spread.right.page) === "heavy"
    ) {
      reportedHeavyIndices.add(spread.right.pageIndex)
      warnings.push({
        code: "consecutive-heavy",
        severity: "warning",
        message: `Heavy layouts "${spread.left.page.type}" (p.${spread.left.printPage}) and "${spread.right.page.type}" (p.${spread.right.printPage}) face each other.`,
        pageIndex: spread.right.pageIndex,
        printPage: spread.right.printPage,
      })
    }
  }

  for (let i = 1; i < pages.length - 2; i += 1) {
    const curr = pages[i]
    const next = pages[i + 1]
    if (
      getPageWeight(curr) === "heavy" &&
      getPageWeight(next) === "heavy" &&
      !reportedHeavyIndices.has(i + 1)
    ) {
      warnings.push({
        code: "consecutive-heavy",
        severity: "warning",
        message: `Consecutive heavy layouts "${curr.type}" (p.${slots[i].startPage}) and "${next.type}" (p.${slots[i + 1].startPage}).`,
        pageIndex: i + 1,
        printPage: slots[i + 1].startPage,
      })
    }
  }

  // Max per issue limits
  const typeCounts = new Map<MagazinePageType, number>()
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    const nextCount = (typeCounts.get(page.type) ?? 0) + 1
    typeCounts.set(page.type, nextCount)
    const maxAllowed = LAYOUT_REGISTRY[page.type].maxPerIssue
    if (nextCount > maxAllowed) {
      warnings.push({
        code: "max-per-issue-exceeded",
        severity: "warning",
        message: `Layout "${page.type}" appears ${nextCount} times (recommended max ${maxAllowed}).`,
        pageIndex: i,
        printPage: slots[i].startPage,
      })
    }
  }

  // Print multiple-of-4 check
  if (opts?.printMode && spreadPlan.totalPrintPages % 4 !== 0) {
    warnings.push({
      code: "print-multiple-of-4",
      severity: "warning",
      message: `Print issues should have a multiple of 4 pages (currently ${spreadPlan.totalPrintPages} pages).`,
    })
  }

  return warnings
}
