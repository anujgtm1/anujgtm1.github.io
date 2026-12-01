import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import type {
  PassportParkFilter,
  PassportSpread,
  ProjectedPark,
} from "@types"
import { US_STATES } from "@data/usStates"
import {
  computeParkSurveySummary,
  formatAcres,
  formatElevationFt,
  getProjectedParks,
  hashSeed,
} from "@lib/parks"
import {
  STAMPS_PER_PAGE,
  buildPassportBook,
  computeStackEdges,
  computeStampPlacement,
} from "@lib/passport"
import ParkEmblem from "./ParkEmblem"

const FLIP_SAFETY_TIMEOUT_MS = 860
const AUTO_FLIP_DELAY_MS = 240

type FlipAnimationState = {
  readonly direction: "forward" | "backward"
  readonly fromIndex: number
  readonly toIndex: number
}

let supportsDisplayTransition: boolean | undefined

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false
  }
  const probe = document.createElement("div")
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;"
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = "none"
  supportsDisplayTransition = getComputedStyle(probe).display === "block"
  probe.remove()
  return supportsDisplayTransition
}

function supportsTopLayerExit(): boolean {
  if (typeof window === "undefined") return false
  return Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDisplay()
}

async function closeTopLayer(element: HTMLDialogElement): Promise<void> {
  if (!element.open) return
  if (!supportsTopLayerExit()) {
    element.setAttribute("data-closing", "")
    const animations = element.getAnimations({ subtree: true })
    if (animations.length > 0) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise<void>((resolve) => {
            timeoutId = setTimeout(resolve, 600)
          }),
        ])
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId)
      }
    }
    if (!element.hasAttribute("data-closing")) return
    element.removeAttribute("data-closing")
  }
  element.close()
}

function WeatheredCancelInk(props: {
  readonly park: ProjectedPark
  readonly idPrefix: string
  readonly tiltDeg: number
  readonly inkOpacity: number
  readonly class?: string
}) {
  const seed = (salt: string) => hashSeed(`${props.park.code}-pp-cancel-${salt}`)
  const maskId = () => `${props.idPrefix}-c-mask-${props.park.code}`
  const wearId = () => `${props.idPrefix}-c-wear-${props.park.code}`
  const outerDashOffset = Math.round(seed("od") * 180)
  const innerDashOffset = Math.round(seed("id") * 140)
  const wearCx = `${Math.round(20 + seed("wx") * 60)}%`
  const wearCy = `${Math.round(20 + seed("wy") * 60)}%`
  const visitDate = () => props.park.journal?.visitedDate?.trim().toUpperCase() ?? ""

  const specks = [
    { cx: 14 + seed("s1x") * 56, cy: 14 + seed("s1y") * 56, r: 1.3 + seed("s1r") * 1.4 },
    { cx: 14 + seed("s2x") * 56, cy: 14 + seed("s2y") * 56, r: 1.1 + seed("s2r") * 1.3 },
    { cx: 14 + seed("s3x") * 56, cy: 14 + seed("s3y") * 56, r: 1.2 + seed("s3r") * 1.3 },
    { cx: 14 + seed("s4x") * 56, cy: 14 + seed("s4y") * 56, r: 1.0 + seed("s4r") * 1.2 },
  ]

  return (
    <svg
      viewBox="0 0 88 88"
      class={`passport-cancel-ink pointer-events-none absolute -top-2 -right-2 z-20 w-[48%] aspect-square ${props.class ?? ""}`}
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

        {/* Subtle crescent dots at top of ring (no park codes) */}
        <circle cx="37" cy="24" r="1.2" fill="currentColor" />
        <circle cx="44" cy="22" r="1.5" fill="currentColor" />
        <circle cx="51" cy="24" r="1.2" fill="currentColor" />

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

        <Show
          when={visitDate().length > 0}
          fallback={
            <line
              x1="28"
              y1="62"
              x2="60"
              y2="62"
              stroke="currentColor"
              stroke-width="1.1"
              stroke-dasharray="6 2 14 2 6"
              opacity="0.7"
            />
          }
        >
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
            {visitDate()}
          </text>
        </Show>
      </g>
    </svg>
  )
}

function StampGridSlot(props: {
  readonly park: ProjectedPark
  readonly idPrefix: string
  readonly onSelectPark: (park: ProjectedPark) => void
}) {
  const placement = createMemo(() => computeStampPlacement(props.park.code))

  return (
    <div class="passport-stamp-slot">
      <Show
        when={props.park.visited}
        fallback={
          <button
            type="button"
            onClick={() => props.onSelectPark(props.park)}
            aria-label={`${props.park.name} National Park (${props.park.states.join(", ")}) — Unvisited stamp slot`}
            class="passport-stamp-item passport-slot-reserved group relative flex flex-col items-center justify-center rounded-md p-3 text-center cursor-pointer transition-colors hover:border-accent"
            style={{
              "--stamp-tx": `${placement().offsetXPercent}%`,
              "--stamp-ty": `${placement().offsetYPercent}%`,
              "--stamp-rot": `${placement().tiltDeg}deg`,
            }}
          >
            <div class="flex flex-col items-center gap-1.5">
              <span class="font-serif text-sm font-medium leading-tight text-ink group-hover:text-accent transition-colors">
                {props.park.name}
              </span>
              <span class="font-mono text-[9.5px] uppercase tracking-[0.15em]">
                {props.park.states.join(" / ")}
              </span>
            </div>
          </button>
        }
      >
        <button
          type="button"
          onClick={() => props.onSelectPark(props.park)}
          aria-label={`${props.park.name} National Park (${props.park.states.join(", ")}) — Visited stamp`}
          class="passport-stamp-item park-stamp-card passport-stamp-card group relative flex flex-col items-center text-center px-2.5 pt-2 pb-2"
          style={{
            "--stamp-tx": `${placement().offsetXPercent}%`,
            "--stamp-ty": `${placement().offsetYPercent}%`,
            "--stamp-rot": `${placement().tiltDeg}deg`,
          }}
        >
          <span aria-hidden="true" class="park-stamp-paper" />
          <WeatheredCancelInk
            park={props.park}
            idPrefix={props.idPrefix}
            tiltDeg={placement().cancelTiltDeg}
            inkOpacity={placement().inkOpacity}
          />

          <div class="relative z-10 mb-1 flex w-full items-center justify-start font-mono text-[7.5px] uppercase tracking-[0.18em] opacity-75">
            <span>USA</span>
          </div>

          <div class="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center">
            <div class="h-full max-w-full aspect-[152/212]">
              <ParkEmblem
                park={props.park}
                idPrefix={props.idPrefix}
                variant="inset"
                decorative={true}
              />
            </div>
          </div>

          <div class="relative z-10 mt-1 flex w-full flex-col items-center gap-0.5 shrink-0">
            <p class="font-serif text-[12px] sm:text-[13px] font-medium leading-tight line-clamp-1 text-ink group-hover:text-accent transition-colors">
              {props.park.name}
            </p>
            <p class="font-mono text-[8px] uppercase tracking-[0.15em] text-ink-muted">
              {props.park.states.join(" / ")}
            </p>
          </div>
        </button>
      </Show>
    </div>
  )
}

function StampsPageContent(props: {
  readonly pageNumber: number
  readonly parks: readonly ProjectedPark[]
  readonly side: "left" | "right"
  readonly idPrefix: string
  readonly mobileHidden?: boolean
  readonly inert?: boolean
  readonly onSelectPark: (park: ProjectedPark) => void
  readonly onPageFlip: (side: "left" | "right", event: MouseEvent) => void
}) {
  const sideClass = () => (props.side === "left" ? "passport-page--left" : "passport-page--right")

  return (
    <div
      class={`passport-page ${sideClass()} ${props.mobileHidden ? "passport-page--mobile-hidden" : ""}`}
      inert={props.inert ? true : undefined}
      aria-hidden={props.inert ? "true" : undefined}
      onClick={(e) => props.onPageFlip(props.side, e)}
    >
      {/* Soft shadow cast onto Page 1 while the front cover is closed, lifting slowly as it opens */}
      <Show when={props.pageNumber === 1 && props.side === "right"}>
        <span class="passport-cover-shade" aria-hidden="true" />
      </Show>

      <div class="flex items-center justify-between gap-2 pb-2 border-b border-current/15 font-mono text-[9px] uppercase tracking-[0.16em] opacity-75 shrink-0">
        <span>U.S. NATIONAL PARKS</span>
        <span>{`PAGE ${String(props.pageNumber).padStart(2, "0")}`}</span>
      </div>

      <Show
        when={props.parks.length > 0}
        fallback={
          <div class="my-auto flex flex-col items-center justify-center text-center py-6 opacity-60">
            <p class="font-mono text-[9.5px] uppercase tracking-[0.18em]">
              PASSPORT END
            </p>
          </div>
        }
      >
        <div class="passport-stamps-grid">
          <For each={props.parks}>
            {(park) => (
              <StampGridSlot
                park={park}
                idPrefix={props.idPrefix}
                onSelectPark={props.onSelectPark}
              />
            )}
          </For>
        </div>
      </Show>

      <div class="passport-page-footer flex items-center justify-between gap-2 pt-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] opacity-65 shrink-0">
        <span class={props.side === "left" ? "passport-page-cue passport-page-cue--prev" : ""}>
          {props.side === "left" ? "← Previous" : "Stamps Sheet"}
        </span>
        <span class={props.side === "right" ? "passport-page-cue passport-page-cue--next" : ""}>
          {props.side === "right"
            ? "Next →"
            : `P.${String(props.pageNumber).padStart(2, "0")}`}
        </span>
      </div>
    </div>
  )
}

function SpreadSidePage(props: {
  readonly spread: PassportSpread
  readonly side: "left" | "right"
  readonly idPrefix: string
  readonly mobileHidden?: boolean
  readonly inert?: boolean
  readonly onSelectPark: (park: ProjectedPark) => void
  readonly onPageFlip: (side: "left" | "right", event: MouseEvent) => void
}) {
  return (
    <>
      <Show when={props.spread.kind === "inside-cover-first" && props.side === "right"}>
        {(() => {
          const sp = props.spread
          if (sp.kind !== "inside-cover-first") return null
          return (
            <StampsPageContent
              pageNumber={sp.pageRight}
              parks={sp.rightParks}
              side="right"
              idPrefix={props.idPrefix}
              mobileHidden={props.mobileHidden}
              inert={props.inert}
              onSelectPark={props.onSelectPark}
              onPageFlip={props.onPageFlip}
            />
          )
        })()}
      </Show>

      <Show when={props.spread.kind === "stamps"}>
        {(() => {
          const sp = props.spread
          if (sp.kind !== "stamps") return null
          const pageNum = props.side === "left" ? sp.pageLeft : sp.pageRight
          const parks = props.side === "left" ? sp.leftParks : sp.rightParks
          return (
            <StampsPageContent
              pageNumber={pageNum}
              parks={parks}
              side={props.side}
              idPrefix={props.idPrefix}
              mobileHidden={props.mobileHidden}
              inert={props.inert}
              onSelectPark={props.onSelectPark}
              onPageFlip={props.onPageFlip}
            />
          )
        })()}
      </Show>
    </>
  )
}

export default function ParkPassportBook() {
  const allParks = getProjectedParks()
  const summary = computeParkSurveySummary(allParks, US_STATES)

  const [filter, setFilter] = createSignal<PassportParkFilter>("all")
  const [spreadIndex, setSpreadIndex] = createSignal<number>(0)
  const [mobileSide, setMobileSide] = createSignal<"left" | "right">("right")
  const [isMobile, setIsMobile] = createSignal<boolean>(false)
  const [flipState, setFlipState] = createSignal<FlipAnimationState | null>(null)
  const [modalPark, setModalPark] = createSignal<ProjectedPark | null>(null)
  const [isFlipped, setIsFlipped] = createSignal<boolean>(false)

  let dialogRef: HTMLDialogElement | undefined
  let flipTimer: ReturnType<typeof setTimeout> | undefined
  let autoFlipTimer: ReturnType<typeof setTimeout> | undefined
  let autoFlipRaf: number | undefined

  const book = createMemo(() => buildPassportBook(allParks, filter()))

  const currentSpread = createMemo(
    () => book().spreads[spreadIndex()] ?? book().spreads[0],
  )

  const stackEdges = createMemo(() =>
    computeStackEdges(spreadIndex(), book().spreads.length),
  )

  const totalPages = createMemo(() =>
    Math.max(1, Math.ceil(book().totalParksInBook / STAMPS_PER_PAGE)),
  )

  const canGoPrev = createMemo(() => spreadIndex() > 0)

  const canGoNext = createMemo(() => {
    const spreads = book().spreads
    const idx = spreadIndex()
    if (idx < spreads.length - 1) return true
    if (isMobile()) {
      const sp = currentSpread()
      return sp?.kind === "stamps" && mobileSide() === "left" && sp.rightParks.length > 0
    }
    return false
  })

  const liveAnnouncement = createMemo(() => {
    const sp = currentSpread()
    const total = book().spreads.length
    if (!sp) return ""
    if (sp.kind === "cover") {
      return `Front Cover, ${summary.visitedParks} of ${summary.totalParks} parks visited.`
    }
    if (sp.kind === "inside-cover-first") {
      return `Spread 2 of ${total}, Inside Front Cover and Page 1.`
    }
    return `Spread ${sp.spreadIndex + 1} of ${total}, Pages ${sp.pageLeft} and ${sp.pageRight}.`
  })

  function clearPendingFlip() {
    if (flipTimer !== undefined) {
      clearTimeout(flipTimer)
      flipTimer = undefined
    }
  }

  function clearAutoFlip() {
    if (autoFlipRaf !== undefined) {
      cancelAnimationFrame(autoFlipRaf)
      autoFlipRaf = undefined
    }
    if (autoFlipTimer !== undefined) {
      clearTimeout(autoFlipTimer)
      autoFlipTimer = undefined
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

    const canAnimatePageLeaf =
      typeof window !== "undefined" &&
      baseIndex >= 1 &&
      clamped >= 1 &&
      Math.abs(clamped - baseIndex) === 1 &&
      window.matchMedia("(min-width: 768px)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches

    if (!canAnimatePageLeaf) {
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

  function goPrev() {
    const idx = spreadIndex()
    if (idx <= 0) return

    if (isMobile()) {
      const sp = currentSpread()
      if (sp?.kind === "stamps") {
        if (mobileSide() === "right") {
          setMobileSide("left")
          return
        }
        if (idx === 2) {
          setMobileSide("right")
          goToSpread(1)
          return
        }
        setMobileSide("right")
        goToSpread(idx - 1)
        return
      }
      setMobileSide("right")
      goToSpread(idx - 1)
      return
    }

    goToSpread(idx - 1)
  }

  function goNext() {
    const idx = spreadIndex()
    const spreads = book().spreads

    if (isMobile()) {
      if (idx === 0) {
        setMobileSide("right")
        goToSpread(1)
        return
      }
      if (idx === 1) {
        if (spreads.length > 2) {
          setMobileSide("left")
          goToSpread(2)
        }
        return
      }
      const sp = currentSpread()
      if (sp?.kind === "stamps") {
        if (mobileSide() === "left") {
          if (sp.rightParks.length > 0) {
            setMobileSide("right")
          }
          return
        }
        if (idx < spreads.length - 1) {
          setMobileSide("left")
          goToSpread(idx + 1)
        }
      }
      return
    }

    if (idx < spreads.length - 1) {
      goToSpread(idx + 1)
    }
  }

  function switchFilter(nextFilter: PassportParkFilter) {
    if (nextFilter === filter()) return
    clearPendingFlip()
    setFlipState(null)
    setFilter(nextFilter)
    const clamped = Math.min(spreadIndex(), book().spreads.length - 1)
    setSpreadIndex(clamped)
    setMobileSide(clamped <= 1 ? "right" : "left")
  }

  function handleSelectPark(park: ProjectedPark) {
    clearAutoFlip()
    setModalPark(park)

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches

    if (prefersReducedMotion) {
      setIsFlipped(true)
    } else {
      setIsFlipped(false)
      autoFlipRaf = requestAnimationFrame(() => {
        autoFlipRaf = undefined
        autoFlipTimer = setTimeout(() => {
          setIsFlipped(true)
          autoFlipTimer = undefined
        }, AUTO_FLIP_DELAY_MS)
      })
    }

    if (dialogRef) {
      dialogRef.removeAttribute("data-closing")
      if (!dialogRef.open) {
        dialogRef.showModal()
      }
    }
  }

  function handleDialogClose() {
    clearAutoFlip()
    if (dialogRef) {
      dialogRef.removeAttribute("data-closing")
      dialogRef.returnValue = ""
    }
    setModalPark(null)
    setIsFlipped(false)
  }

  function stepModalPark(delta: number) {
    const current = modalPark()
    if (!current) return
    const pool = book().orderedParks
    if (pool.length === 0) return
    const idx = pool.findIndex((p) => p.code === current.code)
    const nextIdx = idx === -1 ? 0 : (idx + delta + pool.length) % pool.length
    const next = pool[nextIdx]
    if (next) setModalPark(next)
  }

  function handlePageFlip(side: "left" | "right", event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest("button, a")) return
    if (side === "left") {
      goPrev()
    } else {
      goNext()
    }
  }

  createEffect(() => {
    const maxIndex = book().spreads.length - 1
    if (spreadIndex() > maxIndex) {
      setSpreadIndex(maxIndex)
    }
  })

  onMount(() => {
    const mobileQuery = window.matchMedia("(max-width: 767px)")
    setIsMobile(mobileQuery.matches)
    const onViewportChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches)
    }
    mobileQuery.addEventListener("change", onViewportChange)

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
          void closeTopLayer(dialog)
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
      const activeEl = document.activeElement
      if (activeEl) {
        const tag = activeEl.tagName
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      }

      if (dialogRef?.open && modalPark() !== null) {
        if (event.key === "ArrowRight") {
          event.preventDefault()
          stepModalPark(1)
        } else if (event.key === "ArrowLeft") {
          event.preventDefault()
          stepModalPark(-1)
        } else if (event.key === "f" || event.key === "F") {
          event.preventDefault()
          clearAutoFlip()
          setIsFlipped((v) => !v)
        }
        return
      }

      if (document.querySelector("dialog[open]") !== null) {
        return
      }

      if (event.key === "ArrowRight") {
        event.preventDefault()
        goNext()
      } else if (event.key === "ArrowLeft") {
        event.preventDefault()
        goPrev()
      } else if (event.key === "Home") {
        event.preventDefault()
        setMobileSide("right")
        goToSpread(0)
      } else if (event.key === "End") {
        event.preventDefault()
        const lastIdx = book().spreads.length - 1
        const lastSp = book().spreads[lastIdx]
        if (lastSp?.kind === "stamps") {
          setMobileSide(lastSp.rightParks.length > 0 ? "right" : "left")
        }
        goToSpread(lastIdx)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    onCleanup(() => {
      clearPendingFlip()
      clearAutoFlip()
      mobileQuery.removeEventListener("change", onViewportChange)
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
    // Keep Page 01 mounted underneath the closed cover so opening/closing is seamless
    if (spreadIndex() === 0 && !flip) {
      return spreads[1] ?? currentSpread()
    }
    if (!flip) return currentSpread()
    if (flip.direction === "forward") {
      return spreads[flip.toIndex] ?? currentSpread()
    }
    return spreads[flip.fromIndex] ?? currentSpread()
  })

  const spreadCounterLabel = createMemo(() => {
    const sp = currentSpread()
    const total = book().spreads.length
    if (!sp || sp.kind === "cover") return "Cover"
    if (sp.kind === "inside-cover-first") {
      return isMobile() ? `Page 1 / ${totalPages()}` : `Page 1 · Spread 2 / ${total}`
    }
    if (isMobile()) {
      const pageNum = mobileSide() === "left" ? sp.pageLeft : sp.pageRight
      return `Page ${pageNum} / ${totalPages()}`
    }
    if (sp.rightParks.length === 0) {
      return `Page ${sp.pageLeft} · Spread ${sp.spreadIndex + 1} / ${total}`
    }
    return `Pages ${sp.pageLeft}–${sp.pageRight} · Spread ${sp.spreadIndex + 1} / ${total}`
  })

  const isBookOpen = () => spreadIndex() >= 1
  const isCoverBehind = () => leftUnderlyingSpread()?.kind === "stamps"

  const hasWritings = (park: ProjectedPark) =>
    Boolean(
      park.journal?.quote ||
        park.journal?.notes ||
        (park.journal?.liked && park.journal.liked.length > 0),
    )

  return (
    <section aria-label="National Parks Stamps Passport" class="space-y-6">
      {/* Top Bar: Subtle Filter Toggle */}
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
      </div>

      {/* Physical Fixed-Size 3D Passport Book Stage */}
      <div class="passport-stage">
        <div
          class={`passport-book ${isBookOpen() ? "passport-book--open" : "passport-book--closed"}`}
        >
          {/* Back cloth cover behind right stack */}
          <div class="passport-back-cover" aria-hidden="true" />

          {/* Left & Right Paper Stack Edges (single-element CSS stack, zero DOM churn) */}
          <div
            class="passport-stack-left"
            aria-hidden="true"
            style={{ "--stack-layers": spreadIndex() >= 2 ? stackEdges().leftLayers : 0 }}
          />
          <div
            class="passport-stack-right"
            aria-hidden="true"
            style={{ "--stack-layers": stackEdges().rightLayers }}
          />

          {/* Real Hinged 3D Front Cover Leaf (Front Cover <-> Inside Front Cover Endpaper) */}
          <div
            class={`passport-cover-leaf ${isBookOpen() ? "passport-cover-leaf--open" : ""} ${
              isCoverBehind() ? "passport-cover-leaf--behind" : ""
            }`}
          >
            {/* Front Face: Archival Pine-Slate Bookcloth Cover */}
            <button
              type="button"
              onClick={() => {
                setMobileSide("right")
                goToSpread(1)
              }}
              tabIndex={isBookOpen() ? -1 : 0}
              aria-hidden={isBookOpen() ? "true" : undefined}
              aria-label="Open National Parks Passport Book"
              class={`passport-cover-face passport-cover-face--front cursor-pointer ${
                isBookOpen() ? "pointer-events-none" : ""
              }`}
            >
              <div class="space-y-1.5 pt-2">
                <p class="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.26em]">
                  UNITED STATES OF AMERICA
                </p>
                <p class="font-mono text-[8.5px] uppercase tracking-[0.2em] opacity-75">
                  DEPARTMENT OF THE FIELD ATLAS
                </p>
              </div>

              <div class="my-auto flex flex-col items-center gap-3.5 py-2">
                <svg viewBox="0 0 120 96" class="w-20 sm:w-24 h-auto" aria-hidden="true">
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
                  <h2 class="font-serif text-xl sm:text-2xl font-medium tracking-wide">
                    NATIONAL PARKS
                  </h2>
                  <p class="font-mono text-xs uppercase tracking-[0.32em]">
                    PASSPORT
                  </p>
                </div>
              </div>

              <div class="space-y-2.5 pb-1">
                <p class="font-mono text-[10.5px] uppercase tracking-[0.2em]">
                  {`${summary.visitedParks} / ${summary.totalParks} VISITED`}
                </p>
                <div class="flex items-center justify-center gap-2 opacity-80" aria-hidden="true">
                  <svg viewBox="0 0 36 22" class="w-6 h-auto" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="2" y="2" width="32" height="18" rx="2" />
                    <line x1="2" y1="11" x2="13" y2="11" />
                    <line x1="23" y1="11" x2="34" y2="11" />
                    <circle cx="18" cy="11" r="4.5" />
                  </svg>
                </div>
              </div>
            </button>

            {/* Back Face: Quiet Inside Front Cover Endpaper */}
            <div
              class={`passport-cover-face passport-cover-face--back passport-endpaper ${
                spreadIndex() === 1 ? "cursor-pointer" : "pointer-events-none"
              }`}
              aria-hidden={spreadIndex() !== 1 ? "true" : undefined}
              onClick={() => {
                if (spreadIndex() === 1) {
                  goToSpread(0)
                }
              }}
            >
              <div class="flex items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.16em] opacity-65">
                <span>INSIDE COVER</span>
                <span>U.S. NPS</span>
              </div>

              <div class="my-auto flex flex-col items-center text-center space-y-3 py-4">
                <svg viewBox="0 0 120 120" class="size-20 text-atlas opacity-60" aria-hidden="true">
                  <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3" />
                  <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="1" />
                  <path d="M26 78 L48 44 L62 63 L75 38 L94 78 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                  <circle cx="60" cy="24" r="2.2" fill="currentColor" />
                </svg>
                <p class="font-mono text-[9px] uppercase tracking-[0.22em] opacity-65">
                  FIELD ATLAS EDITION
                </p>
              </div>

              <div class="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.16em] opacity-65">
                <button
                  type="button"
                  tabIndex={spreadIndex() === 1 ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation()
                    goToSpread(0)
                  }}
                  class="hover:text-accent transition-colors"
                >
                  ← Close cover
                </button>
                <span>ANUJGTM.COM</span>
              </div>
            </div>
          </div>

          {/* Open Spread Pages */}
          <div class="passport-spread">
            <Show when={leftUnderlyingSpread()}>
              {(sp) => (
                <SpreadSidePage
                  spread={sp()}
                  side="left"
                  idPrefix="pp-left"
                  mobileHidden={!isBookOpen() || spreadIndex() === 1 || mobileSide() !== "left"}
                  inert={!isBookOpen() || spreadIndex() === 1}
                  onSelectPark={handleSelectPark}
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
                  mobileHidden={!isBookOpen() || (spreadIndex() >= 2 && mobileSide() !== "right")}
                  inert={!isBookOpen()}
                  onSelectPark={handleSelectPark}
                  onPageFlip={handlePageFlip}
                />
              )}
            </Show>

            {/* 3D Animated Turning Paper Leaf for spreadIndex >= 1 <-> >= 2 */}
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
                            onSelectPark={handleSelectPark}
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
                            onSelectPark={handleSelectPark}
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
      </div>

      {/* Polite Screen Reader Announcement */}
      <p class="sr-only" aria-live="polite">
        {liveAnnouncement()}
      </p>

      {/* Clean Navigation Bar Below Book */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={spreadIndex() === 0}
            onClick={() => {
              setMobileSide("right")
              goToSpread(0)
            }}
            class="inline-flex items-center rounded-md border border-border bg-surface-elevated px-3 py-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-ink hover:border-accent hover:text-accent disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            Cover
          </button>
          <button
            type="button"
            disabled={!canGoPrev()}
            onClick={goPrev}
            class="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-3.5 py-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-ink hover:border-accent hover:text-accent disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <span>← Prev</span>
          </button>
          <button
            type="button"
            disabled={!canGoNext()}
            onClick={goNext}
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

      {/* Transparent Top-Layer <dialog closedby="any"> 3D Stamp Flip-Around Viewer */}
      <dialog
        ref={dialogRef}
        closedby="any"
        class="passport-stamp-dialog"
        aria-labelledby="passport-stamp-dialog-title"
        onCancel={(e) => {
          e.preventDefault()
          if (dialogRef) void closeTopLayer(dialogRef)
        }}
        onClose={handleDialogClose}
      >
        <Show when={modalPark()}>
          {(park) => {
            const placement = () => computeStampPlacement(park().code)
            const statusText = () => {
              if (!park().visited) return "Not yet visited"
              const d = park().journal?.visitedDate?.trim()
              return d ? `Visited · ${d}` : "Visited"
            }

            return (
              <div class="flex flex-col items-center">
                <div class="stamp-inspect-stage">
                  <div class={`stamp-inspect-card ${isFlipped() ? "is-flipped" : ""}`}>
                    {/* Front Face: Enlarged Perforated WPA Stamp */}
                    <div
                      class="stamp-inspect-face stamp-inspect-face--front relative flex flex-col items-center text-center px-6 pt-5 pb-5 cursor-pointer"
                      onClick={() => {
                        clearAutoFlip()
                        setIsFlipped(true)
                      }}
                    >
                      <span aria-hidden="true" class="park-stamp-paper" />
                      <Show when={park().visited}>
                        <WeatheredCancelInk
                          park={park()}
                          idPrefix="pp-inspect"
                          tiltDeg={placement().cancelTiltDeg}
                          inkOpacity={Math.min(0.85, placement().inkOpacity + 0.08)}
                          class="!top-1 !right-1 !w-[44%]"
                        />
                      </Show>

                      <div class="relative z-10 mb-2 flex w-full items-center justify-start font-mono text-[10px] uppercase tracking-[0.22em] opacity-75">
                        <span>USA</span>
                      </div>

                      <div class="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center">
                        <div class="h-full max-w-full aspect-[152/212]">
                          <ParkEmblem
                            park={park()}
                            idPrefix="pp-inspect-emblem"
                            variant="inset"
                            decorative={true}
                          />
                        </div>
                      </div>

                      <div class="relative z-10 mt-2.5 flex w-full flex-col items-center gap-0.5 shrink-0">
                        <p class="font-serif text-lg sm:text-xl font-medium leading-tight text-ink">
                          {park().name}
                        </p>
                        <p class="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-muted">
                          {park().states.join(" / ")}
                        </p>
                      </div>
                    </div>

                    {/* Back Face: Archival Reverse Side with Writings */}
                    <div class="stamp-inspect-face stamp-inspect-face--back relative flex flex-col p-6 sm:p-7 text-ink">
                      <span aria-hidden="true" class="park-stamp-paper" />

                      <div class="relative z-10 flex flex-col h-full min-h-0">
                        <div class="pb-3 border-b border-ink/15 space-y-1 shrink-0">
                          <h3
                            id="passport-stamp-dialog-title"
                            class="font-serif text-lg sm:text-xl font-medium leading-snug text-ink"
                          >
                            {`${park().name} National Park`}
                          </h3>
                          <p class="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                            {`${park().states.join(", ")} · ${statusText()}`}
                          </p>
                        </div>

                        <div class="flex-1 min-h-0 overflow-y-auto py-3.5 pr-1 space-y-3">
                          <Show when={park().journal?.quote}>
                            {(quote) => (
                              <blockquote class="border-l-2 border-accent pl-3 py-0.5 font-serif text-base italic text-ink leading-relaxed">
                                “{quote()}”
                              </blockquote>
                            )}
                          </Show>

                          <Show when={park().journal?.notes}>
                            {(notes) => (
                              <p class="text-sm text-ink leading-relaxed">{notes()}</p>
                            )}
                          </Show>

                          <Show when={park().journal?.liked && (park().journal?.liked?.length ?? 0) > 0}>
                            <ul class="space-y-1.5 text-sm text-ink">
                              <For each={park().journal?.liked ?? []}>
                                {(item) => (
                                  <li class="flex items-start gap-2">
                                    <span class="text-accent font-bold" aria-hidden="true">·</span>
                                    <span>{item}</span>
                                  </li>
                                )}
                              </For>
                            </ul>
                          </Show>

                          <Show when={park().journal?.photos && (park().journal?.photos?.length ?? 0) > 0}>
                            <div class="grid grid-cols-2 gap-2 pt-1">
                              <For each={park().journal?.photos ?? []}>
                                {(photo) => (
                                  <figure class="overflow-hidden rounded border border-border bg-surface">
                                    <img
                                      src={photo.src}
                                      alt={photo.alt}
                                      loading="lazy"
                                      class="w-full aspect-[4/3] object-cover"
                                    />
                                  </figure>
                                )}
                              </For>
                            </div>
                          </Show>

                          <Show when={!hasWritings(park())}>
                            <p class="font-serif text-sm sm:text-[15px] leading-relaxed text-ink/90">
                              {park().landscapeNote}
                            </p>
                          </Show>
                        </div>

                        <p class="pt-2.5 border-t border-ink/10 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-muted shrink-0">
                          {`Est. ${park().established} · ${formatElevationFt(park().highPointFt)} · ${formatAcres(park().acres)}`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Controls Cleanly Beneath Floating 3D Stamp */}
                <div class="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-border bg-surface-elevated/95 px-2.5 py-1.5 shadow-lg backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={() => stepModalPark(-1)}
                    class="rounded-full px-3 py-1.5 text-xs font-mono text-ink hover:bg-surface hover:text-accent transition-colors"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearAutoFlip()
                      setIsFlipped((v) => !v)
                    }}
                    class="rounded-full bg-surface px-3.5 py-1.5 text-xs font-mono font-medium text-ink hover:text-accent transition-colors"
                  >
                    {isFlipped() ? "Flip to front" : "Flip to back"}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepModalPark(1)}
                    class="rounded-full px-3 py-1.5 text-xs font-mono text-ink hover:bg-surface hover:text-accent transition-colors"
                  >
                    Next →
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (dialogRef) void closeTopLayer(dialogRef)
                    }}
                    aria-label="Close stamp viewer"
                    class="rounded-full px-3 py-1.5 text-xs font-mono text-ink-muted hover:bg-surface hover:text-ink transition-colors"
                  >
                    Close ×
                  </button>
                </div>
              </div>
            )
          }}
        </Show>
      </dialog>
    </section>
  )
}
