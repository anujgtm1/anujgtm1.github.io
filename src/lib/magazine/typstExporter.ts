import type {
  CornerPosition,
  MagazineIssue,
  MagazinePage,
  MagazinePhoto,
  MagazineThemeSpec,
} from "../../types/magazine.ts"
import { assertNever } from "./layouts.ts"

export type TypstExportOptions = {
  readonly photoPathMap?: Readonly<Record<string, string>>
}

export function escapeTypstString(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\r", "")
    .replaceAll("\n", "\\n")
    .replaceAll("\t", "\\t")
}

export function escapeTypstContent(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("#", "\\#")
    .replaceAll("$", "\\$")
    .replaceAll("@", "\\@")
    .replaceAll("<", "\\<")
    .replaceAll(">", "\\>")
    .replaceAll("[", "\\[")
    .replaceAll("]", "\\]")
    .replaceAll("*", "\\*")
    .replaceAll("_", "\\_")
    .replaceAll("`", "\\`")
}

function typstStr(value: string): string {
  return `"${escapeTypstString(value)}"`
}

function typstContent(value: string): string {
  return `[${escapeTypstContent(value)}]`
}

function formatTuple(items: readonly string[]): string {
  if (items.length === 0) return "()"
  if (items.length === 1) return `(${items[0]},)`
  return `(${items.join(", ")})`
}

function formatCorner(corner: CornerPosition): string {
  switch (corner) {
    case "top-left":
      return "top + left"
    case "top-right":
      return "top + right"
    case "bottom-left":
      return "bottom + left"
    case "bottom-right":
      return "bottom + right"
    default:
      return assertNever(corner, "Unhandled CornerPosition")
  }
}

export function formatTypstPhoto(
  photo: MagazinePhoto,
  photoPathMap?: Readonly<Record<string, string>>,
): string {
  if (photo.isPlaceholder === true || photo.src.trim().length === 0) {
    return "none"
  }
  const resolvedSrc = photoPathMap?.[photo.src] ?? photo.src
  if (resolvedSrc.trim().length === 0) {
    return "none"
  }
  const args: string[] = [typstStr(resolvedSrc)]

  const hasCaption = photo.caption !== undefined
  const hasX = photo.x !== undefined
  const hasY = photo.y !== undefined

  if (!hasCaption && !hasX && !hasY) {
    return typstStr(resolvedSrc)
  }

  if (photo.caption !== undefined) {
    args.push(`caption: ${typstContent(photo.caption)}`)
  }
  if (photo.x !== undefined) {
    args.push(`x: ${Math.round(photo.x)}%`)
  }
  if (photo.y !== undefined) {
    args.push(`y: ${Math.round(photo.y)}%`)
  }

  return `ph(${args.join(", ")})`
}

function formatTypstTheme(theme: MagazineThemeSpec): string {
  switch (theme.kind) {
    case "named": {
      const override = theme.accentOverride?.trim()
      if (override) {
        return `themes.${theme.name} + (accent: ${typstStr(override)})`
      }
      return `themes.${theme.name}`
    }
    case "custom":
      return `(accent: ${typstStr(theme.colors.accent)}, ink: ${typstStr(theme.colors.ink)}, paper: ${typstStr(theme.colors.paper)}, muted: ${typstStr(theme.colors.muted)})`
    default:
      return assertNever(theme, "Unhandled MagazineThemeSpec")
  }
}

function exportPageToTypst(
  page: MagazinePage,
  photoPathMap?: Readonly<Record<string, string>>,
): string {
  const ph = (photo: MagazinePhoto): string =>
    formatTypstPhoto(photo, photoPathMap)

  switch (page.type) {
    case "cover": {
      const args: string[] = [ph(page.photo)]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.tagline !== undefined) {
        args.push(`tagline: ${typstContent(page.tagline)}`)
      }
      if (page.lines && page.lines.length > 0) {
        const linesTuple = formatTuple(
          page.lines.map((line) =>
            line.small !== undefined
              ? `(${typstContent(line.big)}, ${typstContent(line.small)})`
              : `(${typstContent(line.big)},)`,
          ),
        )
        args.push(`lines: ${linesTuple}`)
      }
      if (page.titleSize !== undefined) {
        args.push(`title-size: ${page.titleSize}pt`)
      }
      if (page.darkText !== undefined) {
        args.push(`dark-text: ${page.darkText ? "true" : "false"}`)
      }
      return `#cover(${args.join(", ")})`
    }

    case "contents": {
      const entriesArg =
        page.entries === undefined || page.entries === "auto"
          ? "auto"
          : formatTuple(
              page.entries.map((entry) => {
                const fields = [
                  `page: ${entry.page}`,
                  `title: ${typstContent(entry.title)}`,
                ]
                if (entry.note !== undefined) {
                  fields.push(`note: ${typstContent(entry.note)}`)
                }
                return `(${fields.join(", ")})`
              }),
            )
      const args: string[] = [entriesArg]
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.intro !== undefined) args.push(`intro: ${typstContent(page.intro)}`)
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      return `#contents(${args.join(", ")})`
    }

    case "story": {
      const args: string[] = [typstContent(page.title)]
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.standfirst !== undefined) {
        args.push(`standfirst: ${typstContent(page.standfirst)}`)
      }
      if (page.byline !== undefined) {
        args.push(`byline: ${typstContent(page.byline)}`)
      }
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.photoSize !== undefined) {
        args.push(`photo-size: ${page.photoSize}%`)
      }
      if (page.columns !== undefined) args.push(`columns: ${page.columns}`)
      if (page.toc === false) args.push("toc: none")

      const bodyContent = page.lead
        ? `[#lead${typstContent(page.lead)} ${escapeTypstContent(page.body)}]`
        : typstContent(page.body)
      return `#story(${args.join(", ")})${bodyContent}`
    }

    case "spread": {
      const args: string[] = [ph(page.photo)]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.caption !== undefined) {
        args.push(`caption: ${typstContent(page.caption)}`)
      }
      if (page.captionAt !== undefined) {
        args.push(`caption-at: ${page.captionAt}`)
      }
      return `#spread(${args.join(", ")})`
    }

    case "full-bleed": {
      const args: string[] = [ph(page.photo)]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.caption !== undefined) {
        args.push(`caption: ${typstContent(page.caption)}`)
      }
      if (page.captionAt !== undefined) {
        args.push(`caption-at: ${formatCorner(page.captionAt)}`)
      }
      return `#full-bleed(${args.join(", ")})`
    }

    case "opener": {
      const args: string[] = [ph(page.photo), typstContent(page.title)]
      if (page.number !== undefined) args.push(`number: ${typstStr(page.number)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.sub !== undefined) args.push(`sub: ${typstContent(page.sub)}`)
      if (page.toc === false) args.push("toc: none")
      return `#opener(${args.join(", ")})`
    }

    case "hero": {
      const args: string[] = [
        ph(page.main),
        `photos: ${formatTuple(page.photos.map(ph))}`,
      ]
      if (page.heroAt !== undefined) args.push(`hero-at: ${page.heroAt}`)
      if (page.size !== undefined) args.push(`size: ${page.size}%`)
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      return `#hero(${args.join(", ")})`
    }

    case "hero-side": {
      const args: string[] = [
        ph(page.main),
        `photos: ${formatTuple(page.photos.map(ph))}`,
      ]
      if (page.width !== undefined) args.push(`width: ${page.width}`)
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      return `#hero-side(${args.join(", ")})`
    }

    case "mosaic": {
      const args: string[] = [formatTuple(page.photos.map(ph))]
      if (page.flip !== undefined) {
        args.push(`flip: ${page.flip ? "true" : "false"}`)
      }
      return `#mosaic(${args.join(", ")})`
    }

    case "photo-grid": {
      const args: string[] = [formatTuple(page.photos.map(ph))]
      if (page.cols !== undefined) args.push(`cols: ${page.cols}`)
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      return `#photo-grid(${args.join(", ")})`
    }

    case "framed": {
      const args: string[] = [ph(page.photo)]
      if (page.caption !== undefined) {
        args.push(`caption: ${typstContent(page.caption)}`)
      }
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.scale !== undefined) args.push(`scale: ${page.scale}%`)
      return `#framed(${args.join(", ")})`
    }

    case "duo": {
      const args: string[] = [ph(page.first), ph(page.second)]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      if (page.flip !== undefined) {
        args.push(`flip: ${page.flip ? "true" : "false"}`)
      }
      return `#duo(${args.join(", ")})`
    }

    case "field-notes": {
      const itemsTuple = formatTuple(
        page.items.map((item) => {
          const fields = [`photo: ${ph(item.photo)}`]
          if (item.title !== undefined) {
            fields.push(`title: ${typstContent(item.title)}`)
          }
          fields.push(`text: ${typstContent(item.text)}`)
          return `(${fields.join(", ")})`
        }),
      )
      const args: string[] = [itemsTuple]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.intro !== undefined) args.push(`intro: ${typstContent(page.intro)}`)
      if (page.toc === false) args.push("toc: none")
      return `#field-notes(${args.join(", ")})`
    }

    case "best-worst": {
      const peopleTuple = formatTuple(
        page.people.map((person) => {
          const fields = [`name: ${typstContent(person.name)}`]
          if (person.photo) fields.push(`photo: ${ph(person.photo)}`)
          fields.push(`best: ${typstContent(person.best)}`)
          fields.push(`worst: ${typstContent(person.worst)}`)
          return `(${fields.join(", ")})`
        }),
      )
      const args: string[] = [peopleTuple]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.toc === false) args.push("toc: none")
      return `#best-worst(${args.join(", ")})`
    }

    case "loved": {
      const itemsTuple = formatTuple(
        page.items.map((item) => {
          const fields = [
            `photo: ${ph(item.photo)}`,
            `name: ${typstContent(item.name)}`,
          ]
          if (item.note !== undefined) {
            fields.push(`note: ${typstContent(item.note)}`)
          }
          return `(${fields.join(", ")})`
        }),
      )
      const args: string[] = [itemsTuple]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.intro !== undefined) args.push(`intro: ${typstContent(page.intro)}`)
      if (page.toc === false) args.push("toc: none")
      return `#loved(${args.join(", ")})`
    }

    case "glance": {
      const factsTuple = formatTuple(
        page.facts.map(
          (fact) => `(${typstStr(fact.value)}, ${typstContent(fact.label)})`,
        ),
      )
      const args: string[] = [factsTuple]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.route !== undefined) args.push(`route: ${typstContent(page.route)}`)
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      if (page.toc === false) args.push("toc: none")
      return `#glance(${args.join(", ")})`
    }

    case "route": {
      const stopsTuple = formatTuple(
        page.stops.map((stop) => {
          const fields = [`place: ${typstContent(stop.place)}`]
          if (stop.when !== undefined) {
            fields.push(`when: ${typstContent(stop.when)}`)
          }
          if (stop.note !== undefined) {
            fields.push(`note: ${typstContent(stop.note)}`)
          }
          return `(${fields.join(", ")})`
        }),
      )
      const args: string[] = [stopsTuple]
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      if (page.kicker !== undefined) {
        args.push(`kicker: ${typstContent(page.kicker)}`)
      }
      if (page.map) args.push(`map: ${ph(page.map)}`)
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      if (page.style !== undefined && page.style !== "auto") {
        args.push(`style: ${typstStr(page.style)}`)
      }
      if (page.toc === false) args.push("toc: none")
      return `#route(${args.join(", ")})`
    }

    case "quote": {
      const args: string[] = [typstContent(page.body)]
      if (page.by !== undefined) args.push(`by: ${typstContent(page.by)}`)
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.fill !== undefined) args.push(`fill: rgb(${typstStr(page.fill)})`)
      return `#quote(${args.join(", ")})`
    }

    case "colophon": {
      const creditsTuple = formatTuple(
        page.credits.map(
          (c) => `(${typstContent(c.label)}, ${typstContent(c.value)})`,
        ),
      )
      const args: string[] = [`credits: ${creditsTuple}`]
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      if (page.photo) args.push(`photo: ${ph(page.photo)}`)
      if (page.title !== undefined) args.push(`title: ${typstContent(page.title)}`)
      return `#colophon(${args.join(", ")})`
    }

    case "back-cover": {
      const args: string[] = [ph(page.photo)]
      if (page.body !== undefined) args.push(`body: ${typstContent(page.body)}`)
      return `#back-cover(${args.join(", ")})`
    }

    case "blank":
      return "#blank()"

    case "strips":
      return `#strips(${formatTuple(page.photos.map(ph))})`

    case "bands": {
      const args: string[] = [formatTuple(page.photos.map(ph))]
      if (page.sizes && page.sizes.length > 0) {
        args.push(`sizes: ${formatTuple(page.sizes.map(String))}`)
      }
      return `#bands(${args.join(", ")})`
    }

    case "tiles": {
      const args: string[] = [formatTuple(page.photos.map(ph))]
      if (page.cols !== undefined) args.push(`cols: ${page.cols}`)
      return `#tiles(${args.join(", ")})`
    }

    case "inset": {
      const args: string[] = [ph(page.main), ph(page.small)]
      if (page.at !== undefined) args.push(`at: ${formatCorner(page.at)}`)
      if (page.size !== undefined) args.push(`size: ${page.size}%`)
      return `#inset(${args.join(", ")})`
    }

    case "bordered": {
      const args: string[] = [ph(page.photo)]
      if (page.dark !== undefined) {
        args.push(`dark: ${page.dark ? "true" : "false"}`)
      }
      return `#bordered(${args.join(", ")})`
    }

    case "pair": {
      const args: string[] = [ph(page.first), ph(page.second)]
      if (page.stagger !== undefined) {
        args.push(`stagger: ${page.stagger ? "true" : "false"}`)
      }
      return `#pair(${args.join(", ")})`
    }

    case "scrapbook":
      return `#scrapbook(${formatTuple(page.photos.map(ph))})`

    case "justified": {
      const args: string[] = [formatTuple(page.photos.map(ph))]
      if (page.rows && page.rows.length > 0) {
        args.push(`rows: ${formatTuple(page.rows.map(String))}`)
      }
      return `#justified(${args.join(", ")})`
    }

    default:
      return assertNever(page, "Unhandled MagazinePage type in exportPageToTypst")
  }
}

export function exportIssueToTypst(
  issue: MagazineIssue,
  options?: TypstExportOptions,
): string {
  const header = [
    `#import "magazine.typ": *`,
    "",
    `#show: magazine.with(`,
    `  title: ${typstStr(issue.magazineTitle)},`,
    `  issue: ${typstStr(issue.issue)},`,
    `  date: ${typstStr(issue.date)},`,
    `  theme: ${formatTypstTheme(issue.theme)},`,
    `)`,
  ].join("\n")

  const body = issue.pages
    .map((page) => exportPageToTypst(page, options?.photoPathMap))
    .join("\n")

  return body ? `${header}\n\n${body}\n` : `${header}\n`
}
