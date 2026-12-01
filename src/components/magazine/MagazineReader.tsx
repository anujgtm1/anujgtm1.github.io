import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  on,
  onCleanup,
  onMount,
} from "solid-js"
import type { JSX } from "solid-js"
import type { MagazineIssue, MagazinePhoto } from "../../types/magazine"
import {
  assertNever,
  buildSpreadViews,
  buildTocEntries,
  computePageSlots,
  extractIssuePhotos,
  getLayoutDefinition,
  isPlaceholderPhoto,
  resolveMagazineTheme,
  type ExtractedIssuePhoto,
  type SpreadView,
} from "../../lib/magazine"
import MagazinePageView from "./MagazinePageView"

export type MagazineReaderMode = "single" | "spread"

export type MagazineReaderProps = {
  readonly issue: MagazineIssue
  readonly initialMode?: MagazineReaderMode
  readonly backHref?: string
  readonly backLabel?: string
  readonly embedded?: boolean
  readonly activePageIndex?: number
  readonly onActivePageChange?: (pageIndex: number) => void
  readonly onPageSelect?: (pageIndex: number) => void
  readonly onPlaceholderSlotClick?: (info: {
    readonly pageIndex: number
    readonly slotIndex: number
    readonly photo: MagazinePhoto
  }) => boolean | void
}

function clampPageIndex(index: number, totalPages: number): number {
  if (totalPages <= 0) return 0
  return Math.max(0, Math.min(totalPages - 1, Math.trunc(index)))
}

function getSpreadFirstPageIndex(spread: SpreadView): number {
  switch (spread.kind) {
    case "cover-solo":
      return spread.right.pageIndex
    case "facing":
      return spread.left.pageIndex
    case "double-spread":
      return spread.pageIndex
    case "back-solo":
      return spread.left.pageIndex
    default:
      return assertNever(spread, "Unhandled SpreadView kind")
  }
}

function spreadContainsPageIndex(spread: SpreadView, pageIndex: number): boolean {
  switch (spread.kind) {
    case "cover-solo":
      return spread.right.pageIndex === pageIndex
    case "facing":
      return (
        spread.left.pageIndex === pageIndex ||
        spread.right.pageIndex === pageIndex
      )
    case "double-spread":
      return spread.pageIndex === pageIndex
    case "back-solo":
      return spread.left.pageIndex === pageIndex
    default:
      return assertNever(spread, "Unhandled SpreadView kind")
  }
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true
  }
  return el instanceof HTMLElement && el.isContentEditable
}

export default function MagazineReader(props: MagazineReaderProps) {
  const jumpDrawerId = createUniqueId()
  const lightboxTitleId = createUniqueId()

  const [requestedMode, setRequestedMode] = createSignal<MagazineReaderMode>(
    props.initialMode ?? "single",
  )
  const [isWideViewport, setIsWideViewport] = createSignal(false)
  const [internalPageIndex, setInternalPageIndex] = createSignal(
    clampPageIndex(props.activePageIndex ?? 0, props.issue.pages.length),
  )
  const [jumpOpen, setJumpOpen] = createSignal(false)

  const [selectedPhotoIndex, setSelectedPhotoIndex] = createSignal<number | null>(
    null,
  )
  const [failedLightboxSrc, setFailedLightboxSrc] = createSignal<string | null>(
    null,
  )

  let readerRef: HTMLElement | undefined
  let dialogRef: HTMLDialogElement | undefined
  let swipeStart: {
    readonly id: number
    readonly x: number
    readonly y: number
  } | null = null

  // Sync controlled activePageIndex changes if provided
  createEffect(
    on(
      () => props.activePageIndex,
      (controlled) => {
        if (controlled !== undefined) {
          setInternalPageIndex(
            clampPageIndex(controlled, props.issue.pages.length),
          )
        }
      },
    ),
  )

  const resolvedTheme = createMemo(() => resolveMagazineTheme(props.issue.theme))

  const themeVars = createMemo<JSX.CSSProperties>(() => {
    const theme = resolvedTheme()
    return {
      "--mag-accent-light": theme.light.accent,
      "--mag-accent-dark": theme.dark.accent,
      "--mag-paper-light": theme.light.paper,
      "--mag-paper-dark": theme.dark.paper,
      "--mag-ink-light": theme.light.ink,
      "--mag-ink-dark": theme.dark.ink,
      "--mag-muted-light": theme.light.muted,
      "--mag-muted-dark": theme.dark.muted,
    }
  })

  const pageSlots = createMemo(() => computePageSlots(props.issue.pages))
  const spreadPlan = createMemo(() => buildSpreadViews(props.issue.pages))
  const tocEntries = createMemo(() => buildTocEntries(props.issue.pages))
  const issuePhotos = createMemo(() => extractIssuePhotos(props.issue.pages))

  const currentPageIndex = createMemo(() =>
    clampPageIndex(
      props.activePageIndex ?? internalPageIndex(),
      props.issue.pages.length,
    ),
  )

  const effectiveMode = createMemo<MagazineReaderMode>(() =>
    requestedMode() === "spread" && isWideViewport() ? "spread" : "single",
  )

  const currentSpreadIndex = createMemo(() => {
    const plan = spreadPlan()
    const idx = plan.pageToSpread[currentPageIndex()] ?? 0
    return Math.max(0, Math.min(plan.spreads.length - 1, idx))
  })

  const currentSpread = createMemo<SpreadView | null>(() => {
    const spreads = spreadPlan().spreads
    return spreads[currentSpreadIndex()] ?? null
  })

  const activeSlot = createMemo(() => pageSlots()[currentPageIndex()] ?? null)

  const selectedPhotoEntry = createMemo<ExtractedIssuePhoto | null>(() => {
    const idx = selectedPhotoIndex()
    if (idx === null) return null
    return issuePhotos()[idx] ?? null
  })

  const canGoPrev = createMemo(() =>
    effectiveMode() === "spread"
      ? currentSpreadIndex() > 0
      : currentPageIndex() > 0,
  )

  const canGoNext = createMemo(() =>
    effectiveMode() === "spread"
      ? currentSpreadIndex() < spreadPlan().spreads.length - 1
      : currentPageIndex() < props.issue.pages.length - 1,
  )

  function navigateToPage(targetIndex: number) {
    const next = clampPageIndex(targetIndex, props.issue.pages.length)
    setInternalPageIndex(next)
    setJumpOpen(false)
    props.onActivePageChange?.(next)
    props.onPageSelect?.(next)
  }

  function goPrev() {
    if (!canGoPrev()) return
    if (effectiveMode() === "spread") {
      const targetSpread = spreadPlan().spreads[currentSpreadIndex() - 1]
      if (targetSpread) {
        navigateToPage(getSpreadFirstPageIndex(targetSpread))
      }
      return
    }
    navigateToPage(currentPageIndex() - 1)
  }

  function goNext() {
    if (!canGoNext()) return
    if (effectiveMode() === "spread") {
      const targetSpread = spreadPlan().spreads[currentSpreadIndex() + 1]
      if (targetSpread) {
        navigateToPage(getSpreadFirstPageIndex(targetSpread))
      }
      return
    }
    navigateToPage(currentPageIndex() + 1)
  }

  function openLightbox(photo: MagazinePhoto, pageIndex: number) {
    const list = issuePhotos()
    let matchedIndex = list.findIndex(
      (entry) => entry.pageIndex === pageIndex && entry.photo === photo,
    )
    if (matchedIndex < 0) {
      matchedIndex = list.findIndex(
        (entry) =>
          entry.pageIndex === pageIndex && entry.photo.src === photo.src,
      )
    }
    if (matchedIndex < 0) {
      matchedIndex = list.findIndex((entry) => entry.photo.src === photo.src)
    }
    if (matchedIndex < 0) return

    const matched = list[matchedIndex]
    if (matched && isPlaceholderPhoto(photo) && props.onPlaceholderSlotClick) {
      const handled = props.onPlaceholderSlotClick({
        pageIndex,
        slotIndex: matched.slotIndex,
        photo,
      })
      if (handled === true) return
    }

    setFailedLightboxSrc(null)
    setSelectedPhotoIndex(matchedIndex)
    if (dialogRef && !dialogRef.open) {
      dialogRef.showModal()
    }
  }

  function stepLightbox(direction: "prev" | "next") {
    const list = issuePhotos()
    const current = selectedPhotoIndex()
    if (current === null || list.length <= 1) return
    const delta = direction === "next" ? 1 : -1
    const next = (current + delta + list.length) % list.length
    setFailedLightboxSrc(null)
    setSelectedPhotoIndex(next)
  }

  function handleDialogClose() {
    if (dialogRef) {
      dialogRef.returnValue = ""
    }
    setFailedLightboxSrc(null)
    setSelectedPhotoIndex(null)
  }

  function handleDialogKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      stepLightbox("prev")
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      stepLightbox("next")
    }
  }

  function handleStagePointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse") return
    swipeStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
  }

  function handleStagePointerUp(event: PointerEvent) {
    if (!swipeStart || swipeStart.id !== event.pointerId) return
    const dx = event.clientX - swipeStart.x
    const dy = event.clientY - swipeStart.y
    swipeStart = null

    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) {
      return
    }
    if (dx < 0) {
      goNext()
    } else {
      goPrev()
    }
  }

  function handleStagePointerCancel() {
    swipeStart = null
  }

  onMount(() => {
    const mediaQuery = window.matchMedia("(min-width: 960px)")
    setIsWideViewport(mediaQuery.matches)
    const onMediaChange = (event: MediaQueryListEvent) => {
      setIsWideViewport(event.matches)
    }
    mediaQuery.addEventListener("change", onMediaChange)

    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (dialogRef?.open) return
      const openModals = Array.from(document.querySelectorAll("dialog:modal"))
      const topModal = openModals[openModals.length - 1]
      if (topModal && (!readerRef || !topModal.contains(readerRef))) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableElement(document.activeElement)) return

      if (event.key === "Escape" && jumpOpen()) {
        setJumpOpen(false)
        return
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        goPrev()
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        goNext()
      }
    }
    window.addEventListener("keydown", onWindowKeyDown)

    const dialog = dialogRef
    let cleanupDialogFallback: (() => void) | undefined
    if (dialog && !("closedBy" in HTMLDialogElement.prototype)) {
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
      cleanupDialogFallback = () => {
        dialog.removeEventListener("pointerdown", onPointerDown)
        dialog.removeEventListener("pointerup", onPointerUp)
      }
    }

    onCleanup(() => {
      mediaQuery.removeEventListener("change", onMediaChange)
      window.removeEventListener("keydown", onWindowKeyDown)
      cleanupDialogFallback?.()
    })
  })

  const pageStatusLabel = createMemo(() => {
    const total = spreadPlan().totalPrintPages
    if (effectiveMode() === "spread") {
      const spread = currentSpread()
      if (!spread) return `0 / ${total}`
      switch (spread.kind) {
        case "cover-solo":
          return `Page ${spread.right.printPage} of ${total}`
        case "back-solo":
          return `Page ${spread.left.printPage} of ${total}`
        case "facing":
          return `Pages ${spread.left.printPage}–${spread.right.printPage} of ${total}`
        case "double-spread":
          return `Spread ${spread.startPage}–${spread.endPage} of ${total}`
        default:
          return assertNever(spread, "Unhandled SpreadView kind")
      }
    }
    const slot = activeSlot()
    if (!slot) return `0 / ${total}`
    if (slot.startPage !== slot.endPage) {
      return `Spread ${slot.startPage}–${slot.endPage} of ${total}`
    }
    return `Page ${slot.startPage} of ${total}`
  })

  return (
    <section
      ref={readerRef}
      class="mag-reader"
      style={themeVars()}
      aria-label={`${props.issue.magazineTitle} ${props.issue.issue} magazine reader`}
    >
      {/* Top reader toolbar */}
      <header class="mag-toolbar">
        <div class="mag-toolbar-left">
          <Show when={props.backHref}>
            {(href) => (
              <a href={href()} class="mag-back-link">
                <span aria-hidden="true">←</span>
                <span>{props.backLabel ?? "Back"}</span>
              </a>
            )}
          </Show>
          <div class="mag-issue-meta">
            <h1 class="mag-issue-title">{props.issue.tripTitle}</h1>
            <span class="mag-issue-badge">
              {props.issue.magazineTitle} · {props.issue.issue} ·{" "}
              {props.issue.date}
            </span>
          </div>
        </div>

        <div class="mag-toolbar-right">
          <div
            class="mag-segmented"
            role="group"
            aria-label="Reader page layout mode"
          >
            <button
              type="button"
              aria-pressed={effectiveMode() === "single"}
              onClick={() => setRequestedMode("single")}
              class="mag-segmented-btn"
            >
              Single
            </button>
            <button
              type="button"
              aria-pressed={effectiveMode() === "spread"}
              disabled={!isWideViewport()}
              title={
                isWideViewport()
                  ? "View two facing pages side by side"
                  : "Spread view is available on wider screens (≥ 960px)"
              }
              onClick={() => setRequestedMode("spread")}
              class="mag-segmented-btn"
            >
              Spread
            </button>
          </div>

          <button
            type="button"
            aria-expanded={jumpOpen()}
            aria-controls={jumpDrawerId}
            onClick={() => setJumpOpen((prev) => !prev)}
            class="mag-ctrl-btn"
          >
            <span>Contents &amp; Pages</span>
          </button>

          <Show when={!props.embedded}>
            <div style={{ display: "flex", "align-items": "center", gap: "0.4rem" }}>
              <button
                type="button"
                disabled={!canGoPrev()}
                onClick={goPrev}
                aria-label="Previous page"
                class="mag-ctrl-btn"
              >
                ← Prev
              </button>
              <button
                type="button"
                disabled={!canGoNext()}
                onClick={goNext}
                aria-label="Next page"
                class="mag-ctrl-btn"
              >
                Next →
              </button>
            </div>
          </Show>
        </div>
      </header>

      {/* Quick-jump Contents & Pages drawer */}
      <Show when={jumpOpen()}>
        <nav
          id={jumpDrawerId}
          class="mag-jump-drawer"
          aria-label="Issue contents and page jump"
        >
          <div>
            <p class="mag-jump-heading">Table of Contents</p>
            <Show
              when={tocEntries().length > 0}
              fallback={
                <p class="text-sm text-ink-muted">
                  Use the page index to jump directly to any plate.
                </p>
              }
            >
              <ul class="mag-jump-toc-list">
                <For each={tocEntries()}>
                  {(entry) => {
                    const isCurrent = () =>
                      currentPageIndex() === entry.pageIndex
                    return (
                      <li>
                        <button
                          type="button"
                          aria-current={isCurrent() ? "page" : undefined}
                          onClick={() => navigateToPage(entry.pageIndex)}
                          class="mag-jump-toc-btn"
                        >
                          <span class="font-serif text-base font-medium">
                            {entry.title}
                            <Show when={entry.note}>
                              <span class="ml-2 font-sans text-xs text-ink-muted">
                                {entry.note}
                              </span>
                            </Show>
                          </span>
                          <span class="font-mono text-xs text-ink-muted">
                            p. {entry.pageNumber}
                          </span>
                        </button>
                      </li>
                    )
                  }}
                </For>
              </ul>
            </Show>
          </div>

          <div>
            <p class="mag-jump-heading">
              All Pages ({spreadPlan().totalPrintPages})
            </p>
            <div class="mag-jump-page-pills">
              <For each={pageSlots()}>
                {(slot) => {
                  const isCurrent = () =>
                    effectiveMode() === "spread"
                      ? Boolean(
                          currentSpread() &&
                            spreadContainsPageIndex(
                              currentSpread() as SpreadView,
                              slot.pageIndex,
                            ),
                        )
                      : currentPageIndex() === slot.pageIndex
                  const label = () =>
                    slot.startPage === slot.endPage
                      ? String(slot.startPage)
                      : `${slot.startPage}–${slot.endPage}`
                  const def = getLayoutDefinition(slot.type)

                  return (
                    <button
                      type="button"
                      aria-current={isCurrent() ? "page" : undefined}
                      title={`Page ${label()} — ${def.label}`}
                      onClick={() => navigateToPage(slot.pageIndex)}
                      class="mag-jump-pill"
                    >
                      <span>{label()}</span>
                      <span class="opacity-70">{def.label}</span>
                    </button>
                  )
                }}
              </For>
            </div>
          </div>
        </nav>
      </Show>

      {/* Main Page / Spread Stage */}
      <div
        class="mag-stage"
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
      >
        <Show
          when={effectiveMode() === "spread"}
          fallback={
            <Show when={activeSlot()}>
              {(slot) => {
                const page = () => props.issue.pages[slot().pageIndex]
                return (
                  <Show when={page()}>
                    {(resolvedPage) => (
                      <div
                        class={`mag-single-stage ${
                          resolvedPage().type === "spread"
                            ? "mag-single-stage--double"
                            : ""
                        }`}
                      >
                        <MagazinePageView
                          page={resolvedPage()}
                          pageNumber={slot().startPage}
                          pageNumberEnd={
                            slot().endPage !== slot().startPage
                              ? slot().endPage
                              : undefined
                          }
                          issue={props.issue}
                          tocEntries={tocEntries()}
                          isPriority={slot().pageIndex === 0}
                          spreadHalf="full"
                          onPhotoClick={(photo) =>
                            openLightbox(photo, slot().pageIndex)
                          }
                          onNavigateToPage={navigateToPage}
                        />
                      </div>
                    )}
                  </Show>
                )
              }}
            </Show>
          }
        >
          <Show when={currentSpread()} keyed>
            {(s) => {
              if (s.kind === "cover-solo") {
                return (
                  <div class="mag-spread-stage--solo">
                    <MagazinePageView
                      page={s.right.page}
                      pageNumber={s.right.printPage}
                      issue={props.issue}
                      tocEntries={tocEntries()}
                      isPriority={s.right.pageIndex === 0}
                      onPhotoClick={(photo) =>
                        openLightbox(photo, s.right.pageIndex)
                      }
                      onNavigateToPage={navigateToPage}
                    />
                  </div>
                )
              }
              if (s.kind === "back-solo") {
                return (
                  <div class="mag-spread-stage--solo">
                    <MagazinePageView
                      page={s.left.page}
                      pageNumber={s.left.printPage}
                      issue={props.issue}
                      tocEntries={tocEntries()}
                      onPhotoClick={(photo) =>
                        openLightbox(photo, s.left.pageIndex)
                      }
                      onNavigateToPage={navigateToPage}
                    />
                  </div>
                )
              }
              if (s.kind === "double-spread") {
                return (
                  <div class="mag-spread-stage">
                    <MagazinePageView
                      page={s.page}
                      pageNumber={s.startPage}
                      pageNumberEnd={s.endPage}
                      issue={props.issue}
                      tocEntries={tocEntries()}
                      spreadHalf="left"
                      onPhotoClick={(photo) =>
                        openLightbox(photo, s.pageIndex)
                      }
                      onNavigateToPage={navigateToPage}
                    />
                    <MagazinePageView
                      page={s.page}
                      pageNumber={s.endPage}
                      issue={props.issue}
                      tocEntries={tocEntries()}
                      spreadHalf="right"
                      onPhotoClick={(photo) =>
                        openLightbox(photo, s.pageIndex)
                      }
                      onNavigateToPage={navigateToPage}
                    />
                  </div>
                )
              }
              return (
                <div class="mag-spread-stage">
                  <MagazinePageView
                    page={s.left.page}
                    pageNumber={s.left.printPage}
                    issue={props.issue}
                    tocEntries={tocEntries()}
                    spreadHalf="left"
                    isPriority={s.left.pageIndex === 0}
                    onPhotoClick={(photo) =>
                      openLightbox(photo, s.left.pageIndex)
                    }
                    onNavigateToPage={navigateToPage}
                  />
                  <MagazinePageView
                    page={s.right.page}
                    pageNumber={s.right.printPage}
                    issue={props.issue}
                    tocEntries={tocEntries()}
                    spreadHalf="right"
                    onPhotoClick={(photo) =>
                      openLightbox(photo, s.right.pageIndex)
                    }
                    onNavigateToPage={navigateToPage}
                  />
                </div>
              )
            }}
          </Show>
        </Show>
      </div>

      {/* Bottom Compact Pager & Scrubber */}
      <footer class="mag-pager" aria-label="Page navigation">
        <button
          type="button"
          disabled={!canGoPrev()}
          onClick={goPrev}
          aria-label="Previous page"
          class="mag-ctrl-btn"
        >
          ← Prev
        </button>

        <div class="mag-scrubber" role="group" aria-label="Jump to page">
          <For each={pageSlots()}>
            {(slot) => {
              const isCurrent = () => {
                if (effectiveMode() === "spread") {
                  const spread = currentSpread()
                  return spread
                    ? spreadContainsPageIndex(spread, slot.pageIndex)
                    : false
                }
                return currentPageIndex() === slot.pageIndex
              }
              const label = () =>
                slot.startPage === slot.endPage
                  ? String(slot.startPage)
                  : `${slot.startPage}–${slot.endPage}`

              return (
                <button
                  type="button"
                  aria-current={isCurrent() ? "page" : undefined}
                  aria-label={`Go to page ${label()}`}
                  onClick={() => navigateToPage(slot.pageIndex)}
                  class="mag-scrubber-dot"
                >
                  {label()}
                </button>
              )
            }}
          </For>
        </div>

        <div style={{ display: "flex", "align-items": "center", gap: "0.75rem" }}>
          <span class="mag-page-status">{pageStatusLabel()}</span>
          <button
            type="button"
            disabled={!canGoNext()}
            onClick={goNext}
            aria-label="Next page"
            class="mag-ctrl-btn"
          >
            Next →
          </button>
        </div>
      </footer>

      {/* Issue-Wide Native <dialog closedby="any"> Photo Lightbox */}
      <dialog
        ref={dialogRef}
        closedby="any"
        class="lightbox-dialog mag-lightbox-dialog"
        aria-labelledby={lightboxTitleId}
        onClose={handleDialogClose}
        onKeyDown={handleDialogKeyDown}
      >
        <Show when={selectedPhotoEntry()}>
          {(entryAccessor) => {
            const entry = () => entryAccessor()
            const photo = () => entry().photo
            const total = () => issuePhotos().length
            const currentPos = () => (selectedPhotoIndex() ?? 0) + 1
            const isFailed = () => failedLightboxSrc() === photo().src
            const layoutLabel = () => getLayoutDefinition(entry().pageType).label

            return (
              <div class="flex flex-col overflow-y-auto">
                <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6 bg-surface-elevated">
                  <div class="flex flex-wrap items-center gap-2.5 text-xs font-mono uppercase tracking-wider text-ink-muted">
                    <span>
                      {currentPos()} / {total()}
                    </span>
                    <span class="rounded bg-surface px-2 py-0.5 text-ink">
                      p. {String(entry().printPage).padStart(2, "0")} ·{" "}
                      {layoutLabel()}
                    </span>
                  </div>

                  <div class="flex items-center gap-2">
                    <Show when={total() > 1}>
                      <button
                        type="button"
                        onClick={() => stepLightbox("prev")}
                        aria-label="Previous photograph"
                        class="inline-flex min-h-9 items-center justify-center rounded-md bg-surface px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-ink-muted hover:text-ink transition-colors"
                      >
                        ← Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => stepLightbox("next")}
                        aria-label="Next photograph"
                        class="inline-flex min-h-9 items-center justify-center rounded-md bg-surface px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-ink-muted hover:text-ink transition-colors"
                      >
                        Next →
                      </button>
                    </Show>

                    <form method="dialog">
                      <button
                        type="submit"
                        autofocus
                        aria-label="Close"
                        title="Close"
                        class="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md bg-surface px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-ink-muted hover:text-ink transition-colors"
                      >
                        Close
                      </button>
                    </form>
                  </div>
                </div>

                <div class="flex items-center justify-center bg-surface/80 p-4 sm:p-6">
                  <Show
                    when={!isPlaceholderPhoto(photo())}
                    fallback={
                      <div
                        class="mag-photo-placeholder mag-photo-placeholder--lightbox"
                        role="img"
                        aria-label={
                          photo().placeholderLabel ||
                          photo().alt ||
                          "Wireframe placeholder slot"
                        }
                      >
                        <span class="mag-placeholder-pill">
                          {(photo().placeholderShape ?? "landscape").toUpperCase()}
                        </span>
                        <span class="mag-placeholder-label">
                          {photo().placeholderLabel ||
                            photo().alt ||
                            "Photo slot"}
                        </span>
                        <span class="mag-placeholder-sub">
                          Wireframe placeholder slot — replace with a photo in
                          Studio.
                        </span>
                      </div>
                    }
                  >
                    <Show
                      when={!isFailed()}
                      fallback={
                        <div
                          class="flex min-h-60 w-full flex-col items-center justify-center gap-2 rounded-lg bg-surface-elevated px-6 py-12 text-center"
                          role="img"
                          aria-label={photo().alt}
                        >
                          <span class="font-mono text-xs uppercase tracking-widest text-ink-muted">
                            Image Unavailable
                          </span>
                          <span class="text-sm text-ink-muted">{photo().alt}</span>
                        </div>
                      }
                    >
                      <img
                        src={photo().src}
                        alt={photo().alt}
                        decoding="async"
                        onError={() => setFailedLightboxSrc(photo().src)}
                        class="block max-h-[64dvh] w-auto max-w-full rounded-md object-contain"
                      />
                    </Show>
                  </Show>
                </div>

                <div class="space-y-3 p-5 sm:p-6 bg-surface-elevated">
                  <h2
                    id={lightboxTitleId}
                    class="font-serif text-xl sm:text-2xl font-medium text-ink"
                  >
                    {isPlaceholderPhoto(photo())
                      ? photo().placeholderLabel || photo().alt || "Wireframe Slot"
                      : photo().caption || photo().alt || "Photograph"}
                  </h2>

                  <Show when={photo().caption && photo().alt && photo().caption !== photo().alt}>
                    <p class="text-sm text-ink-muted">{photo().alt}</p>
                  </Show>

                  <Show
                    when={Boolean(
                      photo().camera || photo().taken || photo().location,
                    )}
                  >
                    <div class="flex flex-wrap gap-2 pt-1">
                      <Show when={photo().location}>
                        <span class="rounded-full bg-surface px-3 py-1 text-xs font-mono text-ink-muted">
                          {photo().location}
                        </span>
                      </Show>
                      <Show when={photo().camera}>
                        <span class="rounded-full bg-surface px-3 py-1 text-xs font-mono text-ink-muted">
                          {photo().camera}
                        </span>
                      </Show>
                      <Show when={photo().taken}>
                        <span class="rounded-full bg-surface px-3 py-1 text-xs font-mono text-ink-muted">
                          {photo().taken}
                        </span>
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
            )
          }}
        </Show>
      </dialog>
    </section>
  )
}
