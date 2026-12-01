import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import type {
  PassportChapterId,
  PassportChapterJump,
  PassportParkFilter,
  PassportSpread,
  ProjectedPark,
} from "@types"
import { US_STATES } from "@data/usStates"
import { formatCoordinates } from "@lib/atlas"
import {
  computeParkSurveySummary,
  formatAcres,
  formatElevationFt,
  getProjectedParks,
  hashSeed,
} from "@lib/parks"
import {
  buildPassportBook,
  computeStackEdges,
  computeStampPlacement,
} from "@lib/passport"
import ParkEmblem from "./ParkEmblem"

type Props = {
  readonly onSelectPark?: (park: ProjectedPark) => void
}

type FlipAnimationState = {
  readonly direction: "forward" | "backward"
  readonly fromIndex: number
  readonly toIndex: number
}

const FLIP_SAFETY_TIMEOUT_MS = 640

function WeatheredCancelInk(props: {
  readonly park: ProjectedPark
  readonly idPrefix: string
  readonly tiltDeg: number
  readonly inkOpacity: number
}) {
  const seed = (salt: string) => hashSeed(`${props.park.code}-pp-cancel-${salt}`)
  const maskId = () => `${props.idPrefix}-c-mask-${props.park.code}`
  const wearId = () => `${props.idPrefix}-c-wear-${props.park.code}`
  const outerDashOffset = Math.round(seed("od") * 180)
  const innerDashOffset = Math.round(seed("id") * 140)
  const wearCx = `${Math.round(20 + seed("wx") * 60)}%`
  const wearCy = `${Math.round(20 + seed("wy") * 60)}%`
  const dateLabel = () => props.park.journal?.visitedDate?.toUpperCase() ?? "U.S. NPS"

  const specks = [
    { cx: 14 + seed("s1x") * 56, cy: 14 + seed("s1y") * 56, r: 1.3 + seed("s1r") * 1.4 },
    { cx: 14 + seed("s2x") * 56, cy: 14 + seed("s2y") * 56, r: 1.1 + seed("s2r") * 1.3 },
    { cx: 14 + seed("s3x") * 56, cy: 14 + seed("s3y") * 56, r: 1.2 + seed("s3r") * 1.3 },
    { cx: 14 + seed("s4x") * 56, cy: 14 + seed("s4y") * 56, r: 1.0 + seed("s4r") * 1.2 },
  ]

  return (
    <svg
      viewBox="0 0 88 88"
      class="passport-cancel-ink pointer-events-none absolute -top-2.5 -right-2.5 z-20 w-[48%] aspect-square"
      style={{
        transform: `rotate(${props.tiltDeg}deg)`,
        opacity: props.inkOpacity,
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={wearId()} cx={wearCx} cy={wearCy} r="60%">
          <stop offset="0%" stop-color="#6B6B6B" />
          <stop offset="62%" stop-color="#DCDCDC" />
          <stop offset="100%" stop-color="#FFFFFF" />
        </radialGradient>
        <mask id={maskId()}>
          <rect x="0" y="0" width="88" height="88" fill={`url(#${wearId()})`} />
          <For each={specks}>
            {(pt) => <circle cx={pt.cx} cy={pt.cy} r={pt.r} fill="black" opacity="0.72" />}
          </For>
        </mask>
      </defs>
      <g mask={`url(#${maskId()})`}>
        <circle
          cx="44"
          cy="44"
          r="38"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-dasharray="44 3 32 2 54 4 24 2"
          stroke-dashoffset={outerDashOffset}
        />
        <circle
          cx="44"
          cy="44"
          r="31"
          fill="none"
          stroke="currentColor"
          stroke-width="1.15"
          stroke-dasharray="36 3 40 3 28 2"
          stroke-dashoffset={innerDashOffset}
        />
        <line x1="14" y1="35" x2="74" y2="35" stroke="currentColor" stroke-width="1.15" stroke-dasharray="22 2 28" />
        <line x1="14" y1="53" x2="74" y2="53" stroke="currentColor" stroke-width="1.15" stroke-dasharray="26 2 22" />
        <text
          x="44"
          y="27"
          text-anchor="middle"
          fill="currentColor"
          font-size="7.2"
          font-weight="700"
          font-family="JetBrains Mono, monospace"
          letter-spacing="1.1"
        >
          {`${props.park.code} · ${props.park.states[0] ?? "US"}`}
        </text>
        <text
          x="44"
          y="47.5"
          text-anchor="middle"
          fill="currentColor"
          font-size="11.2"
          font-weight="800"
          font-family="JetBrains Mono, monospace"
          letter-spacing="1.3"
        >
          VISITED
        </text>
        <text
          x="44"
          y="64"
          text-anchor="middle"
          fill="currentColor"
          font-size="6.4"
          font-weight="600"
          font-family="JetBrains Mono, monospace"
          letter-spacing="0.8"
        >
          {dateLabel()}
        </text>
      </g>
    </svg>
  )
}

function StampGridSlot(props: {
  readonly park: ProjectedPark
  readonly idPrefix: string
  readonly onSelectPark: (park: ProjectedPark) => void
}) {
  const placement = () => computeStampPlacement(props.park.code)

  return (
    <Show
      when={props.park.visited}
      fallback={
        <button
          type="button"
          onClick={() => props.onSelectPark(props.park)}
          aria-label={`${props.park.name} National Park (${props.park.states.join(", ")}) — Reserved unvisited stamp slot`}
          class="passport-slot-reserved group relative flex flex-col items-center justify-between rounded-md p-2.5 text-center transition-colors hover:border-accent"
        >
          <span class="font-mono text-[8.5px] uppercase tracking-[0.16em] opacity-75">
            {`RESERVED SLOT · ${props.park.code}`}
          </span>
          <div class="my-2 flex flex-col items-center gap-1">
            <span class="font-serif text-sm font-medium leading-tight text-ink group-hover:text-accent transition-colors">
              {props.park.name}
            </span>
            <span class="font-mono text-[9px] uppercase tracking-[0.14em]">
              {props.park.states.join(" / ")}
            </span>
          </div>
          <span class="font-mono text-[8px] uppercase tracking-[0.16em] opacity-70">
            ENTRY PENDING
          </span>
        </button>
      }
    >
      <button
        type="button"
        onClick={() => props.onSelectPark(props.park)}
        aria-label={`${props.park.name} National Park (${props.park.states.join(", ")}) — Visited stamp`}
        class="park-stamp-card group relative flex flex-col items-center text-center px-3 pt-2.5 pb-2.5"
        style={{
          transform: `translate(${placement().offsetXPercent}%, ${placement().offsetYPercent}%) rotate(${placement().tiltDeg}deg)`,
        }}
      >
        <span aria-hidden="true" class="park-stamp-paper" />
        <WeatheredCancelInk
          park={props.park}
          idPrefix={props.idPrefix}
          tiltDeg={placement().cancelTiltDeg}
          inkOpacity={placement().inkOpacity}
        />

        <div class="relative z-10 mb-1 flex w-full items-center justify-between font-mono text-[7.5px] uppercase tracking-[0.18em] opacity-75">
          <span>USA</span>
          <span>{props.park.code}</span>
        </div>

        <div class="relative z-10 w-[78%] aspect-[152/212]">
          <ParkEmblem
            park={props.park}
            idPrefix={props.idPrefix}
            variant="inset"
            decorative={true}
          />
        </div>

        <div class="relative z-10 mt-1.5 flex w-full flex-col items-center gap-0.5">
          <p class="font-serif text-xs sm:text-[13px] font-medium leading-tight line-clamp-2 text-ink group-hover:text-accent transition-colors">
            {props.park.name}
          </p>
          <p class="font-mono text-[8.5px] uppercase tracking-[0.15em] text-ink-muted">
            {props.park.states.join(" / ")}
          </p>
        </div>
      </button>
    </Show>
  )
}

function SpreadSidePage(props: {
  readonly spread: PassportSpread
  readonly side: "left" | "right"
  readonly idPrefix: string
  readonly bookChapters: readonly PassportChapterJump[]
  readonly summary: ReturnType<typeof computeParkSurveySummary>
  readonly onSelectPark: (park: ProjectedPark) => void
  readonly onJumpChapter: (spreadIndex: number) => void
  readonly onPageFlip: (side: "left" | "right", event: MouseEvent) => void
}) {
  const sideClass = () => (props.side === "left" ? "passport-page--left" : "passport-page--right")
  const stampsSpread = () => (props.spread.kind === "stamps" ? props.spread : null)

  return (
    <Show
      when={props.spread.kind !== "cover"}
      fallback={<div class={`passport-page ${sideClass()} passport-endpaper`} />}
    >
      <Show
        when={props.spread.kind === "bio"}
        fallback={
          <Show when={stampsSpread()}>
            {(sp) => {
              const pageNum = () => (props.side === "left" ? sp().pageLeft : sp().pageRight)
              const parks = () => (props.side === "left" ? sp().leftParks : sp().rightParks)
              return (
                <div
                  class={`passport-page ${sideClass()}`}
                  onClick={(e) => props.onPageFlip(props.side, e)}
                >
                  <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-current/15 font-mono text-[9.5px] uppercase tracking-[0.16em] opacity-75">
                    <span>{`U.S. NATIONAL PARKS · ${sp().chapterLabel.toUpperCase()}`}</span>
                    <span>{`PAGE ${String(pageNum()).padStart(2, "0")}`}</span>
                  </div>

                  <div class="my-auto py-3 grid grid-cols-2 gap-3 sm:gap-3.5 items-stretch">
                    <Show
                      when={parks().length > 0}
                      fallback={
                        <div class="col-span-2 passport-slot-reserved rounded-md p-6 text-center">
                          <p class="font-mono text-[10px] uppercase tracking-[0.18em]">
                            END OF CHAPTER
                          </p>
                        </div>
                      }
                    >
                      <For each={parks()}>
                        {(park) => (
                          <StampGridSlot
                            park={park}
                            idPrefix={props.idPrefix}
                            onSelectPark={props.onSelectPark}
                          />
                        )}
                      </For>
                    </Show>
                  </div>

                  <div class="flex items-center justify-between gap-2 pt-2 font-mono text-[9px] uppercase tracking-[0.16em] opacity-65">
                    <span>{props.side === "left" ? "← Previous spread" : "Stamps Sheet"}</span>
                    <span>
                      {props.side === "right"
                        ? "Next spread →"
                        : `P.${String(pageNum()).padStart(2, "0")}`}
                    </span>
                  </div>
                </div>
              )
            }}
          </Show>
        }
      >
        {/* Inside Cover & Bearer Ledger Spread */}
        <Show
          when={props.side === "left"}
          fallback={
            <div
              class={`passport-page ${sideClass()}`}
              onClick={(e) => props.onPageFlip("right", e)}
            >
              <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-current/15 font-mono text-[9.5px] uppercase tracking-[0.16em] opacity-75">
                <span>PASSPORT · BEARER LEDGER</span>
                <span>PAGE 02</span>
              </div>

              <div class="my-auto py-3 space-y-4">
                <div class="grid grid-cols-2 gap-3 font-mono text-[10.5px]">
                  <div class="col-span-2">
                    <p class="text-[8.5px] uppercase tracking-[0.16em] opacity-65">BEARER</p>
                    <p class="font-serif text-xl font-medium text-ink">GAUTAM, ANUJ</p>
                  </div>
                  <div>
                    <p class="text-[8.5px] uppercase tracking-[0.16em] opacity-65">PARKS LOGGED</p>
                    <p class="font-semibold text-ink">
                      {`${props.summary.visitedParks} / ${props.summary.totalParks}`}
                    </p>
                  </div>
                  <div>
                    <p class="text-[8.5px] uppercase tracking-[0.16em] opacity-65">LOWER 48 STATES</p>
                    <p class="font-semibold text-ink">
                      {`${props.summary.lower48StatesVisited} / ${props.summary.lower48StatesTotal}`}
                    </p>
                  </div>
                  <div>
                    <p class="text-[8.5px] uppercase tracking-[0.16em] opacity-65">VISITED AREA</p>
                    <p class="font-semibold text-ink">
                      {formatAcres(props.summary.totalVisitedAcres)}
                    </p>
                  </div>
                  <div>
                    <p class="text-[8.5px] uppercase tracking-[0.16em] opacity-65">ELEVATION SPAN</p>
                    <p class="font-semibold text-ink">
                      {`${formatElevationFt(props.summary.elevationSpanFt.min)} – ${formatElevationFt(props.summary.elevationSpanFt.max)}`}
                    </p>
                  </div>
                </div>

                <div class="space-y-1.5 border-t border-current/15 pt-3">
                  <p class="font-mono text-[8.5px] uppercase tracking-[0.18em] opacity-70">
                    REGIONAL CHAPTERS
                  </p>
                  <div class="grid grid-cols-2 gap-1.5">
                    <For each={props.bookChapters.filter((c) => c.id !== "cover" && c.id !== "bio")}>
                      {(chapter) => (
                        <button
                          type="button"
                          onClick={() => props.onJumpChapter(chapter.spreadIndex)}
                          class="flex items-center justify-between gap-2 rounded border border-current/15 px-2 py-1.5 text-left font-mono text-[9.5px] hover:border-accent hover:text-accent transition-colors"
                        >
                          <span class="truncate">{chapter.label}</span>
                          <span class="opacity-70 shrink-0">
                            {`${chapter.visitedCount}/${chapter.parkCount}`}
                          </span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </div>

              <div class="space-y-2">
                <div class="passport-mrz" aria-label="Bearer machine readable zone">
                  <div>{"P<USAGAUTAM<<ANUJ<<<<<<<<<<<<<<<<<<<<<<<<<<<"}</div>
                  <div>{"NPS64PARKS<<50VISITED<<48STATES<<LOWER48<<<<"}</div>
                </div>
                <div class="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.16em] opacity-65">
                  <span>UNITED STATES SURVEY</span>
                  <span>Next spread →</span>
                </div>
              </div>
            </div>
          }
        >
          <div
            class={`passport-page ${sideClass()} passport-endpaper`}
            onClick={(e) => props.onPageFlip("left", e)}
          >
            <div class="flex items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.16em] opacity-75">
              <span>INSIDE COVER</span>
              <span>PAGE 01</span>
            </div>

            <div class="my-auto flex flex-col items-center text-center space-y-4 py-6">
              <svg viewBox="0 0 120 120" class="size-24 text-atlas opacity-70" aria-hidden="true">
                <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3" />
                <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="1" />
                <path d="M26 78 L48 44 L62 63 L75 38 L94 78 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                <circle cx="60" cy="24" r="2.2" fill="currentColor" />
              </svg>
              <div class="space-y-1.5">
                <p class="font-mono text-[9.5px] uppercase tracking-[0.22em] opacity-75">
                  FIELD ATLAS EDITION · NO. 64
                </p>
                <p class="font-serif text-xl font-medium">
                  U.S. National Parks Survey
                </p>
                <p class="max-w-[24ch] mx-auto text-xs opacity-75 leading-relaxed">
                  Archival field passport recording visited parks, perforated stamps, and cancellation marks.
                </p>
              </div>
            </div>

            <div class="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.16em] opacity-65">
              <span>← Close cover</span>
              <span>ANUJGTM.COM</span>
            </div>
          </div>
        </Show>
      </Show>
    </Show>
  )
}

export default function ParkPassportBook(props: Props) {
  const allParks = getProjectedParks()
  const summary = computeParkSurveySummary(allParks, US_STATES)

  const [filter, setFilter] = createSignal<PassportParkFilter>("all")
  const [spreadIndex, setSpreadIndex] = createSignal<number>(0)
  const [flipState, setFlipState] = createSignal<FlipAnimationState | null>(null)
  const [modalPark, setModalPark] = createSignal<ProjectedPark | null>(null)

  let dialogRef: HTMLDialogElement | undefined
  let flipTimer: ReturnType<typeof setTimeout> | undefined

  const book = createMemo(() => buildPassportBook(allParks, filter()))

  const currentSpread = createMemo(
    () => book().spreads[spreadIndex()] ?? book().spreads[0],
  )

  const activeChapterId = createMemo<PassportChapterId>(() => {
    const sp = currentSpread()
    if (!sp) return "cover"
    if (sp.kind === "cover") return "cover"
    if (sp.kind === "bio") return "bio"
    return sp.chapterId
  })

  const stackEdges = createMemo(() =>
    computeStackEdges(spreadIndex(), book().spreads.length),
  )

  const liveAnnouncement = createMemo(() => {
    const sp = currentSpread()
    const total = book().spreads.length
    if (!sp) return ""
    if (sp.kind === "cover") {
      return `Spread 1 of ${total}, Front Cover, ${summary.visitedParks} of ${summary.totalParks} parks visited.`
    }
    if (sp.kind === "bio") {
      return `Spread 2 of ${total}, Bearer Ledger, Pages 1 and 2.`
    }
    return `Spread ${sp.spreadIndex + 1} of ${total}, ${sp.chapterLabel} chapter, Pages ${sp.pageLeft} and ${sp.pageRight}.`
  })

  function clearPendingFlip() {
    if (flipTimer !== undefined) {
      clearTimeout(flipTimer)
      flipTimer = undefined
    }
  }

  function finishFlip() {
    const active = flipState()
    if (!active) return
    clearPendingFlip()
    setSpreadIndex(active.toIndex)
    setFlipState(null)
  }

  function goToSpread(targetIndex: number) {
    const total = book().spreads.length
    const clamped = Math.max(0, Math.min(total - 1, targetIndex))
    const active = flipState()
    const baseIndex = active ? active.toIndex : spreadIndex()
    if (active) {
      clearPendingFlip()
      setSpreadIndex(active.toIndex)
      setFlipState(null)
    }
    if (clamped === baseIndex) return

    const canAnimate3D =
      typeof window !== "undefined" &&
      baseIndex >= 1 &&
      clamped >= 1 &&
      Math.abs(clamped - baseIndex) === 1 &&
      window.matchMedia("(min-width: 768px)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches

    if (!canAnimate3D) {
      setSpreadIndex(clamped)
      return
    }

    const direction = clamped > baseIndex ? "forward" : "backward"
    setSpreadIndex(clamped)
    setFlipState({
      direction,
      fromIndex: baseIndex,
      toIndex: clamped,
    })
    flipTimer = setTimeout(() => {
      finishFlip()
    }, FLIP_SAFETY_TIMEOUT_MS)
  }

  function switchFilter(nextFilter: PassportParkFilter) {
    if (nextFilter === filter()) return
    const prevChapter = activeChapterId()
    clearPendingFlip()
    setFlipState(null)
    setFilter(nextFilter)
    const nextBook = buildPassportBook(allParks, nextFilter)
    const matchedChapter = nextBook.chapters.find((c) => c.id === prevChapter)
    setSpreadIndex(matchedChapter ? matchedChapter.spreadIndex : Math.min(spreadIndex(), nextBook.spreads.length - 1))
  }

  function handleSelectPark(park: ProjectedPark) {
    if (props.onSelectPark) {
      props.onSelectPark(park)
      return
    }
    setModalPark(park)
    if (dialogRef && !dialogRef.open) {
      dialogRef.showModal()
    }
  }

  function handleDialogClose() {
    if (dialogRef) {
      dialogRef.returnValue = ""
    }
    setModalPark(null)
  }

  function stepModalPark(delta: number) {
    const current = modalPark()
    if (!current) return
    const sorted = [...allParks].sort((a, b) => a.name.localeCompare(b.name))
    const idx = sorted.findIndex((p) => p.code === current.code)
    const nextIdx = idx === -1 ? 0 : (idx + delta + sorted.length) % sorted.length
    const next = sorted[nextIdx]
    if (next) setModalPark(next)
  }

  function handlePageFlip(side: "left" | "right", event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest("button, a")) return
    if (side === "left") {
      goToSpread(spreadIndex() - 1)
    } else {
      goToSpread(spreadIndex() + 1)
    }
  }

  createEffect(() => {
    const maxIndex = book().spreads.length - 1
    if (spreadIndex() > maxIndex) {
      setSpreadIndex(maxIndex)
    }
  })

  onMount(() => {
    const dialog = dialogRef
    if (dialog && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false
      const isOutside = (event: PointerEvent) => {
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
      onCleanup(() => {
        dialog.removeEventListener("pointerdown", onPointerDown)
        dialog.removeEventListener("pointerup", onPointerUp)
      })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        dialogRef?.open ||
        modalPark() !== null ||
        document.querySelector("dialog[open]") !== null
      ) {
        return
      }
      const activeEl = document.activeElement
      if (activeEl) {
        const tag = activeEl.tagName
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      }
      if (event.key === "ArrowRight") {
        event.preventDefault()
        goToSpread(spreadIndex() + 1)
      } else if (event.key === "ArrowLeft") {
        event.preventDefault()
        goToSpread(spreadIndex() - 1)
      } else if (event.key === "Home") {
        event.preventDefault()
        goToSpread(0)
      } else if (event.key === "End") {
        event.preventDefault()
        goToSpread(book().spreads.length - 1)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    onCleanup(() => {
      clearPendingFlip()
      window.removeEventListener("keydown", onKeyDown)
    })
  })

  const leftUnderlyingSpread = createMemo(() => {
    const flip = flipState()
    const spreads = book().spreads
    if (!flip) return currentSpread()
    if (flip.direction === "forward") {
      return spreads[flip.fromIndex] ?? currentSpread()
    }
    return spreads[flip.toIndex] ?? currentSpread()
  })

  const rightUnderlyingSpread = createMemo(() => {
    const flip = flipState()
    const spreads = book().spreads
    if (!flip) return currentSpread()
    if (flip.direction === "forward") {
      return spreads[flip.toIndex] ?? currentSpread()
    }
    return spreads[flip.fromIndex] ?? currentSpread()
  })

  const spreadCounterLabel = createMemo(() => {
    const sp = currentSpread()
    const total = book().spreads.length
    if (!sp) return ""
    if (sp.kind === "cover") return `Spread 1 / ${total} · Cover`
    if (sp.kind === "bio") return `Spread 2 / ${total} · Pages 1–2`
    return `Spread ${sp.spreadIndex + 1} / ${total} · Pages ${sp.pageLeft}–${sp.pageRight}`
  })

  return (
    <section aria-label="National Parks Stamps Passport" class="space-y-6">
      {/* Filter Bar */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div
          class="inline-flex rounded-lg bg-surface p-1 gap-1"
          role="group"
          aria-label="Passport park filter"
        >
          <button
            type="button"
            aria-pressed={filter() === "all"}
            onClick={() => switchFilter("all")}
            class={`rounded-md px-3 py-1.5 text-xs font-mono uppercase tracking-wider transition-colors min-h-[38px] ${
              filter() === "all"
                ? "bg-accent text-bg font-semibold"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            {`All ${summary.totalParks}`}
          </button>
          <button
            type="button"
            aria-pressed={filter() === "visited"}
            onClick={() => switchFilter("visited")}
            class={`rounded-md px-3 py-1.5 text-xs font-mono uppercase tracking-wider transition-colors min-h-[38px] ${
              filter() === "visited"
                ? "bg-accent text-bg font-semibold"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            {`Visited (${summary.visitedParks})`}
          </button>
        </div>

        <p class="font-mono text-xs text-ink-muted">
          4 perforated WPA park stamps per page with weathered cancellation ink.
        </p>
      </div>

      {/* Physical Book Stage */}
      <div class="passport-stage">
        <Show
          when={spreadIndex() > 0 || flipState() !== null}
          fallback={
            <button
              type="button"
              onClick={() => goToSpread(1)}
              aria-label="Open National Parks Passport Book"
              class="passport-cover passport-cover-btn block w-full cursor-pointer"
            >
              <div class="space-y-1.5 pt-2">
                <p class="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.26em]">
                  UNITED STATES OF AMERICA
                </p>
                <p class="font-mono text-[9px] uppercase tracking-[0.2em] opacity-75">
                  DEPARTMENT OF THE FIELD ATLAS
                </p>
              </div>

              <div class="my-auto flex flex-col items-center gap-4 py-4">
                <svg viewBox="0 0 120 96" class="w-24 sm:w-28 h-auto" aria-hidden="true">
                  <circle cx="60" cy="48" r="40" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.6" />
                  <circle cx="60" cy="48" r="33" fill="none" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 3" opacity="0.7" />
                  <path
                    d="M27 62 L46 34 L59 50 L72 28 L93 62 Z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <path d="M59 12 L61.5 18 L59 24 L56.5 18 Z" fill="currentColor" />
                </svg>

                <div class="space-y-1">
                  <h2 class="font-serif text-2xl sm:text-3xl font-medium tracking-wide">
                    NATIONAL PARKS
                  </h2>
                  <p class="font-mono text-xs sm:text-sm uppercase tracking-[0.32em]">
                    PASSPORT
                  </p>
                </div>
              </div>

              <div class="space-y-3 pb-1">
                <p class="font-mono text-[11px] uppercase tracking-[0.2em]">
                  {`${summary.visitedParks} / ${summary.totalParks} VISITED`}
                </p>
                <div class="flex items-center justify-center gap-2 opacity-80" aria-hidden="true">
                  <svg viewBox="0 0 36 22" class="w-7 h-auto" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="2" y="2" width="32" height="18" rx="2" />
                    <line x1="2" y1="11" x2="13" y2="11" />
                    <line x1="23" y1="11" x2="34" y2="11" />
                    <circle cx="18" cy="11" r="4.5" />
                  </svg>
                </div>
              </div>
            </button>
          }
        >
          <div class="passport-spread-shell">
            {/* Left & Right Paper Stack Edges */}
            <div class="passport-stack-left" aria-hidden="true">
              <For each={Array.from({ length: stackEdges().leftLayers })}>
                {() => <span class="passport-stack-slice" />}
              </For>
            </div>
            <div class="passport-stack-right" aria-hidden="true">
              <For each={Array.from({ length: stackEdges().rightLayers })}>
                {() => <span class="passport-stack-slice" />}
              </For>
            </div>

            <div class="passport-spread">
              <Show when={leftUnderlyingSpread()}>
                {(sp) => (
                  <SpreadSidePage
                    spread={sp()}
                    side="left"
                    idPrefix="pp-left"
                    bookChapters={book().chapters}
                    summary={summary}
                    onSelectPark={handleSelectPark}
                    onJumpChapter={goToSpread}
                    onPageFlip={handlePageFlip}
                  />
                )}
              </Show>

              <Show when={rightUnderlyingSpread()}>
                {(sp) => (
                  <SpreadSidePage
                    spread={sp()}
                    side="right"
                    idPrefix="pp-right"
                    bookChapters={book().chapters}
                    summary={summary}
                    onSelectPark={handleSelectPark}
                    onJumpChapter={goToSpread}
                    onPageFlip={handlePageFlip}
                  />
                )}
              </Show>

              {/* 3D Animated Turning Leaf */}
              <Show when={flipState()}>
                {(flip) => {
                  const fromSp = () => book().spreads[flip().fromIndex]
                  const toSp = () => book().spreads[flip().toIndex]
                  const isForward = () => flip().direction === "forward"
                  return (
                    <div
                      class={isForward() ? "passport-leaf-turn-forward" : "passport-leaf-turn-backward"}
                      aria-hidden="true"
                      onAnimationEnd={(e) => {
                        if (e.target === e.currentTarget) {
                          finishFlip()
                        }
                      }}
                    >
                      <div class="passport-leaf-face">
                        <Show when={fromSp()}>
                          {(sp) => (
                            <SpreadSidePage
                              spread={sp()}
                              side={isForward() ? "right" : "left"}
                              idPrefix="pp-flip-front"
                              bookChapters={book().chapters}
                              summary={summary}
                              onSelectPark={handleSelectPark}
                              onJumpChapter={goToSpread}
                              onPageFlip={() => {}}
                            />
                          )}
                        </Show>
                      </div>
                      <div class="passport-leaf-face passport-leaf-face--back">
                        <Show when={toSp()}>
                          {(sp) => (
                            <SpreadSidePage
                              spread={sp()}
                              side={isForward() ? "left" : "right"}
                              idPrefix="pp-flip-back"
                              bookChapters={book().chapters}
                              summary={summary}
                              onSelectPark={handleSelectPark}
                              onJumpChapter={goToSpread}
                              onPageFlip={() => {}}
                            />
                          )}
                        </Show>
                      </div>
                    </div>
                  )
                }}
              </Show>
            </div>
          </div>
        </Show>
      </div>

      {/* Polite Screen Reader Announcement */}
      <p class="sr-only" aria-live="polite">
        {liveAnnouncement()}
      </p>

      {/* Navigation Controls Below Book */}
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <button
              type="button"
              disabled={spreadIndex() <= 0}
              onClick={() => goToSpread(spreadIndex() - 1)}
              class="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-3.5 py-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-ink hover:border-accent hover:text-accent disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <span>← Prev</span>
            </button>
            <button
              type="button"
              disabled={spreadIndex() >= book().spreads.length - 1}
              onClick={() => goToSpread(spreadIndex() + 1)}
              class="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-3.5 py-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-ink hover:border-accent hover:text-accent disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <span>Next →</span>
            </button>
          </div>

          <div class="flex items-center gap-3 font-mono text-xs text-ink-muted">
            <span>{spreadCounterLabel()}</span>
            <span class="hidden sm:inline opacity-70">← / → keys</span>
          </div>
        </div>

        <nav aria-label="Passport chapters" class="filter-pill-row">
          <For each={book().chapters}>
            {(chapter) => {
              const isCurrent = () => activeChapterId() === chapter.id
              return (
                <button
                  type="button"
                  aria-current={isCurrent() ? "true" : undefined}
                  onClick={() => goToSpread(chapter.spreadIndex)}
                  class={`rounded-full px-3 py-1.5 text-xs font-mono transition-colors ${
                    isCurrent()
                      ? "bg-ink text-bg font-semibold"
                      : "bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  {chapter.parkCount > 0 ? `${chapter.label} (${chapter.parkCount})` : chapter.label}
                </button>
              )
            }}
          </For>
        </nav>
      </div>

      {/* Standalone Native <dialog closedby="any"> Park Dossier Modal */}
      <Show when={!props.onSelectPark}>
        <dialog
          ref={dialogRef}
          closedby="any"
          aria-labelledby="passport-modal-title"
          onClose={handleDialogClose}
        >
          <Show when={modalPark()}>
            {(park) => (
              <div class="flex flex-col max-h-[86dvh]">
                <div class="flex items-start justify-between gap-4 border-b border-border p-5 sm:p-6">
                  <div class="flex items-start gap-4 min-w-0">
                    <div class="w-28 sm:w-36 aspect-[3/4] shrink-0">
                      <ParkEmblem park={park()} idPrefix="passport-modal" decorative={true} />
                    </div>
                    <div class="space-y-1.5 min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <span
                          class={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider font-semibold ${
                            park().visited
                              ? "bg-atlas-soft text-atlas"
                              : "border border-dashed border-border bg-surface text-ink-muted"
                          }`}
                        >
                          {park().visited ? "Visited" : "Not yet visited"}
                        </span>
                        <span class="font-mono text-xs text-ink-muted">
                          {`Est. ${park().established}`}
                        </span>
                        <Show when={park().journal?.visitedDate}>
                          {(date) => (
                            <span class="font-mono text-xs text-accent">{`· ${date()}`}</span>
                          )}
                        </Show>
                      </div>
                      <h3 id="passport-modal-title" class="font-serif text-2xl sm:text-3xl font-medium text-ink">
                        {`${park().name} National Park`}
                      </h3>
                      <p class="font-mono text-xs text-ink-muted">
                        {`${park().states.join(", ")} · ${park().region} · ${park().biome}`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => dialogRef?.close()}
                    aria-label="Close park field card"
                    class="shrink-0 inline-flex size-9 items-center justify-center rounded-md border border-border bg-surface text-ink-muted hover:border-accent hover:text-ink transition-colors"
                  >
                    <span aria-hidden="true" class="text-lg leading-none">×</span>
                  </button>
                </div>

                <div class="overflow-y-auto p-5 sm:p-6 space-y-5">
                  <Show when={park().journal?.quote}>
                    {(quote) => (
                      <blockquote class="border-l-2 border-accent pl-4 py-1 font-serif text-lg sm:text-xl italic text-ink leading-relaxed">
                        “{quote()}”
                      </blockquote>
                    )}
                  </Show>

                  <div class="space-y-2">
                    <h4 class="font-mono text-xs uppercase tracking-widest text-ink-muted">
                      {park().journal?.notes ? "Field Notes" : "Landscape Overview"}
                    </h4>
                    <p class="text-sm sm:text-base text-ink leading-relaxed">
                      {park().journal?.notes ?? park().landscapeNote}
                    </p>
                  </div>

                  <dl class="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-surface p-4 text-xs font-mono">
                    <div>
                      <dt class="text-[10px] uppercase tracking-wider text-ink-muted">High Point</dt>
                      <dd class="mt-0.5 text-ink font-medium">{formatElevationFt(park().highPointFt)}</dd>
                    </div>
                    <div>
                      <dt class="text-[10px] uppercase tracking-wider text-ink-muted">Low Point</dt>
                      <dd class="mt-0.5 text-ink font-medium">{formatElevationFt(park().lowPointFt)}</dd>
                    </div>
                    <div>
                      <dt class="text-[10px] uppercase tracking-wider text-ink-muted">Area</dt>
                      <dd class="mt-0.5 text-ink font-medium">{formatAcres(park().acres)}</dd>
                    </div>
                    <div>
                      <dt class="text-[10px] uppercase tracking-wider text-ink-muted">Coordinates</dt>
                      <dd class="mt-0.5 text-ink font-medium">{formatCoordinates(park().coordinates)}</dd>
                    </div>
                  </dl>
                </div>

                <div class="flex items-center justify-between gap-3 border-t border-border bg-surface/60 px-5 py-3.5 sm:px-6">
                  <button
                    type="button"
                    onClick={() => stepModalPark(-1)}
                    class="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-3 py-1.5 text-xs font-mono text-ink hover:border-accent hover:text-accent transition-colors"
                  >
                    <span>← Previous park</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepModalPark(1)}
                    class="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-3 py-1.5 text-xs font-mono text-ink hover:border-accent hover:text-accent transition-colors"
                  >
                    <span>Next park →</span>
                  </button>
                </div>
              </div>
            )}
          </Show>
        </dialog>
      </Show>
    </section>
  )
}
