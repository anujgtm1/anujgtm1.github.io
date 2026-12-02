import {
  Index,
  Show,
  createEffect,
  createMemo,
  createSignal,
  type JSX,
} from "solid-js"
import type {
  CornerPosition,
  CoverLine,
  MagazinePage,
  MagazinePageType,
  StudioPhotoEntry,
} from "../../types/magazine"
import { assertNever, createPlaceholderPhoto } from "../../lib/magazine"

export type PageContentEditorProps = {
  readonly page: MagazinePage
  readonly photos: readonly StudioPhotoEntry[]
  readonly onUpdate: (updater: (current: MagazinePage) => MagazinePage) => void
}

const CORNER_OPTIONS: readonly {
  readonly value: CornerPosition
  readonly label: string
}[] = [
  { value: "bottom-left", label: "Bottom Left" },
  { value: "bottom-right", label: "Bottom Right" },
  { value: "top-left", label: "Top Left" },
  { value: "top-right", label: "Top Right" },
]

const SPREAD_CAPTION_SIDE_OPTIONS: readonly {
  readonly value: "left" | "right"
  readonly label: string
}[] = [
  { value: "left", label: "Left page" },
  { value: "right", label: "Right page" },
]

const HERO_POSITION_OPTIONS: readonly {
  readonly value: "top" | "bottom"
  readonly label: string
}[] = [
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
]

const GRID_COLUMNS_OPTIONS: readonly {
  readonly value: "2" | "3"
  readonly num: 2 | 3
  readonly label: string
}[] = [
  { value: "2", num: 2, label: "2 columns" },
  { value: "3", num: 3, label: "3 columns" },
]

const STORY_COLUMNS_OPTIONS: readonly {
  readonly value: "1" | "2"
  readonly num: 1 | 2
  readonly label: string
}[] = [
  { value: "2", num: 2, label: "2 columns" },
  { value: "1", num: 1, label: "1 column" },
]

const ROUTE_STYLE_OPTIONS: readonly {
  readonly value: "auto" | "across" | "down"
  readonly label: string
}[] = [
  { value: "auto", label: "Auto" },
  { value: "across", label: "Across (horizontal)" },
  { value: "down", label: "Down (vertical)" },
]

function OptionalTextField(props: {
  readonly label: string
  readonly value: string | undefined
  readonly placeholder?: string
  readonly inputClass?: string
  readonly onCommit: (next: string | undefined) => void
}) {
  return (
    <label class="block space-y-1 text-xs font-mono text-ink-muted">
      <span>{props.label}</span>
      <input
        type="text"
        class={`studio-input !text-xs ${props.inputClass ?? ""}`}
        placeholder={props.placeholder}
        value={props.value ?? ""}
        onInput={(e) => {
          const val = e.currentTarget.value
          props.onCommit(val.length > 0 ? val : undefined)
        }}
      />
    </label>
  )
}

function OptionalTextareaField(props: {
  readonly label: string
  readonly value: string | undefined
  readonly placeholder?: string
  readonly rows?: number
  readonly onCommit: (next: string | undefined) => void
}) {
  return (
    <label class="block space-y-1 text-xs font-mono text-ink-muted">
      <span>{props.label}</span>
      <textarea
        rows={props.rows ?? 3}
        class="studio-textarea !text-xs"
        placeholder={props.placeholder}
        value={props.value ?? ""}
        onInput={(e) => {
          const val = e.currentTarget.value
          props.onCommit(val.length > 0 ? val : undefined)
        }}
      />
    </label>
  )
}

function RequiredTextField(props: {
  readonly label: string
  readonly value: string
  readonly placeholder?: string
  readonly onCommit: (next: string) => void
}) {
  const [draft, setDraft] = createSignal(props.value)

  createEffect(() => {
    setDraft(props.value)
  })

  return (
    <label class="block space-y-1 text-xs font-mono text-ink-muted">
      <span>{props.label}</span>
      <input
        type="text"
        class="studio-input !text-xs"
        placeholder={props.placeholder}
        value={draft()}
        onInput={(e) => {
          const val = e.currentTarget.value
          setDraft(val)
          if (val.trim().length > 0) {
            props.onCommit(val)
          }
        }}
        onBlur={() => {
          if (draft().trim().length === 0) {
            setDraft(props.value)
          }
        }}
      />
    </label>
  )
}

function RequiredTextareaField(props: {
  readonly label: string
  readonly value: string
  readonly placeholder?: string
  readonly rows?: number
  readonly onCommit: (next: string) => void
}) {
  const [draft, setDraft] = createSignal(props.value)

  createEffect(() => {
    setDraft(props.value)
  })

  return (
    <label class="block space-y-1 text-xs font-mono text-ink-muted">
      <span>{props.label}</span>
      <textarea
        rows={props.rows ?? 3}
        class="studio-textarea !text-xs"
        placeholder={props.placeholder}
        value={draft()}
        onInput={(e) => {
          const val = e.currentTarget.value
          setDraft(val)
          if (val.trim().length > 0) {
            props.onCommit(val)
          }
        }}
        onBlur={() => {
          if (draft().trim().length === 0) {
            setDraft(props.value)
          }
        }}
      />
    </label>
  )
}

function CheckboxField(props: {
  readonly label: string
  readonly checked: boolean
  readonly onChange: (next: boolean) => void
}) {
  return (
    <label class="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-mono text-ink cursor-pointer">
      <span>{props.label}</span>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
    </label>
  )
}

function SelectField<T extends string>(props: {
  readonly label: string
  readonly value: T
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly onChange: (next: T) => void
}) {
  return (
    <label class="block space-y-1 text-xs font-mono text-ink-muted">
      <span>{props.label}</span>
      <select
        class="studio-select !text-xs"
        value={props.value}
        onChange={(e) => {
          const match = props.options.find(
            (opt) => opt.value === e.currentTarget.value,
          )
          if (match) props.onChange(match.value)
        }}
      >
        {props.options.map((opt) => (
          <option value={opt.value} selected={opt.value === props.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function PageContentEditor(props: PageContentEditorProps) {
  const pageType = createMemo<MagazinePageType>(() => props.page.type)
  const photoHintSuffix = createMemo(() =>
    props.photos.length > 0
      ? ` (${props.photos.length} studio photos ready below)`
      : "",
  )

  function renderFieldsForType(type: MagazinePageType): JSX.Element {
    switch (type) {
      case "cover":
        return (
          <Show when={props.page.type === "cover" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title Override"
                  value={page().title}
                  placeholder="Defaults to magazine title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "cover" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Tagline"
                  value={page().tagline}
                  placeholder="Short cover subtitle"
                  onCommit={(tagline) =>
                    props.onUpdate((curr) =>
                      curr.type === "cover" ? { ...curr, tagline } : curr,
                    )
                  }
                />
                <CheckboxField
                  label="Dark masthead ink (for bright skies)"
                  checked={Boolean(page().darkText)}
                  onChange={(darkText) =>
                    props.onUpdate((curr) =>
                      curr.type === "cover"
                        ? { ...curr, darkText: darkText || undefined }
                        : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Cover Lines
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "cover") return curr
                          const nextLines: readonly CoverLine[] = [
                            ...(curr.lines ?? []),
                            { big: "Cover headline" },
                          ]
                          return { ...curr, lines: nextLines }
                        })
                      }
                    >
                      + Add Cover Line
                    </button>
                  </div>
                  <Index each={page().lines ?? []}>
                    {(line, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="flex items-start justify-between gap-1.5">
                          <div class="flex-1 min-w-0">
                            <RequiredTextField
                              label="Big line"
                              value={line().big}
                              placeholder="Feature headline"
                              onCommit={(big) =>
                                props.onUpdate((curr) =>
                                  curr.type === "cover"
                                    ? {
                                        ...curr,
                                        lines: (curr.lines ?? []).map((l, i) =>
                                          i === idx ? { ...l, big } : l,
                                        ),
                                      }
                                    : curr,
                                )
                              }
                            />
                          </div>
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs mt-5 shrink-0"
                            aria-label={`Remove cover line ${idx + 1}`}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (curr.type !== "cover") return curr
                                const next = (curr.lines ?? []).filter(
                                  (_, i) => i !== idx,
                                )
                                return {
                                  ...curr,
                                  lines: next.length > 0 ? next : undefined,
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                        <OptionalTextField
                          label="Small line"
                          value={line().small}
                          placeholder="Optional supporting line"
                          onCommit={(small) =>
                            props.onUpdate((curr) =>
                              curr.type === "cover"
                                ? {
                                    ...curr,
                                    lines: (curr.lines ?? []).map((l, i) =>
                                      i === idx ? { ...l, small } : l,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "contents":
        return (
          <Show when={props.page.type === "contents" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Heading"
                  value={page().title}
                  placeholder="In this issue"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "contents" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Intro"
                  value={page().intro}
                  placeholder="Opening note for the issue contents"
                  rows={3}
                  onCommit={(intro) =>
                    props.onUpdate((curr) =>
                      curr.type === "contents" ? { ...curr, intro } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "story":
        return (
          <Show when={props.page.type === "story" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Story"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <RequiredTextField
                  label="Title"
                  value={page().title}
                  placeholder="Story title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Standfirst"
                  value={page().standfirst}
                  placeholder="Italic subheading below the title"
                  onCommit={(standfirst) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, standfirst } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Byline"
                  value={page().byline}
                  placeholder="Words & photographs by …"
                  onCommit={(byline) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, byline } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Opening Lead"
                  value={page().lead}
                  placeholder="Bold small-caps opening phrase"
                  inputClass="font-semibold uppercase tracking-wide"
                  onCommit={(lead) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, lead } : curr,
                    )
                  }
                />
                <SelectField
                  label="Text Columns"
                  value={String(page().columns ?? 2) === "1" ? "1" : "2"}
                  options={STORY_COLUMNS_OPTIONS}
                  onChange={(val) => {
                    const found = STORY_COLUMNS_OPTIONS.find(
                      (o) => o.value === val,
                    )
                    if (!found) return
                    props.onUpdate((curr) =>
                      curr.type === "story"
                        ? { ...curr, columns: found.num }
                        : curr,
                    )
                  }}
                />
                <RequiredTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Separate paragraphs with a blank line…"
                  rows={4}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "story" ? { ...curr, body } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "spread":
        return (
          <Show when={props.page.type === "spread" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional spread title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "spread" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Page Caption"
                  value={page().caption}
                  placeholder="Overrides photo caption"
                  onCommit={(caption) =>
                    props.onUpdate((curr) =>
                      curr.type === "spread" ? { ...curr, caption } : curr,
                    )
                  }
                />
                <SelectField
                  label="Caption Position"
                  value={page().captionAt ?? "left"}
                  options={SPREAD_CAPTION_SIDE_OPTIONS}
                  onChange={(captionAt) =>
                    props.onUpdate((curr) =>
                      curr.type === "spread" ? { ...curr, captionAt } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "full-bleed":
        return (
          <Show when={props.page.type === "full-bleed" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional overlay title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "full-bleed" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Page Caption"
                  value={page().caption}
                  placeholder="Overrides photo caption"
                  onCommit={(caption) =>
                    props.onUpdate((curr) =>
                      curr.type === "full-bleed" ? { ...curr, caption } : curr,
                    )
                  }
                />
                <SelectField
                  label="Caption Position"
                  value={page().captionAt ?? "bottom-left"}
                  options={CORNER_OPTIONS}
                  onChange={(captionAt) =>
                    props.onUpdate((curr) =>
                      curr.type === "full-bleed"
                        ? { ...curr, captionAt }
                        : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "opener":
        return (
          <Show when={props.page.type === "opener" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Chapter Number"
                  value={page().number}
                  placeholder="02"
                  onCommit={(number) =>
                    props.onUpdate((curr) =>
                      curr.type === "opener" ? { ...curr, number } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Chapter kicker"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "opener" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <RequiredTextField
                  label="Title"
                  value={page().title}
                  placeholder="Chapter title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "opener" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Subtitle"
                  value={page().sub}
                  placeholder="Italic deck below title"
                  onCommit={(sub) =>
                    props.onUpdate((curr) =>
                      curr.type === "opener" ? { ...curr, sub } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "hero":
        return (
          <Show when={props.page.type === "hero" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional section title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "hero" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Optional accompanying note"
                  rows={3}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "hero" ? { ...curr, body } : curr,
                    )
                  }
                />
                <SelectField
                  label="Hero Position"
                  value={page().heroAt ?? "top"}
                  options={HERO_POSITION_OPTIONS}
                  onChange={(heroAt) =>
                    props.onUpdate((curr) =>
                      curr.type === "hero" ? { ...curr, heroAt } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "hero-side":
        return (
          <Show when={props.page.type === "hero-side" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional section title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "hero-side" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Optional accompanying note"
                  rows={3}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "hero-side" ? { ...curr, body } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "duo":
        return (
          <Show when={props.page.type === "duo" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional duo title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "duo" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Optional duo commentary"
                  rows={3}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "duo" ? { ...curr, body } : curr,
                    )
                  }
                />
                <CheckboxField
                  label="Flip Mirror"
                  checked={Boolean(page().flip)}
                  onChange={(flip) =>
                    props.onUpdate((curr) =>
                      curr.type === "duo"
                        ? { ...curr, flip: flip || undefined }
                        : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "framed":
        return (
          <Show when={props.page.type === "framed" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Optional plate kicker"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "framed" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional plate title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "framed" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Page Caption"
                  value={page().caption}
                  placeholder="Caption below framed print"
                  onCommit={(caption) =>
                    props.onUpdate((curr) =>
                      curr.type === "framed" ? { ...curr, caption } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "photo-grid":
        return (
          <Show when={props.page.type === "photo-grid" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Optional grid kicker"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "photo-grid" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Optional grid title"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "photo-grid" ? { ...curr, title } : curr,
                    )
                  }
                />
                <SelectField
                  label="Columns"
                  value={String(page().cols ?? 2) === "3" ? "3" : "2"}
                  options={GRID_COLUMNS_OPTIONS}
                  onChange={(val) => {
                    const found = GRID_COLUMNS_OPTIONS.find(
                      (o) => o.value === val,
                    )
                    if (!found) return
                    props.onUpdate((curr) =>
                      curr.type === "photo-grid"
                        ? { ...curr, cols: found.num }
                        : curr,
                    )
                  }}
                />
              </div>
            )}
          </Show>
        )

      case "field-notes":
        return (
          <Show when={props.page.type === "field-notes" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Observations"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "field-notes" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Field notes"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "field-notes" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Intro"
                  value={page().intro}
                  placeholder="Brief intro beside the title"
                  rows={2}
                  onCommit={(intro) =>
                    props.onUpdate((curr) =>
                      curr.type === "field-notes" ? { ...curr, intro } : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Notes ({page().items.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "field-notes") return curr
                          const nextNum = curr.items.length + 1
                          return {
                            ...curr,
                            items: [
                              ...curr.items,
                              {
                                photo: createPlaceholderPhoto(
                                  `Note ${nextNum} photo`,
                                  "landscape",
                                ),
                                title: `Note ${nextNum}`,
                                text: "Observed along the route.",
                              },
                            ],
                          }
                        })
                      }
                    >
                      + Add Note
                    </button>
                  </div>
                  <Index each={page().items}>
                    {(item, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="flex items-center justify-between gap-2">
                          <span class="font-mono text-[11px] text-ink-muted">
                            Note #{idx + 1}
                          </span>
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-0.5 !px-2 text-xs"
                            aria-label={`Remove note ${idx + 1}`}
                            disabled={page().items.length <= 1}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (
                                  curr.type !== "field-notes" ||
                                  curr.items.length <= 1
                                ) {
                                  return curr
                                }
                                return {
                                  ...curr,
                                  items: curr.items.filter((_, i) => i !== idx),
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                        <OptionalTextField
                          label="Title"
                          value={item().title}
                          placeholder={`Note ${idx + 1}`}
                          onCommit={(title) =>
                            props.onUpdate((curr) =>
                              curr.type === "field-notes"
                                ? {
                                    ...curr,
                                    items: curr.items.map((it, i) =>
                                      i === idx ? { ...it, title } : it,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                        <RequiredTextareaField
                          label="Text"
                          value={item().text}
                          placeholder="Field observation"
                          rows={2}
                          onCommit={(text) =>
                            props.onUpdate((curr) =>
                              curr.type === "field-notes"
                                ? {
                                    ...curr,
                                    items: curr.items.map((it, i) =>
                                      i === idx ? { ...it, text } : it,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "best-worst":
        return (
          <Show when={props.page.type === "best-worst" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Two of us, one trip"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "best-worst" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="The best & the worst"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "best-worst" ? { ...curr, title } : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      People ({page().people.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "best-worst") return curr
                          return {
                            ...curr,
                            people: [
                              ...curr.people,
                              {
                                name: `Traveler ${curr.people.length + 1}`,
                                best: "Highlight of the trip",
                                worst: "Toughest moment",
                              },
                            ],
                          }
                        })
                      }
                    >
                      + Add Person
                    </button>
                  </div>
                  <Index each={page().people}>
                    {(person, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="flex items-start justify-between gap-1.5">
                          <div class="flex-1 min-w-0">
                            <RequiredTextField
                              label="Name"
                              value={person().name}
                              placeholder="Traveler name"
                              onCommit={(name) =>
                                props.onUpdate((curr) =>
                                  curr.type === "best-worst"
                                    ? {
                                        ...curr,
                                        people: curr.people.map((p, i) =>
                                          i === idx ? { ...p, name } : p,
                                        ),
                                      }
                                    : curr,
                                )
                              }
                            />
                          </div>
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs mt-5 shrink-0"
                            aria-label={`Remove person ${idx + 1}`}
                            disabled={page().people.length <= 1}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (
                                  curr.type !== "best-worst" ||
                                  curr.people.length <= 1
                                ) {
                                  return curr
                                }
                                return {
                                  ...curr,
                                  people: curr.people.filter(
                                    (_, i) => i !== idx,
                                  ),
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                        <RequiredTextareaField
                          label="Best"
                          value={person().best}
                          placeholder="Best moment"
                          rows={2}
                          onCommit={(best) =>
                            props.onUpdate((curr) =>
                              curr.type === "best-worst"
                                ? {
                                    ...curr,
                                    people: curr.people.map((p, i) =>
                                      i === idx ? { ...p, best } : p,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                        <RequiredTextareaField
                          label="Worst"
                          value={person().worst}
                          placeholder="Worst moment"
                          rows={2}
                          onCommit={(worst) =>
                            props.onUpdate((curr) =>
                              curr.type === "best-worst"
                                ? {
                                    ...curr,
                                    people: curr.people.map((p, i) =>
                                      i === idx ? { ...p, worst } : p,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "loved":
        return (
          <Show when={props.page.type === "loved" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Optional kicker"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "loved" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="Things we loved"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "loved" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Intro"
                  value={page().intro}
                  placeholder="Optional short intro"
                  rows={2}
                  onCommit={(intro) =>
                    props.onUpdate((curr) =>
                      curr.type === "loved" ? { ...curr, intro } : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Loved Items ({page().items.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "loved") return curr
                          const nextNum = curr.items.length + 1
                          return {
                            ...curr,
                            items: [
                              ...curr.items,
                              {
                                photo: createPlaceholderPhoto(
                                  `Favorite ${nextNum} photo`,
                                  "square",
                                ),
                                name: `Favorite ${nextNum}`,
                              },
                            ],
                          }
                        })
                      }
                    >
                      + Add Item
                    </button>
                  </div>
                  <Index each={page().items}>
                    {(item, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="flex items-start justify-between gap-1.5">
                          <div class="flex-1 min-w-0">
                            <RequiredTextField
                              label={`#${idx + 1} Name`}
                              value={item().name}
                              placeholder="Dish, place, or detail"
                              onCommit={(name) =>
                                props.onUpdate((curr) =>
                                  curr.type === "loved"
                                    ? {
                                        ...curr,
                                        items: curr.items.map((it, i) =>
                                          i === idx ? { ...it, name } : it,
                                        ),
                                      }
                                    : curr,
                                )
                              }
                            />
                          </div>
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs mt-5 shrink-0"
                            aria-label={`Remove loved item ${idx + 1}`}
                            disabled={page().items.length <= 1}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (
                                  curr.type !== "loved" ||
                                  curr.items.length <= 1
                                ) {
                                  return curr
                                }
                                return {
                                  ...curr,
                                  items: curr.items.filter((_, i) => i !== idx),
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                        <OptionalTextField
                          label="One-line note"
                          value={item().note}
                          placeholder="Why it stood out"
                          onCommit={(note) =>
                            props.onUpdate((curr) =>
                              curr.type === "loved"
                                ? {
                                    ...curr,
                                    items: curr.items.map((it, i) =>
                                      i === idx ? { ...it, note } : it,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "glance":
        return (
          <Show when={props.page.type === "glance" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="The trip at a glance"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "glance" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Route summary"
                  value={page().route}
                  placeholder="Lisbon → Sintra → Porto"
                  onCommit={(route) =>
                    props.onUpdate((curr) =>
                      curr.type === "glance" ? { ...curr, route } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Optional summary paragraph"
                  rows={2}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "glance" ? { ...curr, body } : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Facts ({page().facts.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "glance") return curr
                          return {
                            ...curr,
                            facts: [
                              ...curr.facts,
                              { value: "1", label: "highlight" },
                            ],
                          }
                        })
                      }
                    >
                      + Add Fact
                    </button>
                  </div>
                  <Index each={page().facts}>
                    {(fact, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="grid grid-cols-[0.8fr_1.2fr_auto] gap-1.5 items-end">
                          <RequiredTextField
                            label="Value"
                            value={fact().value}
                            placeholder="11"
                            onCommit={(value) =>
                              props.onUpdate((curr) =>
                                curr.type === "glance"
                                  ? {
                                      ...curr,
                                      facts: curr.facts.map((f, i) =>
                                        i === idx ? { ...f, value } : f,
                                      ),
                                    }
                                  : curr,
                              )
                            }
                          />
                          <RequiredTextField
                            label="Label"
                            value={fact().label}
                            placeholder="days"
                            onCommit={(label) =>
                              props.onUpdate((curr) =>
                                curr.type === "glance"
                                  ? {
                                      ...curr,
                                      facts: curr.facts.map((f, i) =>
                                        i === idx ? { ...f, label } : f,
                                      ),
                                    }
                                  : curr,
                              )
                            }
                          />
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs shrink-0"
                            aria-label={`Remove fact ${idx + 1}`}
                            disabled={page().facts.length <= 1}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (
                                  curr.type !== "glance" ||
                                  curr.facts.length <= 1
                                ) {
                                  return curr
                                }
                                return {
                                  ...curr,
                                  facts: curr.facts.filter((_, i) => i !== idx),
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "route":
        return (
          <Show when={props.page.type === "route" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Kicker"
                  value={page().kicker}
                  placeholder="Where we went"
                  onCommit={(kicker) =>
                    props.onUpdate((curr) =>
                      curr.type === "route" ? { ...curr, kicker } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="The route"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "route" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Body"
                  value={page().body}
                  placeholder="Optional route overview"
                  rows={2}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "route" ? { ...curr, body } : curr,
                    )
                  }
                />
                <SelectField
                  label="Timeline Style"
                  value={page().style ?? "auto"}
                  options={ROUTE_STYLE_OPTIONS}
                  onChange={(style) =>
                    props.onUpdate((curr) =>
                      curr.type === "route"
                        ? {
                            ...curr,
                            style: style === "auto" ? undefined : style,
                          }
                        : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Stops ({page().stops.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "route") return curr
                          return {
                            ...curr,
                            stops: [
                              ...curr.stops,
                              { place: `Stop ${curr.stops.length + 1}` },
                            ],
                          }
                        })
                      }
                    >
                      + Add Stop
                    </button>
                  </div>
                  <Index each={page().stops}>
                    {(stop, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="flex items-start justify-between gap-1.5">
                          <div class="flex-1 min-w-0">
                            <RequiredTextField
                              label="Place"
                              value={stop().place}
                              placeholder="City or region"
                              onCommit={(place) =>
                                props.onUpdate((curr) =>
                                  curr.type === "route"
                                    ? {
                                        ...curr,
                                        stops: curr.stops.map((s, i) =>
                                          i === idx ? { ...s, place } : s,
                                        ),
                                      }
                                    : curr,
                                )
                              }
                            />
                          </div>
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs mt-5 shrink-0"
                            aria-label={`Remove stop ${idx + 1}`}
                            disabled={page().stops.length <= 1}
                            onClick={() =>
                              props.onUpdate((curr) => {
                                if (
                                  curr.type !== "route" ||
                                  curr.stops.length <= 1
                                ) {
                                  return curr
                                }
                                return {
                                  ...curr,
                                  stops: curr.stops.filter((_, i) => i !== idx),
                                }
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                        <OptionalTextField
                          label="When"
                          value={stop().when}
                          placeholder="Days 1–4"
                          onCommit={(when) =>
                            props.onUpdate((curr) =>
                              curr.type === "route"
                                ? {
                                    ...curr,
                                    stops: curr.stops.map((s, i) =>
                                      i === idx ? { ...s, when } : s,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                        <OptionalTextField
                          label="Note"
                          value={stop().note}
                          placeholder="Short stop note"
                          onCommit={(note) =>
                            props.onUpdate((curr) =>
                              curr.type === "route"
                                ? {
                                    ...curr,
                                    stops: curr.stops.map((s, i) =>
                                      i === idx ? { ...s, note } : s,
                                    ),
                                  }
                                : curr,
                            )
                          }
                        />
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "quote":
        return (
          <Show when={props.page.type === "quote" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <RequiredTextareaField
                  label="Quote"
                  value={page().body}
                  placeholder="Pull quote text"
                  rows={3}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "quote" ? { ...curr, body } : curr,
                    )
                  }
                />
                <OptionalTextField
                  label="Attribution"
                  value={page().by}
                  placeholder="Who said it"
                  onCommit={(by) =>
                    props.onUpdate((curr) =>
                      curr.type === "quote" ? { ...curr, by } : curr,
                    )
                  }
                />
              </div>
            )}
          </Show>
        )

      case "colophon":
        return (
          <Show when={props.page.type === "colophon" ? props.page : null}>
            {(page) => (
              <div class="space-y-2.5">
                <OptionalTextField
                  label="Title"
                  value={page().title}
                  placeholder="About this issue"
                  onCommit={(title) =>
                    props.onUpdate((curr) =>
                      curr.type === "colophon" ? { ...curr, title } : curr,
                    )
                  }
                />
                <OptionalTextareaField
                  label="Closing Note"
                  value={page().body}
                  placeholder="Closing colophon paragraph"
                  rows={3}
                  onCommit={(body) =>
                    props.onUpdate((curr) =>
                      curr.type === "colophon" ? { ...curr, body } : curr,
                    )
                  }
                />
                <div class="space-y-2 pt-1">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      Credits ({page().credits.length})
                    </span>
                    <button
                      type="button"
                      class="studio-btn !min-block-size-0 !py-1 !px-2 text-[11px]"
                      onClick={() =>
                        props.onUpdate((curr) => {
                          if (curr.type !== "colophon") return curr
                          return {
                            ...curr,
                            credits: [
                              ...curr.credits,
                              { label: "Credit", value: "Name" },
                            ],
                          }
                        })
                      }
                    >
                      + Add Credit
                    </button>
                  </div>
                  <Index each={page().credits}>
                    {(credit, idx) => (
                      <div class="p-2 rounded border border-border bg-bg space-y-1.5">
                        <div class="grid grid-cols-[1fr_1.2fr_auto] gap-1.5 items-end">
                          <RequiredTextField
                            label="Label"
                            value={credit().label}
                            placeholder="Photography"
                            onCommit={(label) =>
                              props.onUpdate((curr) =>
                                curr.type === "colophon"
                                  ? {
                                      ...curr,
                                      credits: curr.credits.map((c, i) =>
                                        i === idx ? { ...c, label } : c,
                                      ),
                                    }
                                  : curr,
                              )
                            }
                          />
                          <RequiredTextField
                            label="Value"
                            value={credit().value}
                            placeholder="Anuj Gautam"
                            onCommit={(value) =>
                              props.onUpdate((curr) =>
                                curr.type === "colophon"
                                  ? {
                                      ...curr,
                                      credits: curr.credits.map((c, i) =>
                                        i === idx ? { ...c, value } : c,
                                      ),
                                    }
                                  : curr,
                              )
                            }
                          />
                          <button
                            type="button"
                            class="studio-btn !min-block-size-0 !py-1 !px-2 text-xs shrink-0"
                            aria-label={`Remove credit ${idx + 1}`}
                            onClick={() =>
                              props.onUpdate((curr) =>
                                curr.type === "colophon"
                                  ? {
                                      ...curr,
                                      credits: curr.credits.filter(
                                        (_, i) => i !== idx,
                                      ),
                                    }
                                  : curr,
                              )
                            }
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    )}
                  </Index>
                </div>
              </div>
            )}
          </Show>
        )

      case "back-cover":
        return (
          <Show when={props.page.type === "back-cover" ? props.page : null}>
            {(page) => (
              <OptionalTextField
                label="Sign-off line"
                value={page().body}
                placeholder="Until the next departure."
                onCommit={(body) =>
                  props.onUpdate((curr) =>
                    curr.type === "back-cover" ? { ...curr, body } : curr,
                  )
                }
              />
            )}
          </Show>
        )

      case "mosaic":
        return (
          <Show when={props.page.type === "mosaic" ? props.page : null}>
            {(page) => (
              <CheckboxField
                label="Flip Mirror"
                checked={Boolean(page().flip)}
                onChange={(flip) =>
                  props.onUpdate((curr) =>
                    curr.type === "mosaic"
                      ? { ...curr, flip: flip || undefined }
                      : curr,
                  )
                }
              />
            )}
          </Show>
        )

      case "tiles":
        return (
          <Show when={props.page.type === "tiles" ? props.page : null}>
            {(page) => (
              <SelectField
                label="Columns"
                value={String(page().cols ?? 2) === "3" ? "3" : "2"}
                options={GRID_COLUMNS_OPTIONS}
                onChange={(val) => {
                  const found = GRID_COLUMNS_OPTIONS.find(
                    (o) => o.value === val,
                  )
                  if (!found) return
                  props.onUpdate((curr) =>
                    curr.type === "tiles" ? { ...curr, cols: found.num } : curr,
                  )
                }}
              />
            )}
          </Show>
        )

      case "inset":
        return (
          <Show when={props.page.type === "inset" ? props.page : null}>
            {(page) => (
              <SelectField
                label="Inset Corner"
                value={page().at ?? "bottom-right"}
                options={CORNER_OPTIONS}
                onChange={(at) =>
                  props.onUpdate((curr) =>
                    curr.type === "inset" ? { ...curr, at } : curr,
                  )
                }
              />
            )}
          </Show>
        )

      case "bordered":
        return (
          <Show when={props.page.type === "bordered" ? props.page : null}>
            {(page) => (
              <CheckboxField
                label="Dark gallery mat"
                checked={Boolean(page().dark)}
                onChange={(dark) =>
                  props.onUpdate((curr) =>
                    curr.type === "bordered"
                      ? { ...curr, dark: dark || undefined }
                      : curr,
                  )
                }
              />
            )}
          </Show>
        )

      case "pair":
        return (
          <Show when={props.page.type === "pair" ? props.page : null}>
            {(page) => (
              <CheckboxField
                label="Stagger vertical offset"
                checked={Boolean(page().stagger)}
                onChange={(stagger) =>
                  props.onUpdate((curr) =>
                    curr.type === "pair"
                      ? { ...curr, stagger: stagger || undefined }
                      : curr,
                  )
                }
              />
            )}
          </Show>
        )

      case "strips":
      case "bands":
      case "scrapbook":
      case "justified":
        return (
          <p class="font-mono text-[11px] text-ink-muted">
            Picture-only page — edit photos &amp; captions below{photoHintSuffix()}.
          </p>
        )

      case "blank":
        return (
          <p class="font-mono text-[11px] text-ink-muted">
            Blank spacer page
          </p>
        )

      default:
        return assertNever(
          type,
          "Unhandled MagazinePageType in PageContentEditor",
        )
    }
  }

  return <div class="space-y-2.5">{renderFieldsForType(pageType())}</div>
}
