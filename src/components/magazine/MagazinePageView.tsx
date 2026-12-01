import { For, Show, createEffect, createMemo, createSignal, on } from "solid-js"
import type { JSX } from "solid-js"
import type {
  CornerPosition,
  MagazineIssue,
  MagazinePage,
  MagazinePageType,
  MagazinePhoto,
  PhotoShape,
} from "../../types/magazine"
import {
  assertNever,
  computePageSlots,
  isPlaceholderPhoto,
  type MagazineTocEntry,
} from "../../lib/magazine"

export type MagazinePageViewProps = {
  readonly page: MagazinePage
  readonly pageNumber: number
  readonly pageNumberEnd?: number
  readonly issue: MagazineIssue
  readonly tocEntries: readonly MagazineTocEntry[]
  readonly isPriority?: boolean
  readonly spreadHalf?: "full" | "left" | "right"
  readonly onPhotoClick: (photo: MagazinePhoto) => void
  readonly onNavigateToPage: (pageIndex: number) => void
}

type PhotoButtonProps = {
  readonly photo: MagazinePhoto
  readonly onClick: (photo: MagazinePhoto) => void
  readonly priority?: boolean
  readonly fit?: "cover" | "contain" | "natural"
  readonly badge?: number
  readonly spreadSlice?: "left" | "right"
  readonly class?: string
}

function shapeDefaultRatio(shape?: PhotoShape): number {
  switch (shape) {
    case "portrait":
      return 3 / 4
    case "tall":
      return 1 / 2
    case "panorama":
      return 12 / 5
    case "square":
      return 1
    case "landscape":
    default:
      return 4 / 3
  }
}

export function isDraftText(text: string | undefined): boolean {
  return typeof text === "string" && text.trim().startsWith("[Draft:")
}

function DraftAwareText(props: { readonly text: string }) {
  return (
    <Show when={isDraftText(props.text)} fallback={props.text}>
      <span class="mag-draft-copy">{props.text}</span>
    </Show>
  )
}

function PhotoButton(props: PhotoButtonProps) {
  const [failed, setFailed] = createSignal(false)

  createEffect(
    on(
      () => props.photo.src,
      () => {
        setFailed(false)
      },
    ),
  )

  const isPlaceholder = createMemo(() => isPlaceholderPhoto(props.photo))
  const placeholderShape = createMemo<PhotoShape>(
    () => props.photo.placeholderShape ?? "landscape",
  )
  const shapePill = createMemo(() => placeholderShape().toUpperCase())
  const placeholderLabelText = createMemo(() => {
    const base =
      props.photo.placeholderLabel?.trim() ||
      props.photo.alt.trim() ||
      "Photo slot"
    if (props.spreadSlice === "left") return `${base} (Left)`
    if (props.spreadSlice === "right") return `${base} (Right)`
    return base
  })

  const objectPosition = createMemo(
    () => `${props.photo.x ?? 50}% ${props.photo.y ?? 50}%`,
  )

  const label = createMemo(() => {
    if (isPlaceholder()) {
      return `Wireframe placeholder (${shapePill()}): ${placeholderLabelText()}`
    }
    const base = props.photo.caption || props.photo.alt || "Photograph"
    return `Inspect photograph: ${base}`
  })

  const imgClass = createMemo(() => {
    if (props.spreadSlice === "left") {
      return "mag-photo-img mag-spread-half-img"
    }
    if (props.spreadSlice === "right") {
      return "mag-photo-img mag-spread-half-img mag-spread-half-img--right"
    }
    if (props.fit === "contain") {
      return "mag-photo-img mag-photo-img--contain"
    }
    if (props.fit === "natural") {
      return "mag-photo-img mag-photo-img--natural"
    }
    return "mag-photo-img"
  })

  const imgStyle = createMemo<JSX.CSSProperties | undefined>(() => {
    if (props.fit === "contain" || props.fit === "natural") {
      return undefined
    }
    return {
      "object-position": objectPosition(),
    }
  })

  const placeholderAspect = createMemo(() =>
    props.photo.width && props.photo.height && props.photo.height > 0
      ? props.photo.width / props.photo.height
      : shapeDefaultRatio(props.photo.placeholderShape),
  )

  const placeholderClass = createMemo(() => {
    const classes = ["mag-photo-placeholder"]
    if (props.spreadSlice === "left") {
      classes.push("mag-photo-placeholder--spread-left")
    } else if (props.spreadSlice === "right") {
      classes.push("mag-photo-placeholder--spread-right")
    }
    if (props.fit === "natural") {
      classes.push("mag-photo-placeholder--sized")
    } else if (props.fit === "contain") {
      classes.push(
        placeholderAspect() < 1
          ? "mag-photo-placeholder--sized-tall"
          : "mag-photo-placeholder--sized",
      )
    }
    return classes.join(" ")
  })

  const placeholderStyle = createMemo<JSX.CSSProperties | undefined>(() => {
    if (props.fit !== "contain" && props.fit !== "natural") {
      return undefined
    }
    return {
      "aspect-ratio": String(Number(placeholderAspect().toFixed(4))),
    }
  })

  const buttonClass = createMemo(() => {
    const classes = ["mag-photo-btn"]
    if (isPlaceholder()) {
      if (props.fit === "natural") {
        classes.push("mag-photo-btn--placeholder-natural")
      } else if (props.fit === "contain") {
        classes.push("mag-photo-btn--placeholder-contain")
      }
    } else if (props.fit === "natural") {
      classes.push("mag-photo-btn--natural")
    }
    if (props.class) {
      classes.push(props.class)
    }
    return classes.join(" ")
  })

  return (
    <button
      type="button"
      onClick={() => props.onClick(props.photo)}
      aria-label={label()}
      class={buttonClass()}
    >
      <Show
        when={!isPlaceholder()}
        fallback={
          <div
            class={placeholderClass()}
            style={placeholderStyle()}
            role="img"
            aria-label={label()}
          >
            <span class="mag-placeholder-pill">{shapePill()}</span>
            <span class="mag-placeholder-label">{placeholderLabelText()}</span>
          </div>
        }
      >
        <Show
          when={!failed()}
          fallback={
            <div
              class="mag-photo-fallback"
              role="img"
              aria-label={props.photo.alt || "Photo unavailable"}
            >
              <span>Photo Unavailable</span>
              <Show when={props.photo.alt}>
                <span>{props.photo.alt}</span>
              </Show>
            </div>
          }
        >
          <img
            src={props.photo.src}
            alt={props.photo.alt}
            decoding="async"
            fetchpriority={props.priority ? "high" : undefined}
            loading={props.priority ? undefined : "lazy"}
            onError={() => setFailed(true)}
            class={imgClass()}
            style={imgStyle()}
          />
        </Show>
      </Show>
      <Show when={props.badge !== undefined}>
        <span class="mag-photo-badge">{props.badge}</span>
      </Show>
    </button>
  )
}

function RunningFolio(props: {
  readonly pageNumber: number
  readonly issue: MagazineIssue
  readonly light?: boolean
}) {
  const isVerso = () => props.pageNumber % 2 === 0
  const label = () => `${props.issue.magazineTitle} · ${props.issue.issue}`

  return (
    <footer
      class={`mag-folio ${isVerso() ? "mag-folio--verso" : ""} ${props.light ? "mag-folio--light" : ""}`}
    >
      <Show
        when={isVerso()}
        fallback={
          <>
            <span>{label()}</span>
            <span class="mag-folio-num">{props.pageNumber}</span>
          </>
        }
      >
        <span class="mag-folio-num">{props.pageNumber}</span>
        <span>{label()}</span>
      </Show>
    </footer>
  )
}

function NumberedCaptions(props: { readonly photos: readonly MagazinePhoto[] }) {
  const captioned = createMemo(() =>
    props.photos
      .map((photo, idx) => ({ num: idx + 1, caption: photo.caption }))
      .filter(
        (item): item is { readonly num: number; readonly caption: string } =>
          typeof item.caption === "string" && item.caption.trim().length > 0,
      ),
  )

  return (
    <Show when={captioned().length > 0}>
      <div class="mag-numbered-captions">
        <For each={captioned()}>
          {(item) => (
            <p class="mag-caption">
              <span class="mag-numbered-caption-index">{item.num}</span>
              <DraftAwareText text={item.caption} />
            </p>
          )}
        </For>
      </div>
    </Show>
  )
}

function splitParagraphs(text: string): readonly string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
}

function computeJustifiedRows(
  photos: readonly MagazinePhoto[],
  explicitRows?: readonly number[],
): readonly (readonly MagazinePhoto[])[] {
  const n = photos.length
  if (n === 0) return []

  let rowCounts: readonly number[]
  if (explicitRows && explicitRows.length > 0) {
    rowCounts = explicitRows
  } else {
    const k = Math.ceil(n / 3)
    const base = Math.floor(n / k)
    const extra = n - base * k
    rowCounts = Array.from({ length: k }, (_, i) =>
      i >= k - extra ? base + 1 : base,
    )
  }

  const groups: MagazinePhoto[][] = []
  let idx = 0
  for (const count of rowCounts) {
    if (idx >= n) break
    const take = Math.max(1, count)
    groups.push(photos.slice(idx, Math.min(idx + take, n)))
    idx += take
  }
  if (idx < n) {
    groups.push(photos.slice(idx))
  }
  return groups
}

type ScrapbookPreset = readonly [number, number, number, number]

const SCRAPBOOK_PRESETS: Readonly<Record<number, readonly ScrapbookPreset[]>> = {
  1: [[18, 16, 64, 0]],
  2: [
    [2, 5, 58, -3],
    [39, 44, 58, 2.5],
  ],
  3: [
    [0, 2, 60, -3],
    [40, 32, 56, 2.5],
    [4, 62, 54, -1.5],
  ],
  4: [
    [0, 2, 52, -3],
    [47, 5, 49, 3],
    [3, 50, 49, 2],
    [49, 52, 49, -2.5],
  ],
  5: [
    [0, 0, 50, -2],
    [49, 3, 47, 3],
    [22, 33, 54, -1],
    [0, 65, 47, 2.5],
    [51, 63, 46, -3],
  ],
}

const FLUID_MOBILE_TYPES: ReadonlySet<MagazinePageType> = new Set([
  "contents",
  "story",
  "hero",
  "hero-side",
  "field-notes",
  "best-worst",
  "loved",
  "glance",
  "route",
  "colophon",
  "duo",
])

function cornerClass(pos: CornerPosition): string {
  switch (pos) {
    case "top-left":
      return "mag-corner-caption--top-left"
    case "top-right":
      return "mag-corner-caption--top-right"
    case "bottom-left":
      return "mag-corner-caption--bottom-left"
    case "bottom-right":
      return "mag-corner-caption--bottom-right"
    default:
      return assertNever(pos, "Unhandled CornerPosition")
  }
}

function insetCornerClass(pos: CornerPosition): string {
  switch (pos) {
    case "top-left":
      return "mag-inset-frame--top-left"
    case "top-right":
      return "mag-inset-frame--top-right"
    case "bottom-left":
      return "mag-inset-frame--bottom-left"
    case "bottom-right":
      return "mag-inset-frame--bottom-right"
    default:
      return assertNever(pos, "Unhandled CornerPosition")
  }
}

export default function MagazinePageView(props: MagazinePageViewProps) {
  const pageSlots = createMemo(() => computePageSlots(props.issue.pages))

  function findPageIndexForPrintNumber(printPage: number): number | null {
    const slot = pageSlots().find(
      (s) => printPage >= s.startPage && printPage <= s.endPage,
    )
    return slot ? slot.pageIndex : null
  }

  function findOpenerForStop(place: string): MagazineTocEntry | null {
    const target = place.trim().toLowerCase()
    if (!target) return null
    const exactOpener = props.tocEntries.find(
      (entry) =>
        entry.pageType === "opener" &&
        entry.title.trim().toLowerCase() === target,
    )
    if (exactOpener) return exactOpener

    const partialOpener = props.tocEntries.find(
      (entry) =>
        entry.pageType === "opener" &&
        (entry.title.trim().toLowerCase().includes(target) ||
          target.includes(entry.title.trim().toLowerCase())),
    )
    return partialOpener ?? null
  }

  const isDoubleSpreadFull = () =>
    props.page.type === "spread" &&
    (props.spreadHalf === undefined || props.spreadHalf === "full")

  const isFluidMobile = () => FLUID_MOBILE_TYPES.has(props.page.type)

  const spreadSideClass = () => {
    if (props.spreadHalf === "left") return "mag-page--verso"
    if (props.spreadHalf === "right") return "mag-page--recto"
    return ""
  }

  function renderPage(page: MagazinePage): JSX.Element {
    const priority = Boolean(props.isPriority)

    switch (page.type) {
      case "cover": {
        const meta = [props.issue.issue, props.issue.date]
          .filter((item) => item.trim().length > 0)
          .join("   ·   ")
        const title = page.title ?? props.issue.magazineTitle
        const scale = page.titleSize ? page.titleSize / 112 : 1
        const titleFontSize = `clamp(2.2rem, ${(15.5 * scale).toFixed(2)}cqi, ${(6.5 * scale).toFixed(2)}rem)`

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <PhotoButton
              photo={page.photo}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <Show when={!page.darkText}>
              <div class="mag-shade-top" />
              <Show when={Boolean(page.lines && page.lines.length > 0)}>
                <div class="mag-shade-bottom" />
              </Show>
            </Show>
            <div
              class={`mag-cover-overlay ${page.darkText ? "mag-cover-overlay--dark" : ""}`}
            >
              <div class="mag-cover-masthead">
                <Show when={meta.length > 0}>
                  <p class="mag-cover-meta">{meta}</p>
                </Show>
                <h1
                  class="mag-cover-title"
                  style={{ "font-size": titleFontSize }}
                >
                  <DraftAwareText text={title} />
                </h1>
                <Show when={page.tagline}>
                  {(tagline) => (
                    <p class="mag-cover-tagline">
                      <DraftAwareText text={tagline()} />
                    </p>
                  )}
                </Show>
              </div>
              <Show when={page.lines && page.lines.length > 0}>
                <div class="mag-cover-lines">
                  <For each={page.lines}>
                    {(line) => (
                      <div>
                        <p class="mag-cover-line-big">{line.big}</p>
                        <Show when={line.small}>
                          <p class="mag-cover-line-small">{line.small}</p>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </div>
        )
      }

      case "contents": {
        const resolvedEntries =
          !page.entries || page.entries === "auto"
            ? props.tocEntries.map((entry) => ({
                pageNumber: entry.pageNumber,
                pageIndex: entry.pageIndex,
                title: entry.title,
                note: entry.note,
              }))
            : page.entries.map((entry) => ({
                pageNumber: entry.page,
                pageIndex: findPageIndexForPrintNumber(entry.page),
                title: entry.title,
                note: entry.note,
              }))

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <Show when={page.photo}>
              {(photo) => (
                <div class="mag-contents-photo">
                  <PhotoButton
                    photo={photo()}
                    onClick={props.onPhotoClick}
                    priority={priority}
                  />
                </div>
              )}
            </Show>
            <Show when={page.photo?.caption}>
              {(cap) => (
                <p
                  class="mag-caption"
                  style={{
                    "text-align": "end",
                    padding: "0.8cqi 7.5% 0 8.5%",
                  }}
                >
                  <DraftAwareText text={cap()} />
                </p>
              )}
            </Show>
            <div class="mag-contents-body">
              <div style={{ display: "flex", "flex-direction": "column", gap: "1.2cqi" }}>
                <p class="mag-kicker">Contents</p>
                <h2
                  class="mag-display"
                  style={{ "font-size": "clamp(1.35rem, 5cqi, 2.45rem)" }}
                >
                  <DraftAwareText text={page.title ?? "In this issue"} />
                </h2>
                <Show when={page.intro}>
                  {(intro) => (
                    <p class="mag-body-text" style={{ "font-size": "clamp(0.72rem, 1.7cqi, 0.94rem)" }}>
                      <DraftAwareText text={intro()} />
                    </p>
                  )}
                </Show>
              </div>
              <ul class="mag-contents-list">
                <For each={resolvedEntries}>
                  {(entry) => (
                    <li class="mag-contents-item">
                      <button
                        type="button"
                        disabled={entry.pageIndex === null}
                        onClick={() => {
                          if (entry.pageIndex !== null) {
                            props.onNavigateToPage(entry.pageIndex)
                          }
                        }}
                        class="mag-contents-btn"
                      >
                        <span class="mag-contents-num">{entry.pageNumber}</span>
                        <span>
                          <span class="mag-contents-entry-title" style={{ display: "block" }}>
                            <DraftAwareText text={entry.title} />
                          </span>
                          <Show when={entry.note}>
                            {(note) => (
                              <span class="mag-caption" style={{ display: "block" }}>
                                <DraftAwareText text={note()} />
                              </span>
                            )}
                          </Show>
                        </span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "story": {
        const paragraphs = splitParagraphs(page.body)
        const photoPct = page.photoSize ?? 44
        const colClass =
          page.columns === 1 ? "mag-story-columns mag-story-columns--1" : "mag-story-columns"

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <Show when={page.photo}>
              {(photo) => (
                <div
                  class="mag-story-photo"
                  style={{ "block-size": `${photoPct}%` }}
                >
                  <PhotoButton
                    photo={photo()}
                    onClick={props.onPhotoClick}
                    priority={priority}
                  />
                </div>
              )}
            </Show>
            <Show when={page.photo?.caption}>
              {(cap) => (
                <p
                  class="mag-caption"
                  style={{
                    "text-align": "end",
                    padding: "0.7cqi 7.5% 0 8.5%",
                  }}
                >
                  <DraftAwareText text={cap()} />
                </p>
              )}
            </Show>
            <div class="mag-story-content">
              <Show when={page.kicker}>
                {(kicker) => (
                  <p class="mag-kicker">
                    <DraftAwareText text={kicker()} />
                  </p>
                )}
              </Show>
              <h2
                class="mag-display"
                style={{ "font-size": "clamp(1.45rem, 5.2cqi, 2.7rem)" }}
              >
                <DraftAwareText text={page.title} />
              </h2>
              <Show when={page.standfirst}>
                {(standfirst) => (
                  <p
                    class="mag-display mag-display--italic mag-display--muted"
                    style={{ "font-size": "clamp(0.88rem, 2.1cqi, 1.15rem)" }}
                  >
                    <DraftAwareText text={standfirst()} />
                  </p>
                )}
              </Show>
              <Show when={page.byline}>
                <p class="mag-kicker mag-kicker--ink">{page.byline}</p>
              </Show>
              <hr class="mag-story-rule" />
              <div class={`mag-body-text ${colClass}`}>
                <Show
                  when={paragraphs.length > 0}
                  fallback={
                    <Show when={page.lead}>
                      <p>
                        <span class="mag-story-lead">{page.lead}</span>
                      </p>
                    </Show>
                  }
                >
                  <For each={paragraphs}>
                    {(para, index) => (
                      <p>
                        <Show when={index() === 0 && page.lead}>
                          <span class="mag-story-lead">{page.lead} </span>
                        </Show>
                        <DraftAwareText text={para} />
                      </p>
                    )}
                  </For>
                </Show>
              </div>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "spread": {
        const cap = page.caption ?? page.photo.caption
        const captionSide = page.captionAt ?? "left"
        const showCaptionOnThisHalf =
          props.spreadHalf === undefined ||
          props.spreadHalf === "full" ||
          props.spreadHalf === captionSide

        const corner: CornerPosition =
          captionSide === "right" ? "bottom-right" : "bottom-left"

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <Show
              when={props.spreadHalf === "left" || props.spreadHalf === "right"}
              fallback={
                <PhotoButton
                  photo={page.photo}
                  onClick={props.onPhotoClick}
                  priority={priority}
                />
              }
            >
              <div class="mag-spread-half-viewport">
                <PhotoButton
                  photo={page.photo}
                  onClick={props.onPhotoClick}
                  priority={priority}
                  spreadSlice={props.spreadHalf === "right" ? "right" : "left"}
                />
              </div>
            </Show>

            <Show when={showCaptionOnThisHalf && Boolean(page.title || cap)}>
              <div class="mag-shade-bottom" style={{ "block-size": "32%" }} />
              <div class={`mag-corner-caption ${cornerClass(corner)}`}>
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display mag-display--light"
                      style={{ "font-size": "clamp(1.5rem, 6cqi, 3.1rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
                <Show when={cap}>
                  {(c) => (
                    <p class="mag-caption mag-caption--light">
                      <DraftAwareText text={c()} />
                    </p>
                  )}
                </Show>
              </div>
            </Show>
          </div>
        )
      }

      case "full-bleed": {
        const cap = page.caption ?? page.photo.caption
        const pos = page.captionAt ?? "bottom-left"
        const isTop = pos === "top-left" || pos === "top-right"

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <PhotoButton
              photo={page.photo}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <Show when={Boolean(page.title || cap)}>
              <div
                class={isTop ? "mag-shade-top" : "mag-shade-bottom"}
                style={{ "block-size": "34%" }}
              />
              <div class={`mag-corner-caption ${cornerClass(pos)}`}>
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display mag-display--light"
                      style={{ "font-size": "clamp(1.35rem, 4.8cqi, 2.4rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
                <Show when={cap}>
                  {(c) => (
                    <p class="mag-caption mag-caption--light">
                      <DraftAwareText text={c()} />
                    </p>
                  )}
                </Show>
              </div>
            </Show>
          </div>
        )
      }

      case "opener": {
        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <PhotoButton
              photo={page.photo}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <div class="mag-shade-top" style={{ "block-size": "28%" }} />
            <div class="mag-shade-bottom" style={{ "block-size": "50%" }} />
            <div class="mag-opener-overlay">
              <div>
                <Show when={page.number}>
                  <span class="mag-opener-number">{page.number}</span>
                </Show>
              </div>
              <div style={{ display: "flex", "flex-direction": "column", gap: "1cqi" }}>
                <Show when={page.kicker}>
                  <p class="mag-kicker mag-kicker--light">{page.kicker}</p>
                </Show>
                <h2
                  class="mag-display mag-display--light"
                  style={{ "font-size": "clamp(1.9rem, 8.2cqi, 4.2rem)" }}
                >
                  <DraftAwareText text={page.title} />
                </h2>
                <Show when={page.sub}>
                  {(sub) => (
                    <p
                      class="mag-display mag-display--italic mag-display--light"
                      style={{ "font-size": "clamp(0.9rem, 2.3cqi, 1.3rem)" }}
                    >
                      <DraftAwareText text={sub()} />
                    </p>
                  )}
                </Show>
              </div>
            </div>
          </div>
        )
      }

      case "hero": {
        const heroAtBottom = page.heroAt === "bottom"
        const mainPct = page.size ?? 60
        const hasText = Boolean(page.title || page.body)
        const secCols = (hasText ? 1 : 0) + page.photos.length

        return (
          <div
            class={`mag-hero-layout ${heroAtBottom ? "mag-hero-layout--bottom" : ""}`}
          >
            <div class="mag-hero-main" style={{ "block-size": `${mainPct}%` }}>
              <PhotoButton
                photo={page.main}
                onClick={props.onPhotoClick}
                priority={priority}
              />
              <Show when={page.main.caption}>
                <div class="mag-shade-bottom" style={{ "block-size": "26%" }} />
                <div
                  class="mag-corner-caption mag-corner-caption--bottom-right"
                  style={{
                    "inset-block-end": heroAtBottom ? "11%" : "4%",
                  }}
                >
                  <p class="mag-caption mag-caption--light">
                    {page.main.caption}
                  </p>
                </div>
              </Show>
            </div>
            <div
              class={`mag-hero-secondary ${heroAtBottom ? "mag-hero-secondary--bottom" : ""}`}
              style={{
                "grid-template-columns": `repeat(${Math.max(1, secCols)}, minmax(0, 1fr))`,
              }}
            >
              <Show when={hasText}>
                <div style={{ display: "flex", "flex-direction": "column", gap: "1cqi" }}>
                  <Show when={page.title}>
                    {(title) => (
                      <h2
                        class="mag-display"
                        style={{ "font-size": "clamp(1.05rem, 3.4cqi, 1.8rem)" }}
                      >
                        <DraftAwareText text={title()} />
                      </h2>
                    )}
                  </Show>
                  <Show when={page.body}>
                    {(body) => (
                      <p
                        class="mag-body-text"
                        style={{ "font-size": "clamp(0.7rem, 1.55cqi, 0.88rem)" }}
                      >
                        <DraftAwareText text={body()} />
                      </p>
                    )}
                  </Show>
                </div>
              </Show>
              <For each={page.photos}>
                {(photo) => (
                  <div class="mag-hero-thumb-cell">
                    <div class="mag-hero-thumb-frame">
                      <PhotoButton photo={photo} onClick={props.onPhotoClick} />
                    </div>
                    <Show when={photo.caption}>
                      {(cap) => (
                        <p class="mag-caption">
                          <DraftAwareText text={cap()} />
                        </p>
                      )}
                    </Show>
                  </div>
                )}
              </For>
            </div>
            <RunningFolio
              pageNumber={props.pageNumber}
              issue={props.issue}
              light={heroAtBottom}
            />
          </div>
        )
      }

      case "hero-side": {
        const isVerso = props.pageNumber % 2 === 0
        const mainCols = Math.max(4, Math.min(9, page.width ?? 7))
        const sideCols = 12 - mainCols
        const gridCols = isVerso
          ? `${mainCols}fr ${sideCols}fr`
          : `${sideCols}fr ${mainCols}fr`

        const mainEl = (
          <div class="mag-hero-side-main">
            <PhotoButton
              photo={page.main}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <Show when={page.main.caption}>
              <div class="mag-shade-bottom" style={{ "block-size": "28%" }} />
              <div
                class={`mag-corner-caption ${
                  isVerso
                    ? "mag-corner-caption--bottom-left"
                    : "mag-corner-caption--bottom-right"
                }`}
                style={{ "inset-block-end": "8.5%" }}
              >
                <p class="mag-caption mag-caption--light">
                  {page.main.caption}
                </p>
              </div>
            </Show>
          </div>
        )

        const sideEl = (
          <div
            class={`mag-hero-side-stack ${
              isVerso
                ? "mag-hero-side-stack--verso"
                : "mag-hero-side-stack--recto"
            }`}
          >
            <Show when={Boolean(page.title || page.body)}>
              <div style={{ display: "flex", "flex-direction": "column", gap: "1cqi" }}>
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display"
                      style={{ "font-size": "clamp(1.05rem, 3.4cqi, 1.8rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
                <Show when={page.body}>
                  {(body) => (
                    <p
                      class="mag-body-text"
                      style={{ "font-size": "clamp(0.7rem, 1.55cqi, 0.88rem)" }}
                    >
                      <DraftAwareText text={body()} />
                    </p>
                  )}
                </Show>
              </div>
            </Show>
            <div
              class="mag-hero-side-thumbs"
              style={{
                "grid-template-rows": `repeat(${Math.max(1, page.photos.length)}, minmax(0, 1fr))`,
              }}
            >
              <For each={page.photos}>
                {(photo) => (
                  <div class="mag-hero-thumb-cell">
                    <div class="mag-hero-thumb-frame">
                      <PhotoButton photo={photo} onClick={props.onPhotoClick} />
                    </div>
                    <Show when={photo.caption}>
                      {(cap) => (
                        <p class="mag-caption">
                          <DraftAwareText text={cap()} />
                        </p>
                      )}
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </div>
        )

        return (
          <div
            class="mag-hero-side-layout"
            style={{ "grid-template-columns": gridCols }}
          >
            {isVerso ? mainEl : sideEl}
            {isVerso ? sideEl : mainEl}
            <RunningFolio
              pageNumber={props.pageNumber}
              issue={props.issue}
              light={true}
            />
          </div>
        )
      }

      case "mosaic": {
        const items = page.photos.slice(0, 5)
        const flip = Boolean(page.flip)
        const hasCaps = items.some((p) => Boolean(p.caption))

        const cellPlacement = (idx: number): JSX.CSSProperties => {
          if (!flip) {
            switch (idx) {
              case 0:
                return { "grid-column": "1 / 9", "grid-row": "1 / 3" }
              case 1:
                return { "grid-column": "9 / 13", "grid-row": "1 / 2" }
              case 2:
                return { "grid-column": "9 / 13", "grid-row": "2 / 3" }
              case 3:
                return { "grid-column": "1 / 6", "grid-row": "3 / 4" }
              default:
                return { "grid-column": "6 / 13", "grid-row": "3 / 4" }
            }
          }
          switch (idx) {
            case 0:
              return { "grid-column": "5 / 13", "grid-row": "1 / 3" }
            case 1:
              return { "grid-column": "1 / 5", "grid-row": "1 / 2" }
            case 2:
              return { "grid-column": "1 / 5", "grid-row": "2 / 3" }
            case 3:
              return { "grid-column": "8 / 13", "grid-row": "3 / 4" }
            default:
              return { "grid-column": "1 / 8", "grid-row": "3 / 4" }
          }
        }

        return (
          <div class="mag-page-inner">
            <div class="mag-mosaic-grid">
              <For each={items}>
                {(photo, idx) => (
                  <div style={{ ...cellPlacement(idx()), "min-block-size": 0 }}>
                    <PhotoButton
                      photo={photo}
                      onClick={props.onPhotoClick}
                      priority={priority && idx() === 0}
                      badge={hasCaps && photo.caption ? idx() + 1 : undefined}
                    />
                  </div>
                )}
              </For>
            </div>
            <NumberedCaptions photos={items} />
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "photo-grid": {
        const cols = page.cols ?? 2
        const hasCaps = page.photos.some((p) => Boolean(p.caption))

        return (
          <div class="mag-page-inner" style={{ gap: "2cqi" }}>
            <Show when={Boolean(page.kicker || page.title)}>
              <div style={{ display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <Show when={page.kicker}>
                  <p class="mag-kicker">{page.kicker}</p>
                </Show>
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display"
                      style={{ "font-size": "clamp(1.25rem, 4.2cqi, 2.1rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
              </div>
            </Show>
            <div
              class="mag-photo-grid-items"
              style={{
                "grid-template-columns": `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              <For each={page.photos}>
                {(photo, idx) => (
                  <div style={{ "min-block-size": 0 }}>
                    <PhotoButton
                      photo={photo}
                      onClick={props.onPhotoClick}
                      priority={priority && idx() === 0}
                      badge={hasCaps && photo.caption ? idx() + 1 : undefined}
                    />
                  </div>
                )}
              </For>
            </div>
            <NumberedCaptions photos={page.photos} />
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "framed": {
        const cap = page.caption ?? page.photo.caption
        const scalePct = Math.max(40, Math.min(100, page.scale ?? 85))

        return (
          <div class="mag-page-inner" style={{ gap: "2cqi" }}>
            <Show when={Boolean(page.kicker || page.title)}>
              <div style={{ "text-align": "center", display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <Show when={page.kicker}>
                  <p class="mag-kicker">{page.kicker}</p>
                </Show>
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display mag-display--italic"
                      style={{ "font-size": "clamp(1.25rem, 4.2cqi, 2.1rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
              </div>
            </Show>
            <div class="mag-framed-stage">
              <div
                class="mag-framed-box"
                style={{
                  "max-inline-size": `${scalePct}%`,
                  "max-block-size": "74%",
                }}
              >
                <PhotoButton
                  photo={page.photo}
                  onClick={props.onPhotoClick}
                  priority={priority}
                  fit="contain"
                />
              </div>
              <Show when={cap}>
                {(c) => (
                  <p
                    class="mag-display mag-display--italic mag-display--muted"
                    style={{
                      "font-size": "clamp(0.78rem, 1.8cqi, 1rem)",
                      "text-align": "center",
                      "max-inline-size": `${scalePct}%`,
                    }}
                  >
                    <DraftAwareText text={c()} />
                  </p>
                )}
              </Show>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "duo": {
        const flip = Boolean(page.flip)
        return (
          <div class="mag-page-inner">
            <div class="mag-duo-grid">
              <div
                style={{
                  "grid-column": flip ? "6 / 13" : "1 / 8",
                  "grid-row": "1 / 2",
                  "min-block-size": 0,
                }}
              >
                <PhotoButton
                  photo={page.first}
                  onClick={props.onPhotoClick}
                  priority={priority}
                />
              </div>

              <div
                style={{
                  "grid-column": flip ? "1 / 6" : "8 / 13",
                  "grid-row": "1 / 2",
                  display: "flex",
                  "flex-direction": "column",
                  gap: "1cqi",
                  "padding-block-start": "0.5cqi",
                }}
              >
                <Show when={page.title}>
                  {(title) => (
                    <h2
                      class="mag-display"
                      style={{ "font-size": "clamp(1.1rem, 3.6cqi, 1.9rem)" }}
                    >
                      <DraftAwareText text={title()} />
                    </h2>
                  )}
                </Show>
                <Show when={page.body}>
                  {(body) => (
                    <p
                      class="mag-body-text"
                      style={{ "font-size": "clamp(0.7rem, 1.55cqi, 0.9rem)" }}
                    >
                      <DraftAwareText text={body()} />
                    </p>
                  )}
                </Show>
                <Show when={page.first.caption}>
                  {(cap) => (
                    <p class="mag-caption">
                      <span style={{ color: "var(--mag-accent)" }}>
                        {flip ? "→" : "←"}
                      </span>{" "}
                      <DraftAwareText text={cap()} />
                    </p>
                  )}
                </Show>
              </div>

              <div
                style={{
                  "grid-column": flip ? "8 / 13" : "1 / 5",
                  "grid-row": "2 / 3",
                  display: "flex",
                  "align-items": "flex-end",
                  "justify-content": flip ? "flex-start" : "flex-end",
                }}
              >
                <Show when={page.second.caption}>
                  {(cap) => (
                    <p
                      class="mag-caption"
                      style={{ "text-align": flip ? "start" : "end" }}
                    >
                      <DraftAwareText text={cap()} />{" "}
                      <span style={{ color: "var(--mag-accent)" }}>
                        {flip ? "←" : "→"}
                      </span>
                    </p>
                  )}
                </Show>
              </div>

              <div
                style={{
                  "grid-column": flip ? "1 / 9" : "5 / 13",
                  "grid-row": "2 / 3",
                  "min-block-size": 0,
                }}
              >
                <PhotoButton
                  photo={page.second}
                  onClick={props.onPhotoClick}
                />
              </div>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "field-notes": {
        const isOdd = page.items.length % 2 === 1
        return (
          <div class="mag-page-inner">
            <div class="mag-field-notes-header">
              <div style={{ display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <Show when={page.kicker}>
                  {(kicker) => (
                    <p class="mag-kicker">
                      <DraftAwareText text={kicker()} />
                    </p>
                  )}
                </Show>
                <h2
                  class="mag-display"
                  style={{ "font-size": "clamp(1.35rem, 4.8cqi, 2.45rem)" }}
                >
                  <DraftAwareText text={page.title ?? "Field notes"} />
                </h2>
              </div>
              <Show when={page.intro}>
                {(intro) => (
                  <p
                    class="mag-body-text"
                    style={{ "font-size": "clamp(0.72rem, 1.65cqi, 0.92rem)" }}
                  >
                    <DraftAwareText text={intro()} />
                  </p>
                )}
              </Show>
            </div>
            <div class="mag-field-notes-grid">
              <For each={page.items}>
                {(item, idx) => (
                  <div
                    class={`mag-field-note-card ${
                      isOdd && idx() === 0 ? "mag-field-note-card--wide" : ""
                    }`}
                  >
                    <div class="mag-field-note-photo">
                      <PhotoButton
                        photo={item.photo}
                        onClick={props.onPhotoClick}
                        priority={priority && idx() === 0}
                      />
                    </div>
                    <div class="mag-field-note-meta">
                      <span
                        class="mag-display mag-display--accent"
                        style={{
                          "font-size": "clamp(1.1rem, 3.6cqi, 1.85rem)",
                          "font-weight": 400,
                        }}
                      >
                        {idx() + 1}
                      </span>
                      <div>
                        <Show when={item.title}>
                          {(title) => (
                            <h3
                              class="mag-display"
                              style={{
                                "font-size": "clamp(0.8rem, 2cqi, 1.05rem)",
                                "margin-block-end": "0.25cqi",
                              }}
                            >
                              <DraftAwareText text={title()} />
                            </h3>
                          )}
                        </Show>
                        <p
                          class="mag-body-text"
                          style={{
                            "font-size": "clamp(0.68rem, 1.5cqi, 0.85rem)",
                          }}
                        >
                          <DraftAwareText text={item.text} />
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "best-worst": {
        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <Show when={page.photo}>
              {(photo) => (
                <div class="mag-bw-banner">
                  <PhotoButton
                    photo={photo()}
                    onClick={props.onPhotoClick}
                    priority={priority}
                  />
                </div>
              )}
            </Show>
            <div
              style={{
                flex: "1 1 auto",
                display: "flex",
                "flex-direction": "column",
                gap: "2.8cqi",
                padding: "4.5% 7.5% 8% 8.5%",
                "min-block-size": 0,
              }}
            >
              <div style={{ "text-align": "center", display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <p class="mag-kicker">
                  <DraftAwareText text={page.kicker ?? "Two of us, one trip"} />
                </p>
                <h2
                  class="mag-display mag-display--italic"
                  style={{ "font-size": "clamp(1.35rem, 5cqi, 2.55rem)" }}
                >
                  <DraftAwareText text={page.title ?? "The best & the worst"} />
                </h2>
              </div>
              <div
                class="mag-bw-cols"
                style={{
                  "grid-template-columns": `repeat(${Math.max(1, page.people.length)}, minmax(0, 1fr))`,
                }}
              >
                <For each={page.people}>
                  {(person) => (
                    <div class="mag-bw-person">
                      <Show when={person.photo}>
                        {(avatar) => (
                          <div class="mag-bw-avatar">
                            <PhotoButton
                              photo={avatar()}
                              onClick={props.onPhotoClick}
                            />
                          </div>
                        )}
                      </Show>
                      <h3
                        class="mag-display mag-display--italic"
                        style={{
                          "font-size": "clamp(1.05rem, 3.2cqi, 1.65rem)",
                        }}
                      >
                        <DraftAwareText text={person.name} />
                      </h3>
                      <div class="mag-bw-entries">
                        <div class="mag-bw-row">
                          <span
                            class="mag-display mag-display--accent"
                            style={{
                              "font-size": "clamp(1.2rem, 3.8cqi, 1.9rem)",
                              "font-weight": 400,
                            }}
                          >
                            +
                          </span>
                          <div>
                            <p class="mag-kicker" style={{ "margin-block-end": "0.35cqi" }}>
                              The best
                            </p>
                            <p class="mag-body-text">
                              <DraftAwareText text={person.best} />
                            </p>
                          </div>
                        </div>
                        <div class="mag-bw-row">
                          <span
                            class="mag-display mag-display--muted"
                            style={{
                              "font-size": "clamp(1.2rem, 3.8cqi, 1.9rem)",
                              "font-weight": 400,
                            }}
                          >
                            −
                          </span>
                          <div>
                            <p
                              class="mag-kicker mag-kicker--muted"
                              style={{ "margin-block-end": "0.35cqi" }}
                            >
                              The worst
                            </p>
                            <p class="mag-body-text">
                              <DraftAwareText text={person.worst} />
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "loved": {
        const cols = page.items.length <= 4 ? 2 : 3
        return (
          <div class="mag-page-inner" style={{ gap: "2cqi" }}>
            <div style={{ display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
              <Show when={page.kicker}>
                {(kicker) => (
                  <p class="mag-kicker">
                    <DraftAwareText text={kicker()} />
                  </p>
                )}
              </Show>
              <h2
                class="mag-display"
                style={{ "font-size": "clamp(1.4rem, 5cqi, 2.55rem)" }}
              >
                <DraftAwareText text={page.title ?? "Things we loved"} />
              </h2>
              <Show when={page.intro}>
                {(intro) => (
                  <p
                    class="mag-body-text"
                    style={{
                      "max-inline-size": "72%",
                      "font-size": "clamp(0.72rem, 1.65cqi, 0.92rem)",
                    }}
                  >
                    <DraftAwareText text={intro()} />
                  </p>
                )}
              </Show>
            </div>
            <div
              class="mag-loved-grid"
              style={{
                "grid-template-columns": `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              <For each={page.items}>
                {(item, idx) => (
                  <div class="mag-loved-card">
                    <div class="mag-loved-photo">
                      <PhotoButton
                        photo={item.photo}
                        onClick={props.onPhotoClick}
                        priority={priority && idx() === 0}
                      />
                    </div>
                    <div>
                      <p style={{ margin: 0, "line-height": 1.25 }}>
                        <span
                          class="mag-kicker"
                          style={{ "margin-inline-end": "0.5em" }}
                        >
                          {String(idx() + 1).padStart(2, "0")}
                        </span>
                        <span
                          class="mag-display"
                          style={{ "font-size": "clamp(0.84rem, 2.1cqi, 1.15rem)" }}
                        >
                          <DraftAwareText text={item.name} />
                        </span>
                      </p>
                      <Show when={item.note}>
                        {(note) => (
                          <p class="mag-caption">
                            <DraftAwareText text={note()} />
                          </p>
                        )}
                      </Show>
                    </div>
                  </div>
                )}
              </For>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "glance": {
        const cols =
          page.facts.length === 4 ? 2 : Math.max(1, Math.min(page.facts.length, 3))

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <div
              style={{
                flex: "1 1 auto",
                display: "flex",
                "flex-direction": "column",
                padding: "5.5% 7.5% 3% 8.5%",
                "min-block-size": 0,
              }}
            >
              <div style={{ display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <p class="mag-kicker">By the numbers</p>
                <h2
                  class="mag-display"
                  style={{ "font-size": "clamp(1.4rem, 5cqi, 2.55rem)" }}
                >
                  <DraftAwareText text={page.title ?? "The trip at a glance"} />
                </h2>
                <Show when={page.route}>
                  {(route) => (
                    <p
                      class="mag-display mag-display--italic mag-display--muted"
                      style={{ "font-size": "clamp(0.85rem, 2.1cqi, 1.15rem)" }}
                    >
                      <DraftAwareText text={route()} />
                    </p>
                  )}
                </Show>
              </div>
              <div
                class="mag-glance-facts"
                style={{
                  "grid-template-columns": `repeat(${cols}, minmax(0, 1fr))`,
                }}
              >
                <For each={page.facts}>
                  {(fact) => (
                    <div class="mag-glance-fact">
                      <p class="mag-glance-value" style={{ margin: 0 }}>
                        <DraftAwareText text={fact.value} />
                      </p>
                      <p class="mag-kicker mag-kicker--ink">
                        <DraftAwareText text={fact.label} />
                      </p>
                    </div>
                  )}
                </For>
              </div>
              <Show when={page.body}>
                {(body) => (
                  <p
                    class="mag-body-text"
                    style={{
                      "max-inline-size": "78%",
                      "font-size": "clamp(0.72rem, 1.65cqi, 0.94rem)",
                    }}
                  >
                    <DraftAwareText text={body()} />
                  </p>
                )}
              </Show>
            </div>
            <Show when={page.photo}>
              {(photo) => (
                <>
                  <Show when={photo().caption}>
                    {(cap) => (
                      <p
                        class="mag-caption"
                        style={{
                          "text-align": "end",
                          padding: "0 7.5% 0.8cqi 8.5%",
                        }}
                      >
                        <DraftAwareText text={cap()} />
                      </p>
                    )}
                  </Show>
                  <div class="mag-glance-photo">
                    <PhotoButton
                      photo={photo()}
                      onClick={props.onPhotoClick}
                      priority={priority}
                    />
                  </div>
                </>
              )}
            </Show>
            <RunningFolio
              pageNumber={props.pageNumber}
              issue={props.issue}
              light={Boolean(page.photo)}
            />
          </div>
        )
      }

      case "route": {
        const useAcross =
          page.style === "across" ||
          (page.style !== "down" && page.stops.length <= 5)

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <Show when={page.map}>
              {(mapPhoto) => (
                <div class="mag-route-map">
                  <PhotoButton
                    photo={mapPhoto()}
                    onClick={props.onPhotoClick}
                    priority={priority}
                  />
                </div>
              )}
            </Show>
            <div
              style={{
                flex: "1 1 auto",
                display: "flex",
                "flex-direction": "column",
                padding: page.map ? "4% 7.5% 8% 8.5%" : "5.5% 7.5% 8% 8.5%",
                "min-block-size": 0,
              }}
            >
              <div style={{ display: "flex", "flex-direction": "column", gap: "0.7cqi" }}>
                <p class="mag-kicker">
                  <DraftAwareText text={page.kicker ?? "Where we went"} />
                </p>
                <h2
                  class="mag-display"
                  style={{ "font-size": "clamp(1.4rem, 5cqi, 2.55rem)" }}
                >
                  <DraftAwareText text={page.title ?? "The route"} />
                </h2>
                <Show when={page.body}>
                  {(body) => (
                    <p
                      class="mag-body-text"
                      style={{
                        "max-inline-size": "78%",
                        "font-size": "clamp(0.72rem, 1.65cqi, 0.94rem)",
                      }}
                    >
                      <DraftAwareText text={body()} />
                    </p>
                  )}
                </Show>
              </div>

              <Show
                when={useAcross}
                fallback={
                  <ol class="mag-route-down">
                    <For each={page.stops}>
                      {(stop) => {
                        const matched = findOpenerForStop(stop.place)
                        return (
                          <li class="mag-route-down-stop">
                            <span
                              class="mag-route-dot mag-route-down-dot"
                              aria-hidden="true"
                            />
                            <span class="mag-kicker mag-kicker--muted">
                              {stop.when ?? ""}
                            </span>
                            <div>
                              <h3
                                class="mag-display"
                                style={{
                                  "font-size": "clamp(0.95rem, 3cqi, 1.55rem)",
                                }}
                              >
                                <Show
                                  when={matched}
                                  fallback={<DraftAwareText text={stop.place} />}
                                >
                                  {(entry) => (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        props.onNavigateToPage(entry().pageIndex)
                                      }
                                      class="mag-route-link-btn"
                                    >
                                      <DraftAwareText text={stop.place} />
                                    </button>
                                  )}
                                </Show>
                              </h3>
                              <Show when={stop.note}>
                                {(note) => (
                                  <p class="mag-caption">
                                    <DraftAwareText text={note()} />
                                  </p>
                                )}
                              </Show>
                            </div>
                          </li>
                        )
                      }}
                    </For>
                  </ol>
                }
              >
                <ol class="mag-route-across">
                  <For each={page.stops}>
                    {(stop) => {
                      const matched = findOpenerForStop(stop.place)
                      return (
                        <li class="mag-route-across-stop">
                          <span class="mag-route-dot" aria-hidden="true" />
                          <Show when={stop.when}>
                            <span class="mag-kicker mag-kicker--muted">
                              {stop.when}
                            </span>
                          </Show>
                          <h3
                            class="mag-display"
                            style={{
                              "font-size": "clamp(0.85rem, 2.4cqi, 1.3rem)",
                            }}
                          >
                            <Show
                              when={matched}
                              fallback={<DraftAwareText text={stop.place} />}
                            >
                              {(entry) => (
                                <button
                                  type="button"
                                  onClick={() =>
                                    props.onNavigateToPage(entry().pageIndex)
                                  }
                                  class="mag-route-link-btn"
                                >
                                  <DraftAwareText text={stop.place} />
                                </button>
                              )}
                            </Show>
                          </h3>
                          <Show when={stop.note}>
                            {(note) => (
                              <p class="mag-caption">
                                <DraftAwareText text={note()} />
                              </p>
                            )}
                          </Show>
                        </li>
                      )
                    }}
                  </For>
                </ol>
              </Show>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "quote": {
        return (
          <div
            class="mag-quote-stage"
            style={
              page.photo
                ? undefined
                : { "background-color": page.fill ?? "var(--mag-accent)" }
            }
          >
            <Show when={page.photo}>
              {(photo) => (
                <>
                  <div style={{ position: "absolute", inset: 0 }}>
                    <PhotoButton
                      photo={photo()}
                      onClick={props.onPhotoClick}
                      priority={priority}
                    />
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      "background-color": "rgb(0 0 0 / 0.54)",
                      "pointer-events": "none",
                      "z-index": 2,
                    }}
                  />
                </>
              )}
            </Show>
            <blockquote class="mag-quote-content" style={{ margin: 0 }}>
              <span class="mag-quote-mark" aria-hidden="true">
                “
              </span>
              <p
                class="mag-display mag-display--italic mag-display--light"
                style={{ "font-size": "clamp(1.35rem, 5cqi, 2.6rem)" }}
              >
                <DraftAwareText text={page.body} />
              </p>
              <Show when={page.by}>
                <footer style={{ "margin-block-start": "2.4cqi" }}>
                  <p class="mag-kicker mag-kicker--light">— {page.by}</p>
                </footer>
              </Show>
            </blockquote>
          </div>
        )
      }

      case "colophon": {
        const footerMeta = [
          props.issue.magazineTitle,
          props.issue.issue,
          props.issue.date,
        ]
          .filter((item) => item.trim().length > 0)
          .join("  ·  ")

        return (
          <div class="mag-page-inner">
            <div class="mag-colophon-stage">
              <Show when={page.photo}>
                {(photo) => (
                  <div
                    style={{
                      "max-inline-size": "46%",
                      "max-block-size": "32%",
                    }}
                  >
                    <PhotoButton
                      photo={photo()}
                      onClick={props.onPhotoClick}
                      priority={priority}
                      fit="natural"
                    />
                  </div>
                )}
              </Show>
              <p class="mag-kicker">Colophon</p>
              <h2
                class="mag-display mag-display--italic"
                style={{ "font-size": "clamp(1.25rem, 4cqi, 2rem)" }}
              >
                <DraftAwareText text={page.title ?? "About this issue"} />
              </h2>
              <Show when={page.body}>
                {(body) => (
                  <p
                    class="mag-body-text"
                    style={{
                      "max-inline-size": "78%",
                      "font-size": "clamp(0.72rem, 1.65cqi, 0.94rem)",
                    }}
                  >
                    <DraftAwareText text={body()} />
                  </p>
                )}
              </Show>
              <hr class="mag-colophon-rule" />
              <dl class="mag-colophon-credits">
                <For each={page.credits}>
                  {(credit) => (
                    <>
                      <dt class="mag-colophon-label">
                        <DraftAwareText text={credit.label} />
                      </dt>
                      <dd class="mag-colophon-value" style={{ margin: 0 }}>
                        <DraftAwareText text={credit.value} />
                      </dd>
                    </>
                  )}
                </For>
              </dl>
              <Show when={footerMeta.length > 0}>
                <p class="mag-kicker mag-kicker--muted">{footerMeta}</p>
              </Show>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "back-cover": {
        const footerMeta = [
          props.issue.magazineTitle,
          props.issue.issue,
          props.issue.date,
        ]
          .filter((item) => item.trim().length > 0)
          .join("  ·  ")

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <PhotoButton
              photo={page.photo}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <Show when={page.body}>
              {(body) => (
                <>
                  <div class="mag-shade-bottom" style={{ "block-size": "40%" }} />
                  <div class="mag-back-cover-overlay">
                    <p
                      class="mag-display mag-display--italic mag-display--light"
                      style={{ "font-size": "clamp(1rem, 3cqi, 1.55rem)" }}
                    >
                      <DraftAwareText text={body()} />
                    </p>
                    <p class="mag-kicker mag-kicker--light">{footerMeta}</p>
                  </div>
                </>
              )}
            </Show>
          </div>
        )
      }

      case "blank": {
        return (
          <div class="mag-page-inner">
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "strips": {
        return (
          <div
            class="mag-bleed-grid"
            style={{
              "grid-template-columns": `repeat(${Math.max(1, page.photos.length)}, minmax(0, 1fr))`,
            }}
          >
            <For each={page.photos}>
              {(photo, idx) => (
                <div style={{ "min-block-size": 0 }}>
                  <PhotoButton
                    photo={photo}
                    onClick={props.onPhotoClick}
                    priority={priority && idx() === 0}
                  />
                </div>
              )}
            </For>
          </div>
        )
      }

      case "bands": {
        const rowFractions = page.photos.map(
          (_, idx) => `${page.sizes?.[idx] ?? 1}fr`,
        )
        return (
          <div
            class="mag-bleed-grid"
            style={{
              "grid-template-rows": rowFractions.join(" "),
            }}
          >
            <For each={page.photos}>
              {(photo, idx) => (
                <div style={{ "min-block-size": 0 }}>
                  <PhotoButton
                    photo={photo}
                    onClick={props.onPhotoClick}
                    priority={priority && idx() === 0}
                  />
                </div>
              )}
            </For>
          </div>
        )
      }

      case "tiles": {
        const cols = page.cols ?? 2
        return (
          <div
            class="mag-bleed-grid"
            style={{
              "grid-template-columns": `repeat(${cols}, minmax(0, 1fr))`,
              "grid-auto-rows": "1fr",
            }}
          >
            <For each={page.photos}>
              {(photo, idx) => (
                <div style={{ "min-block-size": 0 }}>
                  <PhotoButton
                    photo={photo}
                    onClick={props.onPhotoClick}
                    priority={priority && idx() === 0}
                  />
                </div>
              )}
            </For>
          </div>
        )
      }

      case "inset": {
        const at = page.at ?? "bottom-right"
        const widthPct = Math.max(20, Math.min(60, page.size ?? 40))

        return (
          <div class="mag-page-inner mag-page-inner--bleed">
            <PhotoButton
              photo={page.main}
              onClick={props.onPhotoClick}
              priority={priority}
            />
            <div
              class={`mag-inset-frame ${insetCornerClass(at)}`}
              style={{ "inline-size": `${widthPct}%` }}
            >
              <PhotoButton
                photo={page.small}
                onClick={props.onPhotoClick}
                fit="natural"
              />
            </div>
          </div>
        )
      }

      case "bordered": {
        return (
          <div
            class={`mag-bordered-page ${page.dark ? "mag-bordered-page--dark" : ""}`}
          >
            <PhotoButton
              photo={page.photo}
              onClick={props.onPhotoClick}
              priority={priority}
              fit="contain"
              class="mag-photo-btn--natural"
            />
          </div>
        )
      }

      case "pair": {
        return (
          <div class="mag-page-inner">
            <div class="mag-pair-stage">
              <div class="mag-pair-slot">
                <PhotoButton
                  photo={page.first}
                  onClick={props.onPhotoClick}
                  priority={priority}
                  fit="contain"
                  class="mag-photo-btn--natural"
                />
              </div>
              <div
                class={`mag-pair-slot ${page.stagger ? "mag-pair-slot--stagger" : ""}`}
              >
                <PhotoButton
                  photo={page.second}
                  onClick={props.onPhotoClick}
                  fit="contain"
                  class="mag-photo-btn--natural"
                />
              </div>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "scrapbook": {
        const items = page.photos.slice(0, 5)
        const presets = SCRAPBOOK_PRESETS[items.length] ?? SCRAPBOOK_PRESETS[5]

        return (
          <div class="mag-page-inner">
            <div class="mag-scrapbook-stage">
              <For each={items}>
                {(photo, idx) => {
                  const preset = presets[idx()] ?? presets[0]
                  const [xPct, yPct, wPct, angle] = preset
                  return (
                    <div
                      class="mag-scrapbook-print"
                      style={{
                        "inset-inline-start": `${xPct}%`,
                        "inset-block-start": `${yPct}%`,
                        "inline-size": `${wPct}%`,
                        transform: `rotate(${angle}deg)`,
                      }}
                    >
                      <PhotoButton
                        photo={photo}
                        onClick={props.onPhotoClick}
                        priority={priority && idx() === 0}
                        fit="natural"
                      />
                    </div>
                  )
                }}
              </For>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      case "justified": {
        const rows = computeJustifiedRows(page.photos, page.rows)
        return (
          <div class="mag-page-inner">
            <div class="mag-justified-stage">
              <For each={rows}>
                {(row, rIdx) => (
                  <div class="mag-justified-row">
                    <For each={row}>
                      {(photo, pIdx) => {
                        const ratio =
                          photo.width && photo.height
                            ? photo.width / photo.height
                            : 1.35
                        return (
                          <div
                            style={{
                              flex: `${ratio} 1 0%`,
                              "aspect-ratio": `${ratio}`,
                              "min-inline-size": 0,
                            }}
                          >
                            <PhotoButton
                              photo={photo}
                              onClick={props.onPhotoClick}
                              priority={priority && rIdx() === 0 && pIdx() === 0}
                            />
                          </div>
                        )
                      }}
                    </For>
                  </div>
                )}
              </For>
            </div>
            <RunningFolio pageNumber={props.pageNumber} issue={props.issue} />
          </div>
        )
      }

      default:
        return assertNever(page, "Unhandled MagazinePage type in MagazinePageView")
    }
  }

  return (
    <article
      class={`mag-page not-prose ${isDoubleSpreadFull() ? "mag-page--double-spread" : ""} ${isFluidMobile() ? "mag-page--fluid-mobile" : ""} ${spreadSideClass()}`}
      aria-label={
        props.pageNumberEnd !== undefined
          ? `Magazine pages ${props.pageNumber} to ${props.pageNumberEnd}`
          : `Magazine page ${props.pageNumber}`
      }
    >
      {renderPage(props.page)}
    </article>
  )
}
