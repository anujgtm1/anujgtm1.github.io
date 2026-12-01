import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
} from "solid-js"
import {
  MAGAZINE_SCHEMA_VERSION,
  type LayoutCategory,
  type MagazineIssue,
  type MagazinePage,
  type MagazinePageType,
  type MagazinePhoto,
  type MagazineThemeSpec,
  type PhotoShape,
  type PhotoTag,
  type StudioBestWorstEntry,
  type StudioLovedEntry,
  type StudioPhotoEntry,
  type StudioProjectState,
  type StudioTripBrief,
} from "../../types/magazine"
import type { TravelRegion } from "../../types/domain"
import {
  ALL_PHOTO_TAGS,
  AUTO_LAYOUT_VARIATIONS,
  MAGAZINE_THEME_NAMES,
  MAGAZINE_THEMES,
  TRAVEL_REGIONS,
  buildAiArtDirectorPrompt,
  computePageSlots,
  countPlaceholderPhotos,
  createDefaultBrief,
  exportIssueToTypst,
  generateAutoIssue,
  getLayoutDefinition,
  isPlaceholderPhoto,
  isTravelRegion,
  normalizeAutoLayoutVariation,
  resolveMagazineTheme,
  sanitizeSlug,
  validateMagazineIssue,
  type AutoLayoutVariationId,
  type MagazineValidationWarning,
} from "../../lib/magazine"
import { MagazineReader } from "../magazine"
import { LayoutThumbnail } from "./LayoutThumbnail"
import {
  type IssueHistory,
  buildPhotoUsageMap,
  buildStudioTypstPhotoMap,
  createDefaultPageForType,
  createIssueHistory,
  cyclePageLayout,
  extractNormalizedPhotoFilename,
  filterLayoutPickerTypes,
  getEditablePhotoSlots,
  getLayoutPickerBadge,
  pushIssueHistory,
  redoIssueHistory,
  refreshPhotoVersionInIssue,
  replacePhotoSlotOnPage,
  studioEntryToMagazinePhoto,
  switchPageLayout,
  syncPhotoEditsIntoIssue,
  undoIssueHistory,
  updatePageTextField,
  withPhotoUrlVersion,
} from "./studioInspector"
import "../../styles/studio.css"

type StudioTabId = "curate" | "brief" | "layout"
type PhotoFilterId = "all" | "active" | "fav" | "featured" | "skipped"
type PickerFilterId = "all" | "unused" | "fav"
type LayoutPickerFilterId = "all" | LayoutCategory

type LayoutPickerTarget =
  | { readonly mode: "switch"; readonly pageIndex: number }
  | { readonly mode: "add" }

type PickerTarget = {
  readonly pageIndex: number
  readonly slotKey: string
  readonly slotLabel: string
  readonly currentFilename: string | null
}

type StudioStatusResponse = {
  readonly ok: boolean
  readonly typstAvailable: boolean
  readonly defaultSampleDir: string | null
}

type StudioScanResponse = {
  readonly dir: string
  readonly photos: readonly StudioPhotoEntry[]
  readonly suggestedTheme: MagazineThemeSpec
  readonly brief: StudioTripBrief
  readonly issue: MagazineIssue | null
  readonly error?: string
}

type StudioToast =
  | {
      readonly kind: "info" | "error"
      readonly title: string
      readonly detail?: string
    }
  | {
      readonly kind: "published"
      readonly title: string
      readonly travelUrl: string
      readonly filesWritten: readonly string[]
    }
  | {
      readonly kind: "printed"
      readonly title: string
      readonly outputDir: string
      readonly files: readonly string[]
      readonly warnings: readonly string[]
    }

const TAB_ITEMS: readonly { readonly id: StudioTabId; readonly label: string }[] = [
  { id: "curate", label: "1. Curate Photos" },
  { id: "brief", label: "2. Trip Brief" },
  { id: "layout", label: "3. Layout & Preview" },
] as const

const PHOTO_FILTERS: readonly { readonly id: PhotoFilterId; readonly label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "fav", label: "Favorites (#fav)" },
  { id: "featured", label: "Cover / Spread" },
  { id: "skipped", label: "Skipped (#skip)" },
] as const

const TARGET_PAGE_OPTIONS = [8, 12, 16, 20, 24] as const

const LAYOUT_PICKER_CATEGORIES: readonly {
  readonly id: LayoutPickerFilterId
  readonly label: string
}[] = [
  { id: "all", label: "All" },
  { id: "photo", label: "Photo" },
  { id: "picture-only", label: "Picture-Only" },
  { id: "article", label: "Articles" },
  { id: "structure", label: "Structure" },
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json()) as unknown
  if (!res.ok) {
    const msg =
      isRecord(data) && typeof data["error"] === "string"
        ? data["error"]
        : `Request failed (${res.status})`
    throw new Error(msg)
  }
  return data as T
}

function registerDialogLightDismissFallback(
  dialog: HTMLDialogElement | undefined,
): (() => void) | undefined {
  if (!dialog || "closedBy" in HTMLDialogElement.prototype) return undefined
  let pressedOutside = false
  const isOutside = (event: PointerEvent): boolean => {
    if (event.target !== dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
  }
  const onPointerDown = (event: PointerEvent) => {
    pressedOutside = isOutside(event)
  }
  const onPointerUp = (event: PointerEvent) => {
    if (pressedOutside && isOutside(event)) {
      dialog.close()
    }
    pressedOutside = false
  }
  dialog.addEventListener("pointerdown", onPointerDown)
  dialog.addEventListener("pointerup", onPointerUp)
  return () => {
    dialog.removeEventListener("pointerdown", onPointerDown)
    dialog.removeEventListener("pointerup", onPointerUp)
  }
}

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const SHAPE_SHORT_CODE: Readonly<Record<PhotoShape, string>> = {
  portrait: "PRT",
  landscape: "LND",
  square: "SQR",
  panorama: "PAN",
  tall: "TLL",
}

export default function MagazineStudio() {
  const tabBaseId = createUniqueId()
  const focalTitleId = createUniqueId()
  const pickerTitleId = createUniqueId()
  const layoutPickerTitleId = createUniqueId()
  const previewTitleId = createUniqueId()
  const publishConfirmTitleId = createUniqueId()

  const [dirInput, setDirInput] = createSignal("")
  const [activeDir, setActiveDir] = createSignal("")
  const [defaultSampleDir, setDefaultSampleDir] = createSignal<string | null>(null)
  const [typstAvailable, setTypstAvailable] = createSignal(false)

  const [activeTab, setActiveTab] = createSignal<StudioTabId>("curate")
  const [photoFilter, setPhotoFilter] = createSignal<PhotoFilterId>("all")
  const [selectedPhotoIndex, setSelectedPhotoIndex] = createSignal(0)
  const [photos, setPhotos] = createSignal<readonly StudioPhotoEntry[]>([])
  const [suggestedTheme, setSuggestedTheme] = createSignal<MagazineThemeSpec>({
    kind: "named",
    name: "terracotta",
  })
  const [brief, setBrief] = createSignal<StudioTripBrief | null>(null)
  const [issue, setIssue] = createSignal<MagazineIssue | null>(null)
  const [issueHistory, setIssueHistory] = createSignal<IssueHistory>(
    createIssueHistory(),
  )

  const [selectedPageIndex, setSelectedPageIndex] = createSignal(0)
  const [printSheet, setPrintSheet] = createSignal("letter")
  const [fillPlaceholders, setFillPlaceholders] = createSignal(true)
  const [layoutVariation, setLayoutVariation] =
    createSignal<AutoLayoutVariationId>(0)
  const [fullScreenPreviewOpen, setFullScreenPreviewOpen] = createSignal(false)

  const [saveState, setSaveState] = createSignal<
    "idle" | "dirty" | "saving" | "saved" | "error"
  >("idle")
  const [busyAction, setBusyAction] = createSignal<string | null>(null)
  const [copiedPrompt, setCopiedPrompt] = createSignal(false)
  const [toast, setToast] = createSignal<StudioToast | null>(null)

  // Focal Point Modal State
  const [focalFilename, setFocalFilename] = createSignal<string | null>(null)
  const [draggingFocal, setDraggingFocal] = createSignal(false)

  // Visual Photo Picker Modal State
  const [pickerTarget, setPickerTarget] = createSignal<PickerTarget | null>(null)
  const [pickerFilter, setPickerFilter] = createSignal<PickerFilterId>("all")
  const [pickerQuery, setPickerQuery] = createSignal("")

  // Visual Layout Thumbnail Picker Modal State
  const [layoutPickerTarget, setLayoutPickerTarget] =
    createSignal<LayoutPickerTarget | null>(null)
  const [layoutPickerCategory, setLayoutPickerCategory] =
    createSignal<LayoutPickerFilterId>("all")
  const [layoutPickerQuery, setLayoutPickerQuery] = createSignal("")

  let curateGridRef: HTMLDivElement | undefined
  let focalDialogRef: HTMLDialogElement | undefined
  let focalStageRef: HTMLDivElement | undefined
  let pickerDialogRef: HTMLDialogElement | undefined
  let layoutPickerDialogRef: HTMLDialogElement | undefined
  let previewDialogRef: HTMLDialogElement | undefined
  let publishConfirmDialogRef: HTMLDialogElement | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let copyFeedbackTimer: ReturnType<typeof setTimeout> | undefined

  function scrollPhotoCardIntoView(index: number) {
    const card = curateGridRef?.querySelector<HTMLElement>(
      `[data-photo-index="${index}"]`,
    )
    if (!card) return
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    card.scrollIntoView({
      block: "nearest",
      behavior: reduceMotion ? "auto" : "smooth",
    })
  }

  function getCurateGridColumns(): number {
    if (!curateGridRef || typeof window === "undefined") return 1
    const cols = window
      .getComputedStyle(curateGridRef)
      .gridTemplateColumns.trim()
    if (!cols || cols === "none") return 1
    return Math.max(1, cols.split(/\s+/).length)
  }

  onMount(() => {
    void (async () => {
      try {
        const res = await fetch("/__studio/api/status")
        if (res.ok) {
          const data = (await res.json()) as StudioStatusResponse
          setTypstAvailable(Boolean(data.typstAvailable))
          setDefaultSampleDir(data.defaultSampleDir ?? null)
        }
      } catch {
        // Ignore status check error during startup
      }
    })()

    const cleanupFocalFallback = registerDialogLightDismissFallback(focalDialogRef)
    const cleanupPickerFallback = registerDialogLightDismissFallback(pickerDialogRef)
    const cleanupLayoutPickerFallback =
      registerDialogLightDismissFallback(layoutPickerDialogRef)
    const cleanupPreviewFallback = registerDialogLightDismissFallback(previewDialogRef)
    const cleanupPublishConfirmFallback = registerDialogLightDismissFallback(publishConfirmDialogRef)

    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (
        focalDialogRef?.open ||
        pickerDialogRef?.open ||
        layoutPickerDialogRef?.open ||
        previewDialogRef?.open ||
        publishConfirmDialogRef?.open
      ) {
        return
      }
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.matches("input, textarea, select, [contenteditable='true']") ||
          target.closest("input, textarea, select, [contenteditable='true']"))
      ) {
        return
      }

      const keyLower = event.key.toLowerCase()

      if ((event.metaKey || event.ctrlKey) && !event.altKey && keyLower === "z") {
        if (activeTab() === "layout" && issue()) {
          event.preventDefault()
          if (event.shiftKey) {
            handleRedo()
          } else {
            handleUndo()
          }
        }
        return
      }

      if (
        activeTab() !== "curate" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }

      const list = filteredPhotos()
      if (list.length === 0) return

      const moveSelection = (nextIdx: number) => {
        const clamped = Math.max(0, Math.min(list.length - 1, nextIdx))
        setSelectedPhotoIndex(clamped)
        scrollPhotoCardIntoView(clamped)
      }

      if (event.key === "ArrowRight") {
        event.preventDefault()
        moveSelection(selectedPhotoIndex() + 1)
        return
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        moveSelection(selectedPhotoIndex() - 1)
        return
      }
      if (event.key === "ArrowDown") {
        event.preventDefault()
        moveSelection(selectedPhotoIndex() + getCurateGridColumns())
        return
      }
      if (event.key === "ArrowUp") {
        event.preventDefault()
        moveSelection(selectedPhotoIndex() - getCurateGridColumns())
        return
      }

      const currentPhoto = list[selectedPhotoIndex()]
      if (!currentPhoto) return

      const tagShortcutMap: Readonly<Record<string, PhotoTag>> = {
        f: "fav",
        x: "skip",
        c: "cover",
        s: "spread",
        u: "us",
        b: "back",
      }
      const mappedTag = tagShortcutMap[keyLower]
      if (mappedTag) {
        event.preventDefault()
        togglePhotoTag(currentPhoto.filename, mappedTag)
        return
      }

      if (event.key === "Enter" || event.key === " ") {
        if (
          target instanceof HTMLButtonElement ||
          target instanceof HTMLAnchorElement
        ) {
          return
        }
        event.preventDefault()
        openFocalPicker(currentPhoto.filename)
      }
    }

    window.addEventListener("keydown", onWindowKeyDown)

    onCleanup(() => {
      if (saveTimer !== undefined) clearTimeout(saveTimer)
      if (copyFeedbackTimer !== undefined) clearTimeout(copyFeedbackTimer)
      window.removeEventListener("keydown", onWindowKeyDown)
      cleanupFocalFallback?.()
      cleanupPickerFallback?.()
      cleanupLayoutPickerFallback?.()
      cleanupPreviewFallback?.()
      cleanupPublishConfirmFallback?.()
    })
  })

  // Live SSE folder watcher (draft-changed & photo-changed)
  createEffect(() => {
    const dir = activeDir()
    if (!dir || typeof EventSource === "undefined") return
    const source = new EventSource(
      `/__studio/api/watch?dir=${encodeURIComponent(dir)}`,
    )
    source.addEventListener("draft-changed", () => {
      void syncExternalDraft(dir)
    })
    source.addEventListener("photo-changed", (evt) => {
      if (!(evt instanceof MessageEvent) || typeof evt.data !== "string") return
      try {
        const payload = JSON.parse(evt.data) as unknown
        if (
          !isRecord(payload) ||
          typeof payload["file"] !== "string" ||
          typeof payload["mtimeMs"] !== "number"
        ) {
          return
        }
        const file = payload["file"]
        const mtimeMs = payload["mtimeMs"]
        const exists = photos().some((p) => p.filename === file)
        if (!exists) {
          void syncExternalDraft(dir, `Detected new photo: ${file}`)
          return
        }
        setPhotos((prev) =>
          prev.map((p) =>
            p.filename === file
              ? {
                  ...p,
                  thumbUrl: withPhotoUrlVersion(p.thumbUrl, mtimeMs),
                  previewUrl: withPhotoUrlVersion(p.previewUrl, mtimeMs),
                }
              : p,
          ),
        )
        setIssue((prevIssue) =>
          prevIssue
            ? refreshPhotoVersionInIssue(prevIssue, file, mtimeMs)
            : prevIssue,
        )
      } catch {
        // Ignore malformed SSE payload
      }
    })
    onCleanup(() => {
      source.close()
    })
  })

  function scheduleAutoSave() {
    if (!activeDir() || !brief()) return
    setSaveState("dirty")
    if (saveTimer !== undefined) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      void saveDraftNow(true)
    }, 900)
  }

  async function saveDraftNow(quiet = false): Promise<void> {
    const dir = activeDir()
    const currentBrief = brief()
    if (!dir || !currentBrief) return
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer)
      saveTimer = undefined
    }

    setSaveState("saving")
    try {
      await postJson<{ ok: boolean; savedAt: string }>("/__studio/api/save-draft", {
        dir,
        photos: photos(),
        brief: currentBrief,
        issue: issue(),
      })
      setSaveState("saved")
      if (!quiet) {
        setToast({ kind: "info", title: "Draft saved to .magazine-studio.json" })
      }
    } catch (err) {
      setSaveState("error")
      setToast({
        kind: "error",
        title: "Could not save draft",
        detail: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function scanFolder(
    targetDir: string,
    opts?: { readonly reload?: boolean },
  ): Promise<void> {
    const trimmed = targetDir.trim()
    if (!trimmed) {
      setToast({ kind: "error", title: "Enter a local folder path first." })
      return
    }
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer)
      saveTimer = undefined
    }
    setBusyAction(opts?.reload ? "reload" : "scan")
    setToast(null)
    try {
      const data = await postJson<StudioScanResponse>("/__studio/api/scan", {
        dir: trimmed,
      })
      setActiveDir(data.dir)
      setDirInput(data.dir)
      setPhotos(data.photos)
      setSuggestedTheme(data.suggestedTheme)
      setBrief(data.brief)
      setIssue(data.issue)
      setIssueHistory(createIssueHistory())
      setLayoutVariation(0)
      setSelectedPageIndex(0)
      setSelectedPhotoIndex(0)
      setSaveState("saved")
      setToast({
        kind: "info",
        title: opts?.reload
          ? `Reloaded draft (${data.photos.length} photos)`
          : `Scanned ${data.photos.length} photos`,
        detail: data.dir,
      })
    } catch (err) {
      setToast({
        kind: "error",
        title: opts?.reload ? "Draft reload failed" : "Folder scan failed",
        detail: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusyAction(null)
    }
  }

  async function syncExternalDraft(
    dir: string,
    customTitle?: string,
  ): Promise<void> {
    const prevPageIdx = selectedPageIndex()
    try {
      const data = await postJson<StudioScanResponse>("/__studio/api/scan", {
        dir,
      })
      if (activeDir() !== dir) return
      setPhotos(data.photos)
      setSuggestedTheme(data.suggestedTheme)
      setBrief(data.brief)
      setIssue(data.issue)
      setSaveState("saved")
      const nextLen = data.issue?.pages.length ?? 0
      setSelectedPageIndex(
        nextLen > 0 ? Math.max(0, Math.min(prevPageIdx, nextLen - 1)) : 0,
      )
      setToast({
        kind: "info",
        title: customTitle ?? "Synced external draft update",
      })
    } catch {
      // Ignore transient external sync errors
    }
  }

  async function handleOpenExternal(
    filename: string,
    action: "affinity" | "finder",
  ): Promise<void> {
    const dir = activeDir()
    if (!dir) return
    try {
      const res = await postJson<{ ok: boolean; openedWith: string }>(
        "/__studio/api/open-external",
        { dir, file: filename, action },
      )
      setToast({
        kind: "info",
        title:
          action === "finder"
            ? `Revealed ${filename} in Finder`
            : `Opened ${filename} in ${res.openedWith}`,
      })
    } catch (err) {
      setToast({
        kind: "error",
        title:
          action === "finder"
            ? "Could not reveal in Finder"
            : "Could not open in Affinity",
        detail: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function handleReloadDraft(): Promise<void> {
    const dir = activeDir()
    if (!dir) return
    await scanFolder(dir, { reload: true })
  }

  async function handleCopyAiPrompt(): Promise<void> {
    const dir = activeDir()
    const currentBrief = brief()
    if (!dir || !currentBrief) return
    const prompt = buildAiArtDirectorPrompt({
      dir,
      photos: photos(),
      brief: currentBrief,
      issue: issue(),
      warnings: issueWarnings(),
    })
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt)
        setCopiedPrompt(true)
        if (copyFeedbackTimer !== undefined) clearTimeout(copyFeedbackTimer)
        copyFeedbackTimer = setTimeout(() => setCopiedPrompt(false), 2500)
        setToast({
          kind: "info",
          title: "AI Art Director prompt copied to clipboard",
          detail:
            "Paste into your AI chat, then click Reload Draft after it edits .magazine-studio.json.",
        })
      } else {
        setToast({
          kind: "error",
          title: "Clipboard API unavailable in this browser context",
          detail: "Run Studio on http://localhost to enable 1-click clipboard copy.",
        })
      }
    } catch (err) {
      setToast({
        kind: "error",
        title: "Could not copy AI prompt",
        detail: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function handlePickFolder(): Promise<void> {
    setBusyAction("pick")
    try {
      const res = await postJson<{ dir?: string; cancelled?: boolean }>(
        "/__studio/api/pick-folder",
        {},
      )
      if (res.cancelled || !res.dir) return
      setDirInput(res.dir)
      await scanFolder(res.dir)
    } catch (err) {
      setToast({
        kind: "error",
        title: "Folder picker failed",
        detail: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusyAction(null)
    }
  }

  function handleNewWireframeDraft(): void {
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer)
      saveTimer = undefined
    }
    const newBrief = createDefaultBrief("Untitled Trip")
    const draftIssue = generateAutoIssue([], newBrief, { fillPlaceholders: true })
    setActiveDir("")
    setDirInput("")
    setPhotos([])
    setSuggestedTheme(newBrief.theme)
    setBrief(newBrief)
    setIssue(draftIssue)
    setIssueHistory(createIssueHistory())
    setLayoutVariation(0)
    setSelectedPageIndex(0)
    setSelectedPhotoIndex(0)
    setSaveState("idle")
    setActiveTab("brief")
    setToast({
      kind: "info",
      title: "Created wireframe draft",
      detail: `${draftIssue.pages.length} layout slots generated with wireframe placeholders. Type any details in Trip Brief or open Layout & Preview.`,
    })
  }

  function openFullScreenPreview(): void {
    if (!issue()) return
    setFullScreenPreviewOpen(true)
    if (previewDialogRef && !previewDialogRef.open) {
      previewDialogRef.showModal()
    }
  }

  function handleDownloadDraftJson(): void {
    const currentBrief = brief()
    const currentIssue = issue()
    if (!currentBrief || !currentIssue) return
    const state: StudioProjectState = {
      schemaVersion: MAGAZINE_SCHEMA_VERSION,
      brief: currentBrief,
      photos: photos(),
      issue: currentIssue,
      updatedAt: new Date().toISOString(),
    }
    const slug = sanitizeSlug(currentBrief.slug || currentIssue.slug)
    triggerTextDownload(
      `${slug}.magazine-studio.json`,
      `${JSON.stringify(state, null, 2)}\n`,
      "application/json; charset=utf-8",
    )
    setToast({
      kind: "info",
      title: `Downloaded ${slug}.magazine-studio.json`,
    })
  }

  function handleDownloadTypst(): void {
    const currentIssue = issue()
    if (!currentIssue) return
    const slug = sanitizeSlug(currentIssue.slug)
    const photoPathMap = buildStudioTypstPhotoMap(currentIssue)
    const typst = exportIssueToTypst(currentIssue, { photoPathMap })
    triggerTextDownload(`${slug}.typ`, typst, "text/plain; charset=utf-8")
    setToast({
      kind: "info",
      title: `Downloaded ${slug}.typ`,
    })
  }

  async function handleAutoLayout(opts?: {
    readonly briefOverride?: StudioTripBrief
    readonly advanceVariation?: boolean
  }): Promise<void> {
    const currentBrief = opts?.briefOverride ?? brief()
    if (!currentBrief) return
    const shouldAdvance = opts?.advanceVariation ?? issue() !== null
    const nextVariation = normalizeAutoLayoutVariation(
      shouldAdvance ? layoutVariation() + 1 : layoutVariation(),
    )
    setBusyAction("layout")
    try {
      const res = await postJson<{
        issue: MagazineIssue
        warnings: readonly MagazineValidationWarning[]
      }>("/__studio/api/auto-layout", {
        photos: photos(),
        brief: currentBrief,
        fillPlaceholders: fillPlaceholders(),
        variation: nextVariation,
      })
      recordIssueSnapshot()
      setLayoutVariation(nextVariation)
      setIssue(res.issue)
      setSelectedPageIndex(0)
      scheduleAutoSave()
      const slots = computePageSlots(res.issue.pages)
      const printPages = slots[slots.length - 1]?.endPage ?? res.issue.pages.length
      const preset = AUTO_LAYOUT_VARIATIONS[nextVariation]
      const modeLabel = fillPlaceholders() ? "draft" : "issue"
      setToast({
        kind: "info",
        title: `Generated ${printPages}-page ${modeLabel} · ${preset.name} (${nextVariation + 1}/${AUTO_LAYOUT_VARIATIONS.length})`,
        detail:
          res.warnings.length > 0
            ? `${res.warnings.length} pacing/print warning(s)`
            : "Zero validation warnings.",
      })
    } catch (err) {
      setToast({
        kind: "error",
        title: "Auto-layout failed",
        detail: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusyAction(null)
    }
  }

  async function handleSelectTargetPages(targetPages: number): Promise<void> {
    const current = brief()
    if (!current || busyAction() !== null) return
    const nextBrief: StudioTripBrief = { ...current, targetPages }
    updateBrief(() => nextBrief)
    await handleAutoLayout({
      briefOverride: nextBrief,
      advanceVariation: false,
    })
  }

  async function handlePublish(allowPlaceholders = false): Promise<void> {
    const dir = activeDir()
    const currentBrief = brief()
    const currentIssue = issue()
    if (!currentBrief || !currentIssue) return
    if (!dir) {
      setToast({
        kind: "error",
        title: "Photo folder required to publish",
        detail:
          "Connect a local photo folder and replace wireframe placeholders before publishing to the live site.",
      })
      return
    }
    if (placeholderCount() > 0 && !allowPlaceholders) {
      if (publishConfirmDialogRef && !publishConfirmDialogRef.open) {
        publishConfirmDialogRef.showModal()
      }
      return
    }
    await saveDraftNow(true)
    setBusyAction("publish")
    try {
      const res = await postJson<{
        ok: boolean
        travelUrl: string
        filesWritten: readonly string[]
      }>("/__studio/api/publish", {
        dir,
        brief: currentBrief,
        issue: currentIssue,
        ...(allowPlaceholders ? { allowPlaceholders: true } : {}),
      })
      setToast({
        kind: "published",
        title: "Published magazine issue to site!",
        travelUrl: res.travelUrl,
        filesWritten: res.filesWritten,
      })
    } catch (err) {
      setToast({
        kind: "error",
        title: "Publish failed",
        detail: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusyAction(null)
    }
  }

  async function handleExportPrint(): Promise<void> {
    const dir = activeDir()
    const currentIssue = issue()
    if (!currentIssue) return
    if (dir) {
      await saveDraftNow(true)
    }
    setBusyAction("print")
    try {
      const res = await postJson<{
        ok: boolean
        outputDir: string
        files: readonly string[]
        warnings: readonly string[]
        typstAvailable: boolean
      }>("/__studio/api/export-print", {
        dir,
        issue: currentIssue,
        sheet: printSheet(),
      })
      setToast({
        kind: "printed",
        title: res.typstAvailable
          ? "Exported Print PDFs & Saddle-Stitch Booklet"
          : "Exported Typst (.typ) Source",
        outputDir: res.outputDir,
        files: res.files,
        warnings: res.warnings,
      })
    } catch (err) {
      setToast({
        kind: "error",
        title: "Print export failed",
        detail: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusyAction(null)
    }
  }

  function updatePhoto(
    filename: string,
    updater: (photo: StudioPhotoEntry) => StudioPhotoEntry,
  ) {
    let updatedEntry: StudioPhotoEntry | undefined
    setPhotos((prev) =>
      prev.map((item) => {
        if (item.filename !== filename) return item
        updatedEntry = updater(item)
        return updatedEntry
      }),
    )
    if (updatedEntry) {
      const captured = updatedEntry
      setIssue((prevIssue) =>
        prevIssue ? syncPhotoEditsIntoIssue(prevIssue, captured) : prevIssue,
      )
    }
    scheduleAutoSave()
  }

  function togglePhotoTag(filename: string, tag: PhotoTag) {
    updatePhoto(filename, (p) => {
      const exists = p.tags.includes(tag)
      return {
        ...p,
        tags: exists ? p.tags.filter((t) => t !== tag) : [...p.tags, tag],
      }
    })
  }

  function updateBrief(updater: (prev: StudioTripBrief) => StudioTripBrief) {
    const current = brief()
    if (!current) return
    const next = updater(current)
    setBrief(next)
    setIssue((prevIssue) =>
      prevIssue
        ? {
            ...prevIssue,
            slug: next.slug,
            magazineTitle: next.magazineTitle,
            issue: next.issue,
            tripTitle: next.tripTitle,
            date: next.date,
            theme: next.theme,
          }
        : prevIssue,
    )
    scheduleAutoSave()
  }

  // Computed photo stats and filtering
  const photoStats = createMemo(() => {
    const list = photos()
    const skipped = list.filter((p) => p.tags.includes("skip")).length
    const favs = list.filter((p) => p.tags.includes("fav")).length
    return {
      total: list.length,
      active: list.length - skipped,
      skipped,
      favs,
    }
  })

  const filteredPhotos = createMemo(() => {
    const list = photos()
    const filter = photoFilter()
    switch (filter) {
      case "all":
        return list
      case "active":
        return list.filter((p) => !p.tags.includes("skip"))
      case "fav":
        return list.filter((p) => p.tags.includes("fav"))
      case "featured":
        return list.filter(
          (p) =>
            p.tags.includes("cover") ||
            p.tags.includes("back") ||
            p.tags.includes("spread"),
        )
      case "skipped":
        return list.filter((p) => p.tags.includes("skip"))
    }
  })

  const activePhotos = createMemo(() =>
    photos().filter((p) => !p.tags.includes("skip")),
  )

  const currentFocalPhoto = createMemo<StudioPhotoEntry | null>(() => {
    const name = focalFilename()
    if (!name) return null
    return photos().find((p) => p.filename === name) ?? null
  })

  function openFocalPicker(filename: string) {
    setFocalFilename(filename)
    if (focalDialogRef && !focalDialogRef.open) {
      focalDialogRef.showModal()
    }
  }

  function stepFocalPhoto(delta: -1 | 1) {
    const list = filteredPhotos()
    const current = focalFilename()
    if (!current || list.length <= 1) return
    const idx = list.findIndex((p) => p.filename === current)
    if (idx < 0) return
    const nextIdx = (idx + delta + list.length) % list.length
    const next = list[nextIdx]
    if (next) setFocalFilename(next.filename)
  }

  function setFocalFromPointer(clientX: number, clientY: number) {
    const stage = focalStageRef
    const current = currentFocalPhoto()
    if (!stage || !current) return
    const rect = stage.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)))
    const y = Math.max(0, Math.min(100, Math.round(((clientY - rect.top) / rect.height) * 100)))
    updatePhoto(current.filename, (p) => ({ ...p, focalPoint: { x, y } }))
  }

  // Layout & Validation memos
  const pageSlots = createMemo(() => {
    const current = issue()
    return current ? computePageSlots(current.pages) : []
  })

  const totalPrintPages = createMemo(() => {
    const slots = pageSlots()
    return slots[slots.length - 1]?.endPage ?? 0
  })

  const placeholderCount = createMemo(() => {
    const current = issue()
    return current ? countPlaceholderPhotos(current) : 0
  })

  const issueWarnings = createMemo(() => {
    const current = issue()
    return current ? validateMagazineIssue(current, { printMode: true }) : []
  })

  const selectedPage = createMemo<MagazinePage | null>(() => {
    const current = issue()
    if (!current) return null
    return current.pages[selectedPageIndex()] ?? null
  })

  const photoUsageMap = createMemo(() => buildPhotoUsageMap(issue()))

  const pickerCandidates = createMemo(() => {
    const usage = photoUsageMap()
    const filter = pickerFilter()
    const q = pickerQuery().trim().toLowerCase()
    const base = activePhotos().filter((p) => {
      if (filter === "unused" && (usage.get(p.filename)?.length ?? 0) > 0) {
        return false
      }
      if (filter === "fav" && !p.tags.includes("fav")) {
        return false
      }
      if (q) {
        const hay = `${p.filename} ${p.place ?? ""} ${p.caption ?? ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...base].sort((a, b) => {
      const aUsed = (usage.get(a.filename)?.length ?? 0) > 0 ? 1 : 0
      const bUsed = (usage.get(b.filename)?.length ?? 0) > 0 ? 1 : 0
      return aUsed - bUsed
    })
  })

  // Clamp selectedPageIndex if issue pages shrink
  createEffect(() => {
    const len = issue()?.pages.length ?? 0
    if (len > 0 && selectedPageIndex() >= len) {
      setSelectedPageIndex(len - 1)
    }
  })

  // Clamp selectedPhotoIndex when filter changes
  createEffect(() => {
    const len = filteredPhotos().length
    if (len === 0) {
      setSelectedPhotoIndex(0)
    } else if (selectedPhotoIndex() >= len) {
      setSelectedPhotoIndex(len - 1)
    }
  })

  function recordIssueSnapshot() {
    const current = issue()
    if (!current) return
    setIssueHistory((prev) => pushIssueHistory(prev, current))
  }

  function handleUndo() {
    const current = issue()
    if (!current) return
    const result = undoIssueHistory(issueHistory(), current)
    if (!result) return
    setIssueHistory(result.history)
    setIssue(result.issue)
    if (
      result.issue.pages.length > 0 &&
      selectedPageIndex() >= result.issue.pages.length
    ) {
      setSelectedPageIndex(result.issue.pages.length - 1)
    }
    scheduleAutoSave()
  }

  function handleRedo() {
    const current = issue()
    if (!current) return
    const result = redoIssueHistory(issueHistory(), current)
    if (!result) return
    setIssueHistory(result.history)
    setIssue(result.issue)
    if (
      result.issue.pages.length > 0 &&
      selectedPageIndex() >= result.issue.pages.length
    ) {
      setSelectedPageIndex(result.issue.pages.length - 1)
    }
    scheduleAutoSave()
  }

  function mutatePages(updater: (pages: readonly MagazinePage[]) => readonly MagazinePage[]) {
    setIssue((prev) => {
      if (!prev) return prev
      return { ...prev, pages: updater(prev.pages) }
    })
    scheduleAutoSave()
  }

  function movePage(index: number, delta: -1 | 1) {
    const target = index + delta
    const current = issue()
    if (!current || target < 0 || target >= current.pages.length) return
    recordIssueSnapshot()
    mutatePages((pages) => {
      const copy = [...pages]
      const item = copy[index]
      copy.splice(index, 1)
      copy.splice(target, 0, item)
      return copy
    })
    setSelectedPageIndex(target)
  }

  function deletePage(index: number) {
    const current = issue()
    if (!current || current.pages.length <= 1) return
    recordIssueSnapshot()
    mutatePages((pages) => pages.filter((_, i) => i !== index))
    setSelectedPageIndex((prev) => Math.max(0, Math.min(prev, current.pages.length - 2)))
  }

  function handleAddPage(type: MagazinePageType) {
    const currentBrief = brief()
    if (!currentBrief) return
    const nextPage = createDefaultPageForType(type, photos(), currentBrief)
    const current = issue()
    if (!current) {
      setIssue({
        schemaVersion: 1,
        slug: currentBrief.slug,
        magazineTitle: currentBrief.magazineTitle,
        issue: currentBrief.issue,
        tripTitle: currentBrief.tripTitle,
        date: currentBrief.date,
        theme: currentBrief.theme,
        pages: [nextPage],
      })
      setSelectedPageIndex(0)
      scheduleAutoSave()
      return
    }
    recordIssueSnapshot()
    const insertAt = Math.min(current.pages.length, selectedPageIndex() + 1)
    mutatePages((pages) => [
      ...pages.slice(0, insertAt),
      nextPage,
      ...pages.slice(insertAt),
    ])
    setSelectedPageIndex(insertAt)
  }

  const filteredLayoutPickerTypes = createMemo(() =>
    filterLayoutPickerTypes(layoutPickerCategory(), layoutPickerQuery()),
  )

  function openLayoutPicker(target: LayoutPickerTarget) {
    setLayoutPickerTarget(target)
    setLayoutPickerCategory("all")
    setLayoutPickerQuery("")
    if (layoutPickerDialogRef && !layoutPickerDialogRef.open) {
      layoutPickerDialogRef.showModal()
    }
  }

  function applyLayoutPickerChoice(type: MagazinePageType) {
    const target = layoutPickerTarget()
    if (!target) return
    if (target.mode === "switch") {
      handleSwitchPageLayout(type, target.pageIndex)
    } else {
      handleAddPage(type)
    }
    layoutPickerDialogRef?.close()
  }

  function updateSelectedPage(updater: (page: MagazinePage) => MagazinePage) {
    const idx = selectedPageIndex()
    mutatePages((pages) => pages.map((p, i) => (i === idx ? updater(p) : p)))
  }

  function handleSwitchPageLayout(
    targetType: MagazinePageType,
    overridePageIndex?: number,
  ) {
    const currentBrief = brief()
    const currentIssue = issue()
    const idx = overridePageIndex ?? selectedPageIndex()
    const currentPage = currentIssue?.pages[idx]
    if (!currentBrief || !currentPage || currentPage.type === targetType) return
    recordIssueSnapshot()
    const converted = switchPageLayout(
      currentPage,
      targetType,
      photos(),
      currentBrief,
    )
    mutatePages((pages) => pages.map((p, i) => (i === idx ? converted : p)))
  }

  function handleCyclePageLayout(
    direction: "prev" | "next",
    overridePageIndex?: number,
  ) {
    const currentBrief = brief()
    const currentIssue = issue()
    const idx = overridePageIndex ?? selectedPageIndex()
    const currentPage = currentIssue?.pages[idx]
    if (!currentBrief || !currentPage) return
    const shifted = cyclePageLayout(
      currentPage,
      direction,
      photos(),
      currentBrief,
    )
    if (shifted === currentPage) return
    recordIssueSnapshot()
    mutatePages((pages) => pages.map((p, i) => (i === idx ? shifted : p)))
  }

  function openPhotoPicker(
    slotKey: string,
    slotLabel: string,
    currentSrc: string,
    overridePageIndex?: number,
  ) {
    const pageIndex = overridePageIndex ?? selectedPageIndex()
    const currentFilename = extractNormalizedPhotoFilename(currentSrc)
    setPickerTarget({ pageIndex, slotKey, slotLabel, currentFilename })
    setPickerFilter("all")
    setPickerQuery("")
    if (pickerDialogRef && !pickerDialogRef.open) {
      pickerDialogRef.showModal()
    }
  }

  function handleReaderPlaceholderSlotClick(info: {
    readonly pageIndex: number
    readonly slotIndex: number
    readonly photo: MagazinePhoto
  }): boolean {
    if (photos().length === 0) return false
    const current = issue()
    const page = current?.pages[info.pageIndex]
    if (!page) return false
    const slots = getEditablePhotoSlots(page)
    const slot = slots[info.slotIndex]
    if (!slot) return false
    setSelectedPageIndex(info.pageIndex)
    openPhotoPicker(slot.key, slot.label, slot.photo.src, info.pageIndex)
    return true
  }

  function applyPickerPhoto(entry: StudioPhotoEntry) {
    const target = pickerTarget()
    if (!target) return
    recordIssueSnapshot()
    const replacement = studioEntryToMagazinePhoto(entry)
    mutatePages((pages) =>
      pages.map((page, idx) =>
        idx === target.pageIndex
          ? replacePhotoSlotOnPage(page, target.slotKey, replacement)
          : page,
      ),
    )
    pickerDialogRef?.close()
  }

  function handleTabKeyDown(event: KeyboardEvent, currentIdx: number) {
    let nextIdx = -1
    if (event.key === "ArrowRight") nextIdx = (currentIdx + 1) % TAB_ITEMS.length
    else if (event.key === "ArrowLeft")
      nextIdx = (currentIdx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length
    else if (event.key === "Home") nextIdx = 0
    else if (event.key === "End") nextIdx = TAB_ITEMS.length - 1
    if (nextIdx >= 0) {
      event.preventDefault()
      const targetTab = TAB_ITEMS[nextIdx]
      if (targetTab) {
        setActiveTab(targetTab.id)
        const el = document.getElementById(`${tabBaseId}-tab-${targetTab.id}`)
        el?.focus()
      }
    }
  }

  return (
    <div class="studio-shell">
      {/* Top Bar */}
      <header class="studio-panel p-4 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="editorial-kicker">Local Dev Composer</p>
            <h1 class="font-serif text-2xl font-medium text-ink">
              Magazine Studio
            </h1>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-xs text-ink-muted px-2">
              {saveState() === "saving"
                ? "Saving draft…"
                : saveState() === "dirty"
                  ? "Unsaved edits"
                  : saveState() === "saved"
                    ? "Draft saved"
                    : saveState() === "error"
                      ? "Save failed"
                      : "Ready"}
            </span>
            <button
              type="button"
              class="studio-btn"
              disabled={busyAction() !== null}
              onClick={handleNewWireframeDraft}
            >
              New Wireframe Draft
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!issue() || busyAction() !== null}
              onClick={openFullScreenPreview}
            >
              Full-Screen Preview
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!activeDir() || busyAction() !== null}
              onClick={() => void saveDraftNow(false)}
            >
              Save Draft
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!activeDir() || busyAction() !== null}
              onClick={() => void handleReloadDraft()}
            >
              {busyAction() === "reload" ? "Reloading…" : "Reload Draft"}
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!brief() || !issue() || busyAction() !== null}
              onClick={handleDownloadDraftJson}
            >
              Download Draft JSON
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!issue() || busyAction() !== null}
              onClick={handleDownloadTypst}
            >
              Download Typst (.typ)
            </button>
            <button
              type="button"
              class="studio-btn"
              disabled={!activeDir() || !brief() || busyAction() !== null}
              onClick={() => void handleCopyAiPrompt()}
            >
              {copiedPrompt() ? "Copied AI Prompt" : "Copy AI Prompt"}
            </button>
            <button
              type="button"
              class="studio-btn studio-btn--atlas"
              disabled={!issue() || busyAction() !== null}
              onClick={() => void handlePublish()}
            >
              {busyAction() === "publish" ? "Publishing…" : "Publish to Site"}
            </button>
            <div class="inline-flex items-center gap-1.5">
              <select
                aria-label="Booklet paper size"
                class="studio-select !w-auto !py-1.5 !text-xs font-mono"
                value={printSheet()}
                onChange={(e) => setPrintSheet(e.currentTarget.value)}
              >
                <option value="letter">Letter</option>
                <option value="a4">A4</option>
                <option value="tabloid">Tabloid 11×17</option>
                <option value="a3">A3</option>
              </select>
              <button
                type="button"
                class="studio-btn studio-btn--primary"
                disabled={!issue() || busyAction() !== null}
                onClick={() => void handleExportPrint()}
              >
                {busyAction() === "print" ? "Exporting…" : "Export Print PDF"}
              </button>
            </div>
          </div>
        </div>

        {/* Folder Selector Bar */}
        <form
          class="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void scanFolder(dirInput())
          }}
        >
          <input
            type="text"
            class="studio-input flex-1 min-w-[16rem] font-mono text-xs"
            placeholder="/path/to/trip-photos (or ~/Projects/travel-magazine/photos)"
            aria-label="Local trip photos folder path"
            value={dirInput()}
            onInput={(e) => setDirInput(e.currentTarget.value)}
          />
          <button
            type="button"
            class="studio-btn"
            disabled={busyAction() !== null}
            onClick={() => void handlePickFolder()}
          >
            Browse…
          </button>
          <button
            type="submit"
            class="studio-btn studio-btn--primary"
            disabled={busyAction() !== null}
          >
            {busyAction() === "scan" ? "Scanning…" : "Scan Folder"}
          </button>
          <Show when={defaultSampleDir()}>
            {(samplePath) => (
              <button
                type="button"
                class="studio-btn"
                disabled={busyAction() !== null}
                onClick={() => {
                  setDirInput(samplePath())
                  void scanFolder(samplePath())
                }}
              >
                Load Sample Folder
              </button>
            )}
          </Show>
        </form>
      </header>

      {/* Feedback Banner */}
      <Show when={toast()}>
        {(currentToast) => {
          const t = currentToast()
          return (
            <div
              role="status"
              class={`studio-panel p-3.5 flex flex-wrap items-start justify-between gap-3 ${
                t.kind === "error" ? "border-red-500/60" : "border-atlas/50"
              }`}
            >
              <div class="space-y-1 text-sm">
                <p class="font-medium text-ink">{t.title}</p>
                {t.kind === "info" || t.kind === "error" ? (
                  <Show when={t.detail}>
                    <p class="font-mono text-xs text-ink-muted">{t.detail}</p>
                  </Show>
                ) : null}
                {t.kind === "published" ? (
                  <div class="flex flex-wrap items-center gap-3 text-xs font-mono">
                    <a
                      href={t.travelUrl}
                      class="text-accent underline underline-offset-4 font-semibold"
                    >
                      Open {t.travelUrl} →
                    </a>
                    <span class="text-ink-muted">
                      ({t.filesWritten.length} files written)
                    </span>
                  </div>
                ) : null}
                {t.kind === "printed" ? (
                  <div class="space-y-1 text-xs font-mono text-ink-muted">
                    <p>Output folder: {t.outputDir}</p>
                    <p>Files: {t.files.join(", ")}</p>
                    <Show when={t.warnings.length > 0}>
                      <ul class="list-disc pl-4 text-amber-700 dark:text-amber-300">
                        <For each={t.warnings}>{(w) => <li>{w}</li>}</For>
                      </ul>
                    </Show>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                onClick={() => setToast(null)}
              >
                Dismiss
              </button>
            </div>
          )
        }}
      </Show>

      {/* Empty State before scan */}
      <Show
        when={brief() !== null}
        fallback={
          <section class="studio-panel p-8 text-center space-y-4">
            <p class="editorial-kicker">Getting Started</p>
            <h2 class="font-serif text-xl text-ink">
              Select a local folder of trip photos or start a Wireframe Draft
            </h2>
            <p class="text-sm text-ink-muted max-w-xl mx-auto">
              Point Studio at any folder of JPEG, PNG, WebP, or HEIC photos — or
              spin up a complete placeholder-filled magazine immediately with zero
              photos and drop real photos in later.
            </p>
            <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                class="studio-btn studio-btn--primary"
                disabled={busyAction() !== null}
                onClick={handleNewWireframeDraft}
              >
                New Wireframe Draft
              </button>
            </div>
            <p class="font-mono text-xs text-ink-muted">
              Typst print engine:{" "}
              {typstAvailable()
                ? "Detected (PDF & booklet export ready)"
                : "Not installed (exports .typ source)"}
            </p>
          </section>
        }
      >
        {/* Workflow Tablist */}
        <div role="tablist" aria-label="Studio workflow" class="studio-tablist">
          <For each={TAB_ITEMS}>
            {(tab, idx) => (
              <button
                type="button"
                role="tab"
                id={`${tabBaseId}-tab-${tab.id}`}
                aria-selected={activeTab() === tab.id ? "true" : "false"}
                tabIndex={activeTab() === tab.id ? 0 : -1}
                class="studio-tab"
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx())}
              >
                {tab.label}
              </button>
            )}
          </For>
        </div>

        {/* TAB 1: CURATE PHOTOS */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-curate`}
          hidden={activeTab() !== "curate"}
        >
          <Show
            when={photos().length > 0}
            fallback={
              <div class="pt-2">
                <section class="studio-panel p-8 text-center space-y-3">
                  <p class="editorial-kicker">Wireframe Draft Mode</p>
                  <h2 class="font-serif text-xl text-ink">
                    No photo folder connected yet
                  </h2>
                  <p class="text-sm text-ink-muted max-w-xl mx-auto">
                    Wireframe Draft Mode — no photo folder connected yet. Paste
                    a folder path above anytime to match real photos into your
                    draft, or jump to Trip Brief / Layout &amp; Preview.
                  </p>
                  <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      class="studio-btn"
                      onClick={() => setActiveTab("brief")}
                    >
                      2. Trip Brief →
                    </button>
                    <button
                      type="button"
                      class="studio-btn studio-btn--primary"
                      onClick={() => setActiveTab("layout")}
                    >
                      3. Layout &amp; Preview →
                    </button>
                  </div>
                </section>
              </div>
            }
          >
          <div class="space-y-4 pt-2">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="filter-pill-row">
                <For each={PHOTO_FILTERS}>
                  {(f) => (
                    <button
                      type="button"
                      class="studio-tag-pill"
                      aria-pressed={photoFilter() === f.id ? "true" : "false"}
                      onClick={() => setPhotoFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  )}
                </For>
              </div>
              <p class="font-mono text-xs text-ink-muted">
                {photoStats().total} photos · {photoStats().active} active ·{" "}
                {photoStats().favs} fav · {photoStats().skipped} skipped
              </p>
            </div>

            <div class="studio-shortcut-bar" aria-label="Keyboard culling shortcuts">
              <span>
                <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> Navigate
              </span>
              <span>
                <kbd>F</kbd> #fav
              </span>
              <span>
                <kbd>X</kbd> #skip
              </span>
              <span>
                <kbd>C</kbd> #cover
              </span>
              <span>
                <kbd>S</kbd> #spread
              </span>
              <span>
                <kbd>U</kbd> #us
              </span>
              <span>
                <kbd>B</kbd> #back
              </span>
              <span>
                <kbd>Enter</kbd> / <kbd>Space</kbd> Focal
              </span>
            </div>

            <div ref={curateGridRef} class="studio-photo-grid">
              <For each={filteredPhotos()}>
                {(photo, idx) => {
                  const isSkipped = () => photo.tags.includes("skip")
                  const isSelected = () => selectedPhotoIndex() === idx()
                  return (
                    <article
                      data-photo-index={idx()}
                      class={`studio-photo-card not-prose ${
                        isSkipped() ? "studio-photo-card--skipped" : ""
                      } ${isSelected() ? "studio-photo-card--selected" : ""}`}
                      onClick={() => setSelectedPhotoIndex(idx())}
                    >
                      <button
                        type="button"
                        class="studio-thumb-box p-0 border-0"
                        aria-label={`Adjust focal point for ${photo.filename}`}
                        onClick={() => openFocalPicker(photo.filename)}
                      >
                        <img
                          src={photo.thumbUrl}
                          alt={photo.caption ?? photo.filename}
                          class="studio-thumb-img"
                          style={{
                            "object-position": `${photo.focalPoint.x}% ${photo.focalPoint.y}%`,
                          }}
                          loading={idx() >= 2 ? "lazy" : undefined}
                          fetchpriority={idx() < 2 ? "high" : undefined}
                        />
                        <span
                          class="studio-focal-dot"
                          style={{
                            left: `${photo.focalPoint.x}%`,
                            top: `${photo.focalPoint.y}%`,
                          }}
                          aria-hidden="true"
                        />
                      </button>

                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-mono text-ink truncate" title={photo.filename}>
                          {photo.filename}
                        </span>
                        <span class="font-mono text-[11px] uppercase text-ink-muted shrink-0">
                          {photo.shape} · {photo.width}×{photo.height}
                        </span>
                      </div>

                      <div class="flex flex-wrap gap-1">
                        <For each={ALL_PHOTO_TAGS}>
                          {(tag) => (
                            <button
                              type="button"
                              aria-pressed={
                                photo.tags.includes(tag) ? "true" : "false"
                              }
                              class={`studio-tag-pill ${
                                tag === "skip" ? "studio-tag-pill--skip" : ""
                              }`}
                              onClick={() => togglePhotoTag(photo.filename, tag)}
                            >
                              #{tag}
                            </button>
                          )}
                        </For>
                      </div>

                      <div class="flex items-center gap-1.5">
                        <input
                          type="text"
                          class="studio-input !py-1 !text-xs flex-1"
                          placeholder="Add caption…"
                          aria-label={`Caption for ${photo.filename}`}
                          value={photo.caption ?? ""}
                          onInput={(e) => {
                            const val = e.currentTarget.value
                            updatePhoto(photo.filename, (p) => ({
                              ...p,
                              ...(val.trim() ? { caption: val } : { caption: undefined }),
                            }))
                          }}
                        />
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                          onClick={() => openFocalPicker(photo.filename)}
                        >
                          Focal
                        </button>
                      </div>

                      <div class="flex items-center gap-1.5">
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px] flex-1"
                          onClick={() =>
                            void handleOpenExternal(photo.filename, "affinity")
                          }
                        >
                          Affinity
                        </button>
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px] flex-1"
                          onClick={() =>
                            void handleOpenExternal(photo.filename, "finder")
                          }
                        >
                          Finder
                        </button>
                      </div>
                    </article>
                  )
                }}
              </For>
            </div>
          </div>
          </Show>
        </div>

        {/* TAB 2: TRIP BRIEF */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-brief`}
          hidden={activeTab() !== "brief"}
        >
          <Show when={brief()}>
            {(bAccessor) => {
              const b = () => bAccessor()
              const activeThemeKey = () => {
                const t = b().theme
                return t.kind === "named" ? t.name : "auto"
              }

              return (
                <div class="space-y-6 pt-2">
                  {/* Live Draft Banner */}
                  <Show when={issue()}>
                    <section class="studio-panel p-4 flex flex-wrap items-center justify-between gap-3">
                      <div class="flex flex-wrap items-center gap-2.5 text-xs font-mono">
                        <span class="text-ink font-semibold">
                          Live Draft: {pageSlots().length} layout slots ({totalPrintPages()} print pages)
                        </span>
                        <Show when={placeholderCount() > 0}>
                          <span class="studio-placeholder-badge">
                            {placeholderCount()} placeholder slot{placeholderCount() === 1 ? "" : "s"} remaining
                          </span>
                        </Show>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1.5 text-xs"
                          onClick={openFullScreenPreview}
                        >
                          Full-Screen Preview
                        </button>
                        <button
                          type="button"
                          class="studio-btn studio-btn--primary !min-block-size-0 !py-1.5 text-xs"
                          onClick={() => setActiveTab("layout")}
                        >
                          Open Layout &amp; Preview →
                        </button>
                      </div>
                    </section>
                  </Show>

                  {/* Core Metadata */}
                  <section class="studio-panel p-5 space-y-4">
                    <h2 class="font-serif text-lg font-medium text-ink">
                      Issue &amp; Atlas Metadata
                    </h2>
                    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Magazine Title</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().magazineTitle}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              magazineTitle: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Issue #</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().issue}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              issue: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Trip Title</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().tripTitle}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              tripTitle: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>URL Slug</span>
                        <input
                          type="text"
                          class="studio-input font-mono"
                          value={b().slug}
                          onChange={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              slug: sanitizeSlug(e.currentTarget.value),
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Date Range</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().date}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              date: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Target Pages</span>
                        <select
                          class="studio-select"
                          value={String(b().targetPages)}
                          onChange={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              targetPages: Number.parseInt(e.currentTarget.value, 10),
                            }))
                          }
                        >
                          <For each={TARGET_PAGE_OPTIONS}>
                            {(n) => <option value={String(n)}>{n} pages</option>}
                          </For>
                        </select>
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>City</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().city}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              city: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Country</span>
                        <input
                          type="text"
                          class="studio-input"
                          value={b().country}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              country: e.currentTarget.value,
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Region</span>
                        <select
                          class="studio-select"
                          value={b().region}
                          onChange={(e) => {
                            const val = e.currentTarget.value
                            if (isTravelRegion(val)) {
                              updateBrief((prev) => ({
                                ...prev,
                                region: val as TravelRegion,
                              }))
                            }
                          }}
                        >
                          <For each={TRAVEL_REGIONS}>
                            {(r) => <option value={r}>{r}</option>}
                          </For>
                        </select>
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Stamp Code (2–5 chars)</span>
                        <input
                          type="text"
                          maxLength={5}
                          class="studio-input font-mono uppercase"
                          value={b().stampCode}
                          onInput={(e) =>
                            updateBrief((prev) => ({
                              ...prev,
                              stampCode: e.currentTarget.value.toUpperCase().slice(0, 5),
                            }))
                          }
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Latitude</span>
                        <input
                          type="number"
                          step="0.0001"
                          class="studio-input font-mono"
                          value={b().lat}
                          onInput={(e) => {
                            const num = Number.parseFloat(e.currentTarget.value)
                            if (Number.isFinite(num)) {
                              updateBrief((prev) => ({ ...prev, lat: num }))
                            }
                          }}
                        />
                      </label>
                      <label class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Longitude</span>
                        <input
                          type="number"
                          step="0.0001"
                          class="studio-input font-mono"
                          value={b().lng}
                          onInput={(e) => {
                            const num = Number.parseFloat(e.currentTarget.value)
                            if (Number.isFinite(num)) {
                              updateBrief((prev) => ({ ...prev, lng: num }))
                            }
                          }}
                        />
                      </label>
                    </div>
                    <label class="block space-y-1 text-xs font-mono text-ink-muted">
                      <span>Summary / Cover Tagline</span>
                      <textarea
                        rows={2}
                        class="studio-textarea"
                        value={b().summary}
                        onInput={(e) =>
                          updateBrief((prev) => ({
                            ...prev,
                            summary: e.currentTarget.value,
                          }))
                        }
                      />
                    </label>
                  </section>

                  {/* Theme Picker */}
                  <section class="studio-panel p-5 space-y-3">
                    <h2 class="font-serif text-lg font-medium text-ink">
                      Color Theme
                    </h2>
                    <div class="grid gap-2.5 sm:grid-cols-2 md:grid-cols-5">
                      {(() => {
                        const autoPalette = resolveMagazineTheme(suggestedTheme())
                        return (
                          <button
                            type="button"
                            class={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-left ${
                              activeThemeKey() === "auto"
                                ? "border-accent bg-accent/10"
                                : "border-border bg-bg"
                            }`}
                            onClick={() =>
                              updateBrief((prev) => ({
                                ...prev,
                                theme: suggestedTheme(),
                              }))
                            }
                          >
                            <div>
                              <p class="text-xs font-medium text-ink">
                                Auto (Photos)
                              </p>
                              <p class="font-mono text-[10px] text-ink-muted">
                                Extracted palette
                              </p>
                            </div>
                            <span class="inline-flex gap-1">
                              <span
                                class="w-4 h-4 rounded-full border border-black/15"
                                style={{
                                  "background-color": autoPalette.colors.paper,
                                }}
                              />
                              <span
                                class="w-4 h-4 rounded-full border border-black/15"
                                style={{
                                  "background-color": autoPalette.colors.accent,
                                }}
                              />
                              <span
                                class="w-4 h-4 rounded-full border border-black/15"
                                style={{
                                  "background-color": autoPalette.colors.ink,
                                }}
                              />
                            </span>
                          </button>
                        )
                      })()}

                      <For each={MAGAZINE_THEME_NAMES}>
                        {(name) => {
                          const def = MAGAZINE_THEMES[name]
                          return (
                            <button
                              type="button"
                              class={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-left ${
                                activeThemeKey() === name
                                  ? "border-accent bg-accent/10"
                                  : "border-border bg-bg"
                              }`}
                              onClick={() =>
                                updateBrief((prev) => ({
                                  ...prev,
                                  theme: { kind: "named", name },
                                }))
                              }
                            >
                              <span class="text-xs font-medium text-ink">
                                {def.label}
                              </span>
                              <span class="inline-flex gap-1">
                                <span
                                  class="w-4 h-4 rounded-full border border-black/15"
                                  style={{ "background-color": def.colors.paper }}
                                />
                                <span
                                  class="w-4 h-4 rounded-full border border-black/15"
                                  style={{ "background-color": def.colors.accent }}
                                />
                                <span
                                  class="w-4 h-4 rounded-full border border-black/15"
                                  style={{ "background-color": def.colors.ink }}
                                />
                              </span>
                            </button>
                          )
                        }}
                      </For>
                    </div>
                  </section>

                  {/* Route & At a Glance */}
                  <div class="grid gap-6 lg:grid-cols-2">
                    <section class="studio-panel p-5 space-y-3">
                      <div class="flex items-center justify-between">
                        <h2 class="font-serif text-lg font-medium text-ink">
                          Route Stops
                        </h2>
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                          onClick={() =>
                            updateBrief((prev) => ({
                              ...prev,
                              routeStops: [
                                ...prev.routeStops,
                                { place: "", when: "", note: "" },
                              ],
                            }))
                          }
                        >
                          + Add Stop
                        </button>
                      </div>
                      <For each={b().routeStops}>
                        {(stop, idx) => (
                          <div class="grid grid-cols-1 sm:grid-cols-[1fr_0.8fr_1.2fr_auto] gap-2 items-center">
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Place"
                              value={stop.place}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  routeStops: prev.routeStops.map((s, i) =>
                                    i === idx() ? { ...s, place: val } : s,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="When"
                              value={stop.when ?? ""}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  routeStops: prev.routeStops.map((s, i) =>
                                    i === idx() ? { ...s, when: val } : s,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Short note"
                              value={stop.note ?? ""}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  routeStops: prev.routeStops.map((s, i) =>
                                    i === idx() ? { ...s, note: val } : s,
                                  ),
                                }))
                              }}
                            />
                            <button
                              type="button"
                              class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                              aria-label="Remove route stop"
                              onClick={() =>
                                updateBrief((prev) => ({
                                  ...prev,
                                  routeStops: prev.routeStops.filter(
                                    (_, i) => i !== idx(),
                                  ),
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </For>
                    </section>

                    <section class="studio-panel p-5 space-y-3">
                      <div class="flex items-center justify-between">
                        <h2 class="font-serif text-lg font-medium text-ink">
                          At a Glance Numbers
                        </h2>
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                          onClick={() =>
                            updateBrief((prev) => ({
                              ...prev,
                              numbers: [...prev.numbers, { value: "", label: "" }],
                            }))
                          }
                        >
                          + Add Number
                        </button>
                      </div>
                      <For each={b().numbers}>
                        {(fact, idx) => (
                          <div class="grid grid-cols-[0.7fr_1.3fr_auto] gap-2 items-center">
                            <input
                              type="text"
                              class="studio-input !text-xs font-mono"
                              placeholder="11"
                              value={fact.value}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  numbers: prev.numbers.map((n, i) =>
                                    i === idx() ? { ...n, value: val } : n,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="days"
                              value={fact.label}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  numbers: prev.numbers.map((n, i) =>
                                    i === idx() ? { ...n, label: val } : n,
                                  ),
                                }))
                              }}
                            />
                            <button
                              type="button"
                              class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                              aria-label="Remove glance fact"
                              onClick={() =>
                                updateBrief((prev) => ({
                                  ...prev,
                                  numbers: prev.numbers.filter((_, i) => i !== idx()),
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </For>
                    </section>
                  </div>

                  {/* About the trip & Quote */}
                  <section class="studio-panel p-5 space-y-4">
                    <h2 class="font-serif text-lg font-medium text-ink">
                      About the Trip &amp; Pull Quote
                    </h2>
                    <div class="grid gap-4 lg:grid-cols-2">
                      <label class="block space-y-1 text-xs font-mono text-ink-muted">
                        <span>About the trip (2–4 sentences)</span>
                        <textarea
                          rows={4}
                          class="studio-textarea"
                          value={b().aboutTrip?.body ?? ""}
                          onInput={(e) => {
                            const val = e.currentTarget.value
                            updateBrief((prev) => ({
                              ...prev,
                              aboutTrip: {
                                title: prev.aboutTrip?.title ?? "About the trip",
                                kicker: prev.aboutTrip?.kicker ?? "The trip",
                                body: val,
                              },
                            }))
                          }}
                        />
                      </label>
                      <div class="space-y-3">
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Memorable Quote</span>
                          <input
                            type="text"
                            class="studio-input"
                            placeholder="Just one more street."
                            value={b().quote?.body ?? ""}
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateBrief((prev) => ({
                                ...prev,
                                quote: val.trim()
                                  ? { body: val, ...(prev.quote?.by ? { by: prev.quote.by } : {}) }
                                  : undefined,
                              }))
                            }}
                          />
                        </label>
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Quote Attribution (optional)</span>
                          <input
                            type="text"
                            class="studio-input"
                            value={b().quote?.by ?? ""}
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateBrief((prev) => ({
                                ...prev,
                                quote: prev.quote
                                  ? {
                                      body: prev.quote.body,
                                      ...(val.trim() ? { by: val } : {}),
                                    }
                                  : undefined,
                              }))
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </section>

                  {/* Best & Worst + Things We Loved */}
                  <div class="grid gap-6 lg:grid-cols-2">
                    <section class="studio-panel p-5 space-y-3">
                      <div class="flex items-center justify-between">
                        <h2 class="font-serif text-lg font-medium text-ink">
                          Best &amp; Worst
                        </h2>
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                          onClick={() =>
                            updateBrief((prev) => ({
                              ...prev,
                              bestWorst: [
                                ...(prev.bestWorst ?? []),
                                { name: "", best: "", worst: "" },
                              ],
                            }))
                          }
                        >
                          + Add Person
                        </button>
                      </div>
                      <For each={b().bestWorst ?? []}>
                        {(entry, idx) => (
                          <div class="p-3 rounded-lg border border-border bg-bg space-y-2">
                            <div class="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                class="studio-input !text-xs font-medium"
                                placeholder="Name"
                                value={entry.name}
                                onInput={(e) => {
                                  const val = e.currentTarget.value
                                  updateBrief((prev) => ({
                                    ...prev,
                                    bestWorst: (prev.bestWorst ?? []).map(
                                      (item: StudioBestWorstEntry, i) =>
                                        i === idx() ? { ...item, name: val } : item,
                                    ),
                                  }))
                                }}
                              />
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                                onClick={() =>
                                  updateBrief((prev) => ({
                                    ...prev,
                                    bestWorst: (prev.bestWorst ?? []).filter(
                                      (_, i) => i !== idx(),
                                    ),
                                  }))
                                }
                              >
                                Remove
                              </button>
                            </div>
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Best moment…"
                              value={entry.best}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  bestWorst: (prev.bestWorst ?? []).map(
                                    (item: StudioBestWorstEntry, i) =>
                                      i === idx() ? { ...item, best: val } : item,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Worst moment…"
                              value={entry.worst}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  bestWorst: (prev.bestWorst ?? []).map(
                                    (item: StudioBestWorstEntry, i) =>
                                      i === idx() ? { ...item, worst: val } : item,
                                  ),
                                }))
                              }}
                            />
                          </div>
                        )}
                      </For>
                    </section>

                    <section class="studio-panel p-5 space-y-3">
                      <div class="flex items-center justify-between">
                        <h2 class="font-serif text-lg font-medium text-ink">
                          Things We Loved
                        </h2>
                        <button
                          type="button"
                          class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                          onClick={() =>
                            updateBrief((prev) => ({
                              ...prev,
                              thingsWeLoved: [
                                ...(prev.thingsWeLoved ?? []),
                                { name: "", note: "" },
                              ],
                            }))
                          }
                        >
                          + Add Item
                        </button>
                      </div>
                      <For each={b().thingsWeLoved ?? []}>
                        {(item, idx) => (
                          <div class="grid grid-cols-[1fr_1.4fr_auto] gap-2 items-center">
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Item"
                              value={item.name}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  thingsWeLoved: (prev.thingsWeLoved ?? []).map(
                                    (entry: StudioLovedEntry, i) =>
                                      i === idx() ? { ...entry, name: val } : entry,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Why we loved it"
                              value={item.note ?? ""}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  thingsWeLoved: (prev.thingsWeLoved ?? []).map(
                                    (entry: StudioLovedEntry, i) =>
                                      i === idx() ? { ...entry, note: val } : entry,
                                  ),
                                }))
                              }}
                            />
                            <button
                              type="button"
                              class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                              aria-label="Remove loved item"
                              onClick={() =>
                                updateBrief((prev) => ({
                                  ...prev,
                                  thingsWeLoved: (prev.thingsWeLoved ?? []).filter(
                                    (_, i) => i !== idx(),
                                  ),
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </For>
                    </section>
                  </div>

                  {/* Colophon Credits */}
                  <section class="studio-panel p-5 space-y-3">
                    <div class="flex items-center justify-between">
                      <h2 class="font-serif text-lg font-medium text-ink">
                        Colophon Credits
                      </h2>
                      <button
                        type="button"
                        class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                        onClick={() =>
                          updateBrief((prev) => ({
                            ...prev,
                            credits: [
                              ...(prev.credits ?? []),
                              { label: "", value: "" },
                            ],
                          }))
                        }
                      >
                        + Add Credit
                      </button>
                    </div>
                    <div class="grid gap-2 sm:grid-cols-2">
                      <For each={b().credits ?? []}>
                        {(credit, idx) => (
                          <div class="grid grid-cols-[0.8fr_1.2fr_auto] gap-2 items-center">
                            <input
                              type="text"
                              class="studio-input !text-xs font-mono"
                              placeholder="Photos by"
                              value={credit.label}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  credits: (prev.credits ?? []).map((c, i) =>
                                    i === idx() ? { ...c, label: val } : c,
                                  ),
                                }))
                              }}
                            />
                            <input
                              type="text"
                              class="studio-input !text-xs"
                              placeholder="Anuj"
                              value={credit.value}
                              onInput={(e) => {
                                const val = e.currentTarget.value
                                updateBrief((prev) => ({
                                  ...prev,
                                  credits: (prev.credits ?? []).map((c, i) =>
                                    i === idx() ? { ...c, value: val } : c,
                                  ),
                                }))
                              }}
                            />
                            <button
                              type="button"
                              class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                              aria-label="Remove credit"
                              onClick={() =>
                                updateBrief((prev) => ({
                                  ...prev,
                                  credits: (prev.credits ?? []).filter(
                                    (_, i) => i !== idx(),
                                  ),
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </section>
                </div>
              )
            }}
          </Show>
        </div>

        {/* TAB 3: LAYOUT & PREVIEW */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-layout`}
          hidden={activeTab() !== "layout"}
        >
          <div class="studio-layout-workspace pt-2">
            {/* Left Sidebar */}
            <aside class="studio-panel p-4 space-y-4">
              <div class="flex flex-col gap-2">
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between text-xs">
                    <span class="editorial-kicker">Pages</span>
                    <span class="font-mono text-[11px] text-ink-muted">
                      {totalPrintPages() > 0
                        ? `${totalPrintPages()}p live`
                        : `${brief()?.targetPages ?? 16}p target`}
                    </span>
                  </div>
                  <div
                    class="studio-page-count-pills"
                    role="group"
                    aria-label="Target page count"
                  >
                    <For each={TARGET_PAGE_OPTIONS}>
                      {(count) => {
                        const isActive = () => brief()?.targetPages === count
                        return (
                          <button
                            type="button"
                            class="studio-count-pill"
                            aria-pressed={isActive()}
                            disabled={busyAction() !== null}
                            onClick={() => void handleSelectTargetPages(count)}
                          >
                            {count}
                          </button>
                        )
                      }}
                    </For>
                  </div>
                </div>
                <label class="studio-switch-label">
                  <span>Fill empty slots with wireframe placeholders</span>
                  <input
                    type="checkbox"
                    switch
                    class="studio-switch-input"
                    checked={fillPlaceholders()}
                    onChange={(e) => setFillPlaceholders(e.currentTarget.checked)}
                  />
                </label>
                <button
                  type="button"
                  class="studio-btn studio-btn--primary w-full"
                  disabled={busyAction() !== null}
                  onClick={() =>
                    void handleAutoLayout({
                      advanceVariation: issue() !== null,
                    })
                  }
                >
                  {busyAction() === "layout"
                    ? "Generating Layout…"
                    : fillPlaceholders()
                      ? "Auto-Layout Draft"
                      : "Auto-Layout Issue"}
                </button>
                <p class="font-mono text-[11px] text-ink-muted text-center">
                  Style: {AUTO_LAYOUT_VARIATIONS[layoutVariation()].name} (
                  {layoutVariation() + 1}/{AUTO_LAYOUT_VARIATIONS.length})
                </p>
                <button
                  type="button"
                  class="studio-btn w-full"
                  disabled={!issue() || busyAction() !== null}
                  onClick={openFullScreenPreview}
                >
                  Full-Screen Preview
                </button>
                <Show when={placeholderCount() > 0}>
                  <span class="studio-placeholder-badge justify-center">
                    {placeholderCount()} placeholder slot
                    {placeholderCount() === 1 ? "" : "s"} remaining
                  </span>
                </Show>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="studio-btn !min-block-size-0 !py-1.5 text-xs"
                    disabled={issueHistory().past.length === 0 || !issue()}
                    title="Undo layout edit (Cmd+Z)"
                    onClick={handleUndo}
                  >
                    ↶ Undo
                  </button>
                  <button
                    type="button"
                    class="studio-btn !min-block-size-0 !py-1.5 text-xs"
                    disabled={issueHistory().future.length === 0 || !issue()}
                    title="Redo layout edit (Cmd+Shift+Z)"
                    onClick={handleRedo}
                  >
                    ↷ Redo
                  </button>
                </div>
              </div>

              {/* Validation Warnings */}
              <Show when={issueWarnings().length > 0}>
                <div class="space-y-1.5">
                  <p class="editorial-kicker">
                    Validation ({issueWarnings().length})
                  </p>
                  <div class="space-y-1.5 max-h-40 overflow-y-auto">
                    <For each={issueWarnings()}>
                      {(warn) => (
                        <button
                          type="button"
                          class={`w-full text-left text-xs p-2 rounded border ${
                            warn.severity === "error"
                              ? "border-red-500/50 bg-red-500/10 text-ink"
                              : "border-amber-500/50 bg-amber-500/10 text-ink"
                          }`}
                          onClick={() => {
                            if (warn.pageIndex !== undefined) {
                              setSelectedPageIndex(warn.pageIndex)
                            }
                          }}
                        >
                          {warn.message}
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              {/* Ordered Page List */}
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <p class="editorial-kicker">
                    Pages ({pageSlots().length} slots)
                  </p>
                </div>

                <div class="space-y-1.5 max-h-[22rem] overflow-y-auto pr-1">
                  <For each={pageSlots()}>
                    {(slot) => {
                      const def = () => getLayoutDefinition(slot.type)
                      const pageRef = () => issue()?.pages[slot.pageIndex]
                      const photoCount = () => {
                        const p = pageRef()
                        return p ? getEditablePhotoSlots(p).length : 0
                      }
                      const label = () =>
                        slot.startPage === slot.endPage
                          ? `p.${slot.startPage}`
                          : `p.${slot.startPage}–${slot.endPage}`
                      const isSelected = () =>
                        selectedPageIndex() === slot.pageIndex
                      const isCoverLocked = () =>
                        slot.type === "cover" || slot.type === "back-cover"

                      return (
                        <div
                          class={`studio-page-row ${
                            isSelected() ? "studio-page-row--active" : ""
                          }`}
                        >
                          <div class="studio-page-row-main">
                            <button
                              type="button"
                              class="flex-1 text-left flex items-center justify-between gap-2 text-xs min-w-0"
                              onClick={() => setSelectedPageIndex(slot.pageIndex)}
                            >
                              <span class="font-mono text-ink-muted shrink-0">
                                {label()}
                              </span>
                              <span class="font-medium text-ink truncate">
                                {def().label}
                              </span>
                              <span class="font-mono text-[11px] text-ink-muted shrink-0">
                                {photoCount()}p
                              </span>
                            </button>

                            <div class="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-0.5 !px-1.5 text-[11px]"
                                aria-label="Move page up"
                                disabled={slot.pageIndex === 0}
                                onClick={() => movePage(slot.pageIndex, -1)}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-0.5 !px-1.5 text-[11px]"
                                aria-label="Move page down"
                                disabled={slot.pageIndex >= pageSlots().length - 1}
                                onClick={() => movePage(slot.pageIndex, 1)}
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-0.5 !px-1.5 text-[11px]"
                                aria-label="Delete page"
                                disabled={pageSlots().length <= 1}
                                onClick={() => deletePage(slot.pageIndex)}
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <Show when={isSelected()}>
                            <div class="studio-inline-shifter">
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-0.5 !px-2 text-xs"
                                aria-label="Previous layout for selected page"
                                title={
                                  isCoverLocked()
                                    ? "Cover / Back Cover stay locked; use layout picker to override"
                                    : "Previous layout"
                                }
                                disabled={isCoverLocked()}
                                onClick={() =>
                                  handleCyclePageLayout("prev", slot.pageIndex)
                                }
                              >
                                ‹
                              </button>
                              <button
                                type="button"
                                class="studio-layout-trigger studio-layout-trigger--compact"
                                aria-label={`Choose layout for ${label()}, currently ${def().label}`}
                                onClick={() =>
                                  openLayoutPicker({
                                    mode: "switch",
                                    pageIndex: slot.pageIndex,
                                  })
                                }
                              >
                                <span class="flex items-center gap-1.5 min-w-0">
                                  <LayoutThumbnail
                                    type={slot.type}
                                    class="studio-layout-trigger-thumb"
                                  />
                                  <span class="text-[11px] font-medium text-ink truncate">
                                    {def().label}
                                  </span>
                                </span>
                                <span class="font-mono text-[10px] uppercase tracking-wider text-accent shrink-0">
                                  Pick…
                                </span>
                              </button>
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-0.5 !px-2 text-xs"
                                aria-label="Next layout for selected page"
                                title={
                                  isCoverLocked()
                                    ? "Cover / Back Cover stay locked; use layout picker to override"
                                    : "Next layout"
                                }
                                disabled={isCoverLocked()}
                                onClick={() =>
                                  handleCyclePageLayout("next", slot.pageIndex)
                                }
                              >
                                ›
                              </button>
                            </div>
                          </Show>
                        </div>
                      )
                    }}
                  </For>
                </div>

                {/* Add Page Control */}
                <div class="pt-1">
                  <button
                    type="button"
                    class="studio-btn w-full !py-1.5 text-xs"
                    onClick={() => openLayoutPicker({ mode: "add" })}
                  >
                    + Add Page…
                  </button>
                </div>
              </div>

              {/* Selected Page Inspector */}
              <Show when={selectedPage()}>
                {(pageAccessor) => {
                  const p = () => pageAccessor()
                  const photoSlots = () => getEditablePhotoSlots(p())

                  return (
                    <div class="space-y-3 border-t border-border pt-3">
                      <p class="editorial-kicker">
                        Inspect: {getLayoutDefinition(p().type).label}
                      </p>

                      {/* Visual Switch Layout Trigger */}
                      <div class="space-y-1 text-xs font-mono text-ink-muted">
                        <span>Switch Layout</span>
                        <button
                          type="button"
                          aria-label="Browse all 29 layouts to switch page layout"
                          class="studio-layout-trigger studio-layout-trigger--inspector"
                          onClick={() =>
                            openLayoutPicker({
                              mode: "switch",
                              pageIndex: selectedPageIndex(),
                            })
                          }
                        >
                          <span class="flex items-center gap-2 min-w-0">
                            <LayoutThumbnail
                              type={p().type}
                              class="studio-layout-trigger-thumb studio-layout-trigger-thumb--lg"
                            />
                            <span class="font-sans text-xs font-medium text-ink truncate">
                              {getLayoutDefinition(p().type).label}
                            </span>
                          </span>
                          <span class="font-mono text-[10px] uppercase tracking-wider text-accent shrink-0">
                            Browse All 29 Layouts…
                          </span>
                        </button>
                      </div>

                      {/* Editable Text Fields */}
                      {"title" in p() ? (
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Title</span>
                          <input
                            type="text"
                            class="studio-input !text-xs"
                            value={
                              (p() as { readonly title?: string }).title ?? ""
                            }
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateSelectedPage((curr) =>
                                updatePageTextField(curr, "title", val),
                              )
                            }}
                          />
                        </label>
                      ) : null}

                      {"kicker" in p() ? (
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Kicker</span>
                          <input
                            type="text"
                            class="studio-input !text-xs"
                            value={
                              (p() as { readonly kicker?: string }).kicker ?? ""
                            }
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateSelectedPage((curr) =>
                                updatePageTextField(curr, "kicker", val),
                              )
                            }}
                          />
                        </label>
                      ) : null}

                      {"tagline" in p() ? (
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Tagline</span>
                          <input
                            type="text"
                            class="studio-input !text-xs"
                            value={
                              (p() as { readonly tagline?: string }).tagline ?? ""
                            }
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateSelectedPage((curr) =>
                                updatePageTextField(curr, "tagline", val),
                              )
                            }}
                          />
                        </label>
                      ) : null}

                      {"caption" in p() ? (
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Page Caption</span>
                          <input
                            type="text"
                            class="studio-input !text-xs"
                            value={
                              (p() as { readonly caption?: string }).caption ?? ""
                            }
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateSelectedPage((curr) =>
                                updatePageTextField(curr, "caption", val),
                              )
                            }}
                          />
                        </label>
                      ) : null}

                      {"body" in p() ? (
                        <label class="block space-y-1 text-xs font-mono text-ink-muted">
                          <span>Body Text</span>
                          <textarea
                            rows={3}
                            class="studio-textarea !text-xs"
                            value={(p() as { readonly body?: string }).body ?? ""}
                            onInput={(e) => {
                              const val = e.currentTarget.value
                              updateSelectedPage((curr) =>
                                updatePageTextField(curr, "body", val),
                              )
                            }}
                          />
                        </label>
                      ) : null}

                      {/* Visual Photo Slot Picker */}
                      <Show when={photoSlots().length > 0}>
                        <div class="space-y-2">
                          <p class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                            Photo Slots
                          </p>
                          <For each={photoSlots()}>
                            {(slot) => {
                              const currentFilename = () =>
                                extractNormalizedPhotoFilename(slot.photo.src)
                              const matchedEntry = () => {
                                const name = currentFilename()
                                return name
                                  ? photos().find((ph) => ph.filename === name)
                                  : undefined
                              }
                              const thumbSrc = () =>
                                matchedEntry()?.thumbUrl ?? slot.photo.src
                              const isSlotPlaceholder = () =>
                                isPlaceholderPhoto(slot.photo) || !thumbSrc()
                              const shapeCode = () =>
                                SHAPE_SHORT_CODE[
                                  slot.photo.placeholderShape ?? "landscape"
                                ]

                              return (
                                <div class="studio-slot-row">
                                  <Show
                                    when={!isSlotPlaceholder()}
                                    fallback={
                                      <div
                                        class="studio-slot-thumb-placeholder"
                                        aria-hidden="true"
                                      >
                                        {shapeCode()}
                                      </div>
                                    }
                                  >
                                    <img
                                      src={thumbSrc()}
                                      alt={slot.photo.alt || slot.label}
                                      class="studio-slot-thumb"
                                      style={{
                                        "object-position": `${slot.photo.x ?? 50}% ${slot.photo.y ?? 50}%`,
                                      }}
                                      loading="lazy"
                                    />
                                  </Show>
                                  <div class="min-w-0 space-y-1">
                                    <div class="flex items-center justify-between gap-1 text-xs">
                                      <span class="font-mono text-ink-muted">
                                        {slot.label}
                                      </span>
                                      <span
                                        class="font-mono text-[11px] text-ink truncate"
                                        title={
                                          currentFilename() ??
                                          slot.photo.placeholderLabel ??
                                          slot.photo.src
                                        }
                                      >
                                        {currentFilename() ??
                                          slot.photo.placeholderLabel ??
                                          "Wireframe slot"}
                                      </span>
                                    </div>
                                    <div class="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px] flex-1"
                                        onClick={() =>
                                          openPhotoPicker(
                                            slot.key,
                                            slot.label,
                                            slot.photo.src,
                                          )
                                        }
                                      >
                                        Choose Photo…
                                      </button>
                                      <Show when={!isSlotPlaceholder() && currentFilename()}>
                                        {(name) => (
                                          <button
                                            type="button"
                                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                                            onClick={() =>
                                              void handleOpenExternal(
                                                name(),
                                                "affinity",
                                              )
                                            }
                                          >
                                            Affinity
                                          </button>
                                        )}
                                      </Show>
                                    </div>
                                  </div>
                                </div>
                              )
                            }}
                          </For>
                        </div>
                      </Show>
                    </div>
                  )
                }}
              </Show>
            </aside>

            {/* Right Main Stage: Live Reader */}
            <div class="min-w-0 space-y-3">
              <Show
                when={issue()}
                fallback={
                  <div class="studio-panel p-8 text-center space-y-3">
                    <p class="text-sm text-ink-muted">
                      No pages yet. Click <strong>Auto-Layout Issue</strong> to
                      compose an issue from your curated photos.
                    </p>
                  </div>
                }
              >
                {(resolvedIssue) => (
                  <>
                    <Show when={selectedPage()}>
                      {(activePageAccessor) => {
                        const activePage = () => activePageAccessor()
                        const isCoverLocked = () =>
                          activePage().type === "cover" ||
                          activePage().type === "back-cover"
                        return (
                          <div class="studio-stage-layout-bar">
                            <span class="editorial-kicker shrink-0">
                              Page Layout:
                            </span>
                            <div class="studio-layout-shifter">
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                                aria-label="Previous active page layout"
                                title={
                                  isCoverLocked()
                                    ? "Cover / Back Cover stay locked; use layout picker to override"
                                    : "Previous page layout"
                                }
                                disabled={isCoverLocked()}
                                onClick={() => handleCyclePageLayout("prev")}
                              >
                                ‹
                              </button>
                              <button
                                type="button"
                                class="studio-layout-trigger"
                                aria-label={`Change active page layout, currently ${getLayoutDefinition(activePage().type).label}`}
                                onClick={() =>
                                  openLayoutPicker({
                                    mode: "switch",
                                    pageIndex: selectedPageIndex(),
                                  })
                                }
                              >
                                <LayoutThumbnail
                                  type={activePage().type}
                                  class="studio-layout-trigger-thumb"
                                />
                                <span class="text-xs font-medium text-ink">
                                  {getLayoutDefinition(activePage().type).label}
                                </span>
                                <span class="font-mono text-[10px] uppercase tracking-wider text-accent">
                                  Change Layout
                                </span>
                              </button>
                              <button
                                type="button"
                                class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs"
                                aria-label="Next active page layout"
                                title={
                                  isCoverLocked()
                                    ? "Cover / Back Cover stay locked; use layout picker to override"
                                    : "Next page layout"
                                }
                                disabled={isCoverLocked()}
                                onClick={() => handleCyclePageLayout("next")}
                              >
                                ›
                              </button>
                            </div>
                            <span class="font-mono text-[11px] text-ink-muted ml-auto truncate">
                              {getLayoutDefinition(activePage().type).description}
                            </span>
                          </div>
                        )
                      }}
                    </Show>
                    <MagazineReader
                      issue={resolvedIssue()}
                      embedded={true}
                      activePageIndex={selectedPageIndex()}
                      onActivePageChange={setSelectedPageIndex}
                      onPlaceholderSlotClick={handleReaderPlaceholderSlotClick}
                    />
                  </>
                )}
              </Show>
            </div>
          </div>
        </div>
      </Show>

      {/* Native <dialog closedby="any"> Focal Point Picker */}
      <dialog
        ref={focalDialogRef}
        closedby="any"
        class="studio-focal-dialog"
        aria-labelledby={focalTitleId}
        onClose={() => {
          setDraggingFocal(false)
          setFocalFilename(null)
        }}
      >
        <Show when={currentFocalPhoto()}>
          {(photoAccessor) => {
            const p = () => photoAccessor()
            return (
              <div class="flex flex-col overflow-y-auto">
                <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-surface-elevated">
                  <div class="flex items-center gap-3">
                    <h2
                      id={focalTitleId}
                      class="font-mono text-sm font-semibold text-ink"
                    >
                      {p().filename}
                    </h2>
                    <span class="font-mono text-xs text-ink-muted">
                      {p().width}×{p().height} · {p().shape} · Focal (
                      {p().focalPoint.x}%, {p().focalPoint.y}%)
                    </span>
                  </div>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                      onClick={() => stepFocalPhoto(-1)}
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                      onClick={() => stepFocalPhoto(1)}
                    >
                      Next →
                    </button>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                      onClick={() => focalDialogRef?.close()}
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div class="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,1fr)] items-start">
                  {/* Click/Drag Focal Stage */}
                  <div class="flex flex-col items-center gap-2">
                    <p class="font-mono text-xs text-ink-muted">
                      Click or drag anywhere on the frame to set the crop focal
                      point.
                    </p>
                    <div
                      ref={focalStageRef}
                      class="studio-focal-stage"
                      onPointerDown={(e) => {
                        setDraggingFocal(true)
                        e.currentTarget.setPointerCapture(e.pointerId)
                        setFocalFromPointer(e.clientX, e.clientY)
                      }}
                      onPointerMove={(e) => {
                        if (draggingFocal()) {
                          setFocalFromPointer(e.clientX, e.clientY)
                        }
                      }}
                      onPointerUp={() => setDraggingFocal(false)}
                      onPointerCancel={() => setDraggingFocal(false)}
                    >
                      <img
                        src={p().previewUrl}
                        alt={p().caption ?? p().filename}
                        class="block max-h-[58dvh] w-auto select-none"
                        draggable={false}
                      />
                      <span
                        class="studio-focal-crosshair"
                        style={{
                          left: `${p().focalPoint.x}%`,
                          top: `${p().focalPoint.y}%`,
                        }}
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Live Crop Previews + Metadata */}
                  <div class="space-y-4">
                    <div class="space-y-1.5">
                      <p class="editorial-kicker">Crop Previews</p>
                      <div class="grid grid-cols-3 gap-2">
                        <div class="space-y-1">
                          <div class="aspect-[3/4] overflow-hidden rounded border border-border bg-surface">
                            <img
                              src={p().previewUrl}
                              alt="Portrait crop preview"
                              class="w-full h-full object-cover"
                              style={{
                                "object-position": `${p().focalPoint.x}% ${p().focalPoint.y}%`,
                              }}
                            />
                          </div>
                          <p class="font-mono text-[10px] text-center text-ink-muted">
                            Portrait 3:4
                          </p>
                        </div>
                        <div class="space-y-1">
                          <div class="aspect-[16/9] overflow-hidden rounded border border-border bg-surface">
                            <img
                              src={p().previewUrl}
                              alt="Landscape crop preview"
                              class="w-full h-full object-cover"
                              style={{
                                "object-position": `${p().focalPoint.x}% ${p().focalPoint.y}%`,
                              }}
                            />
                          </div>
                          <p class="font-mono text-[10px] text-center text-ink-muted">
                            Wide 16:9
                          </p>
                        </div>
                        <div class="space-y-1">
                          <div class="aspect-square overflow-hidden rounded border border-border bg-surface">
                            <img
                              src={p().previewUrl}
                              alt="Square crop preview"
                              class="w-full h-full object-cover"
                              style={{
                                "object-position": `${p().focalPoint.x}% ${p().focalPoint.y}%`,
                              }}
                            />
                          </div>
                          <p class="font-mono text-[10px] text-center text-ink-muted">
                            Square 1:1
                          </p>
                        </div>
                      </div>
                    </div>

                    <label class="block space-y-1 text-xs font-mono text-ink-muted">
                      <span>Caption</span>
                      <textarea
                        rows={2}
                        class="studio-textarea"
                        value={p().caption ?? ""}
                        onInput={(e) => {
                          const val = e.currentTarget.value
                          updatePhoto(p().filename, (item) => ({
                            ...item,
                            ...(val.trim() ? { caption: val } : { caption: undefined }),
                          }))
                        }}
                      />
                    </label>

                    <div class="grid grid-cols-2 gap-2">
                      <label class="block space-y-1 text-xs font-mono text-ink-muted">
                        <span>Place</span>
                        <input
                          type="text"
                          class="studio-input !text-xs"
                          value={p().place ?? ""}
                          onInput={(e) => {
                            const val = e.currentTarget.value
                            updatePhoto(p().filename, (item) => ({
                              ...item,
                              ...(val.trim() ? { place: val } : { place: undefined }),
                            }))
                          }}
                        />
                      </label>
                      <label class="block space-y-1 text-xs font-mono text-ink-muted">
                        <span>Day</span>
                        <input
                          type="text"
                          class="studio-input !text-xs"
                          value={p().day ?? ""}
                          onInput={(e) => {
                            const val = e.currentTarget.value
                            updatePhoto(p().filename, (item) => ({
                              ...item,
                              ...(val.trim() ? { day: val } : { day: undefined }),
                            }))
                          }}
                        />
                      </label>
                    </div>

                    <div class="space-y-1.5">
                      <span class="block text-xs font-mono text-ink-muted">
                        Tags
                      </span>
                      <div class="flex flex-wrap gap-1.5">
                        <For each={ALL_PHOTO_TAGS}>
                          {(tag) => (
                            <button
                              type="button"
                              aria-pressed={
                                p().tags.includes(tag) ? "true" : "false"
                              }
                              class={`studio-tag-pill ${
                                tag === "skip" ? "studio-tag-pill--skip" : ""
                              }`}
                              onClick={() => togglePhotoTag(p().filename, tag)}
                            >
                              #{tag}
                            </button>
                          )}
                        </For>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-border">
                      <button
                        type="button"
                        class="studio-btn !min-block-size-0 !py-1.5 !px-3 text-xs flex-1"
                        onClick={() =>
                          void handleOpenExternal(p().filename, "affinity")
                        }
                      >
                        Edit in Affinity
                      </button>
                      <button
                        type="button"
                        class="studio-btn !min-block-size-0 !py-1.5 !px-3 text-xs flex-1"
                        onClick={() =>
                          void handleOpenExternal(p().filename, "finder")
                        }
                      >
                        Reveal in Finder
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          }}
        </Show>
      </dialog>

      {/* Native <dialog closedby="any"> Visual Thumbnail Photo Picker */}
      <dialog
        ref={pickerDialogRef}
        closedby="any"
        class="studio-picker-dialog"
        aria-labelledby={pickerTitleId}
        onClose={() => setPickerTarget(null)}
      >
        <Show when={pickerTarget()}>
          {(targetAccessor) => {
            const target = () => targetAccessor()
            return (
              <div class="flex flex-col overflow-y-auto">
                <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-surface-elevated">
                  <div class="space-y-0.5">
                    <h2
                      id={pickerTitleId}
                      class="font-serif text-lg font-medium text-ink"
                    >
                      Choose Photo · {target().slotLabel}
                    </h2>
                    <p class="font-mono text-xs text-ink-muted">
                      Unused photos appear first. Badges show current print page
                      placements.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                    onClick={() => pickerDialogRef?.close()}
                  >
                    Close
                  </button>
                </div>

                <div class="p-5 space-y-4">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="filter-pill-row">
                      <For
                        each={[
                          { id: "all", label: "All" },
                          { id: "unused", label: "Unused" },
                          { id: "fav", label: "Favorites" },
                        ] as const}
                      >
                        {(pill) => (
                          <button
                            type="button"
                            class="studio-tag-pill"
                            aria-pressed={
                              pickerFilter() === pill.id ? "true" : "false"
                            }
                            onClick={() => setPickerFilter(pill.id)}
                          >
                            {pill.label}
                          </button>
                        )}
                      </For>
                    </div>

                    <input
                      type="search"
                      class="studio-input !w-auto min-w-[14rem] !py-1 !text-xs"
                      placeholder="Search filename, place, caption…"
                      aria-label="Filter photos in picker"
                      value={pickerQuery()}
                      onInput={(e) => setPickerQuery(e.currentTarget.value)}
                    />
                  </div>

                  <Show
                    when={pickerCandidates().length > 0}
                    fallback={
                      <p class="text-sm text-ink-muted py-6 text-center">
                        {photos().length === 0
                          ? "No photo folder connected yet. Paste a local photo folder path in the top bar and click Scan Folder to pick real photos."
                          : "No matching photos for the current filter."}
                      </p>
                    }
                  >
                    <div class="studio-picker-grid">
                      <For each={pickerCandidates()}>
                        {(candidate) => {
                          const usedPages = () =>
                            photoUsageMap().get(candidate.filename) ?? []
                          const isCurrent = () =>
                            target().currentFilename === candidate.filename
                          return (
                            <button
                              type="button"
                              class={`studio-picker-card ${
                                isCurrent() ? "studio-picker-card--current" : ""
                              }`}
                              onClick={() => applyPickerPhoto(candidate)}
                            >
                              <div class="aspect-[4/3] w-full overflow-hidden rounded bg-surface">
                                <img
                                  src={candidate.thumbUrl}
                                  alt={candidate.caption ?? candidate.filename}
                                  class="w-full h-full object-cover block"
                                  style={{
                                    "object-position": `${candidate.focalPoint.x}% ${candidate.focalPoint.y}%`,
                                  }}
                                  loading="lazy"
                                />
                              </div>
                              <div class="flex items-center justify-between gap-1 w-full">
                                <span
                                  class="font-mono text-[11px] text-ink truncate"
                                  title={candidate.filename}
                                >
                                  {candidate.filename}
                                </span>
                                <Show
                                  when={usedPages().length > 0}
                                  fallback={
                                    <span class="studio-usage-badge shrink-0">
                                      Unused
                                    </span>
                                  }
                                >
                                  <span class="studio-usage-badge studio-usage-badge--used shrink-0">
                                    {usedPages()
                                      .map((n) => `p.${n}`)
                                      .join(", ")}
                                  </span>
                                </Show>
                              </div>
                              <div class="flex items-center justify-between gap-1 text-[10px] font-mono text-ink-muted w-full">
                                <span class="uppercase">{candidate.shape}</span>
                                <span class="truncate">
                                  {candidate.place ?? candidate.caption ?? ""}
                                </span>
                              </div>
                            </button>
                          )
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              </div>
            )
          }}
        </Show>
      </dialog>

      {/* Native <dialog closedby="any"> Visual Layout Thumbnail Picker */}
      <dialog
        ref={layoutPickerDialogRef}
        closedby="any"
        class="studio-layout-picker-dialog"
        aria-labelledby={layoutPickerTitleId}
        onClose={() => setLayoutPickerTarget(null)}
      >
        <Show when={layoutPickerTarget()}>
          {(targetAccessor) => {
            const target = () => targetAccessor()
            const targetSlot = () => {
              const t = target()
              if (t.mode !== "switch") return undefined
              return pageSlots().find((s) => s.pageIndex === t.pageIndex)
            }
            const targetPageLabel = () => {
              const slot = targetSlot()
              if (slot) {
                return slot.startPage === slot.endPage
                  ? `p.${slot.startPage}`
                  : `p.${slot.startPage}–${slot.endPage}`
              }
              const t = target()
              return t.mode === "switch" ? `p.${t.pageIndex + 1}` : ""
            }
            const currentLayoutType = (): MagazinePageType | null => {
              const t = target()
              if (t.mode !== "switch") return null
              return issue()?.pages[t.pageIndex]?.type ?? null
            }

            return (
              <div class="flex flex-col min-h-0 overflow-y-auto">
                <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-surface-elevated">
                  <div class="space-y-0.5">
                    <h2
                      id={layoutPickerTitleId}
                      class="font-serif text-lg font-medium text-ink"
                    >
                      {target().mode === "switch"
                        ? `Choose Page Layout · ${targetPageLabel()}`
                        : "Add New Page"}
                    </h2>
                    <p class="font-mono text-xs text-ink-muted">
                      {target().mode === "switch"
                        ? "Pick any of the 29 layouts. Existing photos and copy stay preserved."
                        : "Pick a layout schematic to insert after the currently selected page."}
                    </p>
                  </div>
                  <button
                    type="button"
                    class="studio-btn !min-block-size-0 !py-1 !px-2.5 text-xs"
                    onClick={() => layoutPickerDialogRef?.close()}
                  >
                    Close
                  </button>
                </div>

                <div class="p-5 space-y-4">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="filter-pill-row">
                      <For each={LAYOUT_PICKER_CATEGORIES}>
                        {(pill) => (
                          <button
                            type="button"
                            class="studio-tag-pill"
                            aria-pressed={
                              layoutPickerCategory() === pill.id
                                ? "true"
                                : "false"
                            }
                            onClick={() => setLayoutPickerCategory(pill.id)}
                          >
                            {pill.label}
                          </button>
                        )}
                      </For>
                    </div>

                    <input
                      type="search"
                      class="studio-input !w-auto min-w-[14rem] !py-1 !text-xs"
                      placeholder="Search layout, weight, description…"
                      aria-label="Filter layouts in picker"
                      value={layoutPickerQuery()}
                      onInput={(e) => setLayoutPickerQuery(e.currentTarget.value)}
                    />
                  </div>

                  <Show
                    when={filteredLayoutPickerTypes().length > 0}
                    fallback={
                      <p class="text-sm text-ink-muted py-6 text-center">
                        No layouts match the current category or search query.
                      </p>
                    }
                  >
                    <div class="studio-layout-picker-grid">
                      <For each={filteredLayoutPickerTypes()}>
                        {(layoutType) => {
                          const def = () => getLayoutDefinition(layoutType)
                          const isCurrent = () =>
                            currentLayoutType() === layoutType
                          return (
                            <button
                              type="button"
                              aria-pressed={isCurrent() ? "true" : "false"}
                              class={`studio-layout-picker-card ${
                                isCurrent()
                                  ? "studio-layout-picker-card--current"
                                  : ""
                              }`}
                              onClick={() => applyLayoutPickerChoice(layoutType)}
                            >
                              <div class="studio-layout-picker-thumb">
                                <LayoutThumbnail
                                  type={layoutType}
                                  class="studio-layout-picker-svg"
                                />
                              </div>
                              <div class="flex items-baseline justify-between gap-1.5 w-full">
                                <span class="font-serif text-sm font-medium text-ink truncate">
                                  {def().label}
                                </span>
                                <span class="font-mono text-[10px] text-ink-muted shrink-0">
                                  {getLayoutPickerBadge(layoutType)}
                                </span>
                              </div>
                              <p class="text-[11px] leading-snug text-ink-muted line-clamp-2">
                                {def().description}
                              </p>
                            </button>
                          )
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              </div>
            )
          }}
        </Show>
      </dialog>

      {/* Native <dialog closedby="any"> Full-Screen Draft Reader Preview */}
      <dialog
        ref={previewDialogRef}
        closedby="any"
        class="studio-preview-dialog"
        aria-labelledby={previewTitleId}
        onClose={() => setFullScreenPreviewOpen(false)}
      >
        <div class="flex flex-col h-full min-h-0">
          <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-border bg-surface-elevated">
            <div class="flex flex-wrap items-center gap-3">
              <h1
                id={previewTitleId}
                class="font-serif text-lg font-medium text-ink"
              >
                {issue()?.tripTitle ?? "Draft"} — Draft Preview
              </h1>
              <Show when={placeholderCount() > 0}>
                <span class="studio-placeholder-badge">
                  {placeholderCount()} placeholder slot
                  {placeholderCount() === 1 ? "" : "s"} remaining
                </span>
              </Show>
            </div>
            <form method="dialog">
              <button type="submit" autofocus class="studio-btn">
                Close Preview
              </button>
            </form>
          </div>
          <div class="studio-preview-dialog-body">
            <Show when={fullScreenPreviewOpen() && issue()}>
              {(resolved) => (
                <MagazineReader
                  issue={resolved()}
                  initialMode="spread"
                  activePageIndex={selectedPageIndex()}
                  onActivePageChange={setSelectedPageIndex}
                />
              )}
            </Show>
          </div>
        </div>
      </dialog>

      {/* Native <dialog closedby="any"> Publish with Placeholders Confirmation */}
      <dialog
        ref={publishConfirmDialogRef}
        closedby="any"
        class="studio-confirm-dialog"
        aria-labelledby={publishConfirmTitleId}
      >
        <div class="p-6 space-y-4">
          <h1
            id={publishConfirmTitleId}
            class="font-serif text-xl font-medium text-ink"
          >
            Publish with wireframe placeholders?
          </h1>
          <p class="text-sm text-ink-muted">
            {placeholderCount()} placeholder photo slot
            {placeholderCount() === 1 ? "" : "s"} remain in this issue. Are you
            sure you want to publish a draft containing wireframe placeholders to
            the live site?
          </p>
          <div class="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              class="studio-btn"
              onClick={() => {
                publishConfirmDialogRef?.close()
                void handlePublish(true)
              }}
            >
              Publish with Placeholders
            </button>
            <form method="dialog">
              <button
                type="submit"
                autofocus
                class="studio-btn studio-btn--primary"
              >
                Keep Editing (Cancel)
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  )
}
