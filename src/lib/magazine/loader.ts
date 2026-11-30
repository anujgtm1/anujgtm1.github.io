import type { MagazineIssue } from "../../types/magazine.ts"
import { parseMagazineIssue } from "./schema.ts"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function unwrapJsonModule(mod: unknown): unknown {
  if (isRecord(mod) && "default" in mod) {
    return mod["default"]
  }
  return mod
}

export function indexMagazineIssues(
  modules: Readonly<Record<string, unknown>>,
): ReadonlyMap<string, MagazineIssue> {
  const bySlug = new Map<string, MagazineIssue>()

  for (const [filePath, mod] of Object.entries(modules)) {
    const raw = unwrapJsonModule(mod)
    const parsed = parseMagazineIssue(raw)
    if (!parsed.ok) {
      console.warn(
        `[magazine/loader] Skipping invalid magazine issue at ${filePath}: ${parsed.errors.join("; ")}`,
      )
      continue
    }
    bySlug.set(parsed.value.slug, parsed.value)
  }

  return bySlug
}

function loadGlobModules(): Readonly<Record<string, unknown>> {
  try {
    return import.meta.glob("../../data/magazines/*.json", { eager: true })
  } catch {
    return {}
  }
}

let cachedIndex: ReadonlyMap<string, MagazineIssue> | null = null

function getMagazineIndex(): ReadonlyMap<string, MagazineIssue> {
  if (cachedIndex === null) {
    cachedIndex = indexMagazineIssues(loadGlobModules())
  }
  return cachedIndex
}

export function getAllMagazineIssues(): readonly MagazineIssue[] {
  return Array.from(getMagazineIndex().values())
}

export function getMagazineIssueBySlug(slug: string): MagazineIssue | null {
  const normalized = slug.trim()
  if (!normalized) return null
  return getMagazineIndex().get(normalized) ?? null
}
