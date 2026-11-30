import path from "node:path"
import { isSafeChildFilename } from "../lib/magazine/studio.ts"

export type ParsedExifMetadata = {
  readonly taken?: string
  readonly camera?: string
  readonly gps?: {
    readonly lat: number
    readonly lng: number
  }
}

/**
 * Resolves `filename` strictly as a direct child of `dir`, rejecting traversal attempts.
 */
export function resolveSafeChildPath(dir: string, filename: string): string | null {
  if (!isSafeChildFilename(filename)) return null
  const resolvedDir = path.resolve(dir)
  const candidate = path.resolve(resolvedDir, filename)
  if (path.dirname(candidate) !== resolvedDir) return null
  if (path.basename(candidate) !== filename) return null
  return candidate
}

function readU16(buf: Buffer, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 2 > buf.length) return 0
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset)
}

function readU32(buf: Buffer, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 4 > buf.length) return 0
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset)
}

function readAscii(buf: Buffer, offset: number, length: number): string {
  if (offset < 0 || length <= 0 || offset + length > buf.length) return ""
  return buf
    .subarray(offset, offset + length)
    .toString("ascii")
    .replace(/\0+$/, "")
    .trim()
}

function readRational(
  buf: Buffer,
  offset: number,
  littleEndian: boolean,
): number | null {
  if (offset < 0 || offset + 8 > buf.length) return null
  const num = readU32(buf, offset, littleEndian)
  const den = readU32(buf, offset + 4, littleEndian)
  if (den === 0) return null
  return num / den
}

type IfdEntry = {
  readonly tag: number
  readonly type: number
  readonly count: number
  readonly valueOrOffset: number
  readonly entryOffset: number
}

function parseIfdEntries(
  tiff: Buffer,
  ifdOffset: number,
  littleEndian: boolean,
): readonly IfdEntry[] {
  if (ifdOffset <= 0 || ifdOffset + 2 > tiff.length) return []
  const count = readU16(tiff, ifdOffset, littleEndian)
  const entries: IfdEntry[] = []
  for (let i = 0; i < count; i += 1) {
    const entryOffset = ifdOffset + 2 + i * 12
    if (entryOffset + 12 > tiff.length) break
    entries.push({
      tag: readU16(tiff, entryOffset, littleEndian),
      type: readU16(tiff, entryOffset + 2, littleEndian),
      count: readU32(tiff, entryOffset + 4, littleEndian),
      valueOrOffset: readU32(tiff, entryOffset + 8, littleEndian),
      entryOffset,
    })
  }
  return entries
}

function readEntryString(
  tiff: Buffer,
  entry: IfdEntry,
): string {
  if (entry.type !== 2 || entry.count === 0) return ""
  if (entry.count <= 4) {
    return readAscii(tiff, entry.entryOffset + 8, entry.count)
  }
  return readAscii(tiff, entry.valueOrOffset, entry.count)
}

function readEntryRationals(
  tiff: Buffer,
  entry: IfdEntry,
  littleEndian: boolean,
): readonly number[] {
  if (entry.type !== 5 || entry.count === 0) return []
  const out: number[] = []
  for (let i = 0; i < entry.count; i += 1) {
    const val = readRational(tiff, entry.valueOrOffset + i * 8, littleEndian)
    if (val === null) return []
    out.push(val)
  }
  return out
}

function formatExifDateIso(raw: string): string | undefined {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(
    raw.trim(),
  )
  if (!m) return undefined
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`
}

/**
 * Parses raw EXIF buffer (from sharp's `metadata().exif`) without external dependencies.
 */
export function parseExifBuffer(exifBuf: Buffer | undefined): ParsedExifMetadata {
  if (!exifBuf || exifBuf.length < 14) return {}

  const tiffStart =
    exifBuf.subarray(0, 6).toString("ascii") === "Exif\0\0" ? 6 : 0
  const tiff = exifBuf.subarray(tiffStart)
  if (tiff.length < 8) return {}

  const byteOrder = tiff.subarray(0, 2).toString("ascii")
  let littleEndian: boolean
  if (byteOrder === "II") {
    littleEndian = true
  } else if (byteOrder === "MM") {
    littleEndian = false
  } else {
    return {}
  }

  const magic = readU16(tiff, 2, littleEndian)
  if (magic !== 42) return {}

  const ifd0Offset = readU32(tiff, 4, littleEndian)
  const ifd0 = parseIfdEntries(tiff, ifd0Offset, littleEndian)

  let make = ""
  let model = ""
  let dateStr = ""
  let exifIfdOffset = 0
  let gpsIfdOffset = 0

  for (const entry of ifd0) {
    if (entry.tag === 0x010f) make = readEntryString(tiff, entry)
    else if (entry.tag === 0x0110) model = readEntryString(tiff, entry)
    else if (entry.tag === 0x0132 && !dateStr) dateStr = readEntryString(tiff, entry)
    else if (entry.tag === 0x8769) exifIfdOffset = entry.valueOrOffset
    else if (entry.tag === 0x8825) gpsIfdOffset = entry.valueOrOffset
  }

  if (exifIfdOffset > 0) {
    const exifEntries = parseIfdEntries(tiff, exifIfdOffset, littleEndian)
    for (const entry of exifEntries) {
      if (entry.tag === 0x9003) {
        const orig = readEntryString(tiff, entry)
        if (orig) dateStr = orig
      }
    }
  }

  let gps: { readonly lat: number; readonly lng: number } | undefined
  if (gpsIfdOffset > 0) {
    const gpsEntries = parseIfdEntries(tiff, gpsIfdOffset, littleEndian)
    let latRef = "N"
    let lngRef = "E"
    let latVals: readonly number[] = []
    let lngVals: readonly number[] = []

    for (const entry of gpsEntries) {
      if (entry.tag === 0x0001) latRef = readEntryString(tiff, entry) || "N"
      else if (entry.tag === 0x0002) latVals = readEntryRationals(tiff, entry, littleEndian)
      else if (entry.tag === 0x0003) lngRef = readEntryString(tiff, entry) || "E"
      else if (entry.tag === 0x0004) lngVals = readEntryRationals(tiff, entry, littleEndian)
    }

    if (latVals.length === 3 && lngVals.length === 3) {
      const rawLat = latVals[0] + latVals[1] / 60 + latVals[2] / 3600
      const rawLng = lngVals[0] + lngVals[1] / 60 + lngVals[2] / 3600
      const lat = latRef.toUpperCase() === "S" ? -rawLat : rawLat
      const lng = lngRef.toUpperCase() === "W" ? -rawLng : rawLng
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        gps = {
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
        }
      }
    }
  }

  const taken = dateStr ? formatExifDateIso(dateStr) : undefined
  let camera = ""
  if (make && model) {
    camera = model.toLowerCase().startsWith(make.toLowerCase())
      ? model
      : `${make} ${model}`
  } else {
    camera = model || make
  }

  return {
    ...(taken ? { taken } : {}),
    ...(camera ? { camera } : {}),
    ...(gps ? { gps } : {}),
  }
}
