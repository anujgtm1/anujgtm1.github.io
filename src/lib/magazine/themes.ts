import type {
  MagazineThemeColors,
  MagazineThemeName,
  MagazineThemeSpec,
} from "../../types/magazine.ts"
import { assertNever } from "../assertNever.ts"

export type MagazineThemeDefinition = {
  readonly name: MagazineThemeName
  readonly label: string
  readonly colors: MagazineThemeColors
  readonly isDark: boolean
}

export type ResolvedMagazineTheme = {
  readonly name: MagazineThemeName | "custom"
  readonly colors: MagazineThemeColors
  readonly isDark: boolean
  readonly light: MagazineThemeColors
  readonly dark: MagazineThemeColors
  readonly cssVars: Readonly<Record<string, string>>
}

export const MAGAZINE_THEME_NAMES: readonly MagazineThemeName[] = [
  "terracotta",
  "ocean",
  "forest",
  "desert",
  "blossom",
  "nordic",
  "olive",
  "night",
  "mono",
] as const

export const MAGAZINE_THEMES: Readonly<
  Record<MagazineThemeName, MagazineThemeDefinition>
> = {
  terracotta: {
    name: "terracotta",
    label: "Terracotta",
    colors: {
      accent: "#b4532a",
      ink: "#1f1c1a",
      paper: "#fbf8f2",
      muted: "#857b70",
    },
    isDark: false,
  },
  ocean: {
    name: "ocean",
    label: "Ocean",
    colors: {
      accent: "#1f6f8b",
      ink: "#14212b",
      paper: "#f5f8f9",
      muted: "#6c818c",
    },
    isDark: false,
  },
  forest: {
    name: "forest",
    label: "Forest",
    colors: {
      accent: "#3f6b47",
      ink: "#1a211b",
      paper: "#f7f8f2",
      muted: "#77806e",
    },
    isDark: false,
  },
  desert: {
    name: "desert",
    label: "Desert",
    colors: {
      accent: "#c0793a",
      ink: "#2a1f17",
      paper: "#fbf4e8",
      muted: "#957f68",
    },
    isDark: false,
  },
  blossom: {
    name: "blossom",
    label: "Blossom",
    colors: {
      accent: "#bf5679",
      ink: "#2a1c22",
      paper: "#fdf7f6",
      muted: "#957d86",
    },
    isDark: false,
  },
  nordic: {
    name: "nordic",
    label: "Nordic",
    colors: {
      accent: "#4a6fa5",
      ink: "#1b1f27",
      paper: "#f6f6f4",
      muted: "#7b818b",
    },
    isDark: false,
  },
  olive: {
    name: "olive",
    label: "Olive",
    colors: {
      accent: "#7a7a32",
      ink: "#22221a",
      paper: "#f8f6ee",
      muted: "#85826c",
    },
    isDark: false,
  },
  night: {
    name: "night",
    label: "Night",
    colors: {
      accent: "#e0a458",
      ink: "#ece6dc",
      paper: "#1a1c21",
      muted: "#9a958c",
    },
    isDark: true,
  },
  mono: {
    name: "mono",
    label: "Monochrome",
    colors: {
      accent: "#222222",
      ink: "#111111",
      paper: "#ffffff",
      muted: "#888888",
    },
    isDark: false,
  },
} as const

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim())
}

function parseRgb(hex: string): readonly [number, number, number] | null {
  const trimmed = hex.trim()
  if (!HEX_COLOR_RE.test(trimmed)) return null
  const raw = trimmed.slice(1)
  if (raw.length === 3) {
    const r = Number.parseInt(`${raw.charAt(0)}${raw.charAt(0)}`, 16)
    const g = Number.parseInt(`${raw.charAt(1)}${raw.charAt(1)}`, 16)
    const b = Number.parseInt(`${raw.charAt(2)}${raw.charAt(2)}`, 16)
    return [r, g, b]
  }
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return [r, g, b]
}

function toHexChannel(value: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(value)))
  return clamped.toString(16).padStart(2, "0")
}

function mixHex(hexA: string, hexB: string, weightA: number): string {
  const rgbA = parseRgb(hexA)
  const rgbB = parseRgb(hexB)
  if (!rgbA || !rgbB) return hexA
  const w = Math.max(0, Math.min(1, weightA))
  const r = rgbA[0] * w + rgbB[0] * (1 - w)
  const g = rgbA[1] * w + rgbB[1] * (1 - w)
  const b = rgbA[2] * w + rgbB[2] * (1 - w)
  return `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`
}

function relativeLuminance(hex: string): number {
  const rgb = parseRgb(hex)
  if (!rgb) return 1
  const channels = rgb.map((c) => {
    const srgb = c / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function deriveDarkPalette(base: MagazineThemeColors): MagazineThemeColors {
  const darkPaper = mixHex("#161614", base.ink, 0.84)
  const darkInk = mixHex("#ece6dc", base.paper, 0.85)
  const darkMuted = mixHex("#9a958c", base.muted, 0.72)
  const accentLum = relativeLuminance(base.accent)
  const darkAccent =
    accentLum < 0.16 ? mixHex(base.accent, "#f4efe6", 0.45) : base.accent
  return {
    accent: darkAccent,
    ink: darkInk,
    paper: darkPaper,
    muted: darkMuted,
  }
}

function deriveLightPalette(base: MagazineThemeColors): MagazineThemeColors {
  const lightPaper = "#fbf8f2"
  const lightInk = "#1f1c1a"
  const lightMuted = "#7d7469"
  const accentLum = relativeLuminance(base.accent)
  const lightAccent =
    accentLum > 0.55 ? mixHex(base.accent, "#1f1c1a", 0.72) : base.accent
  return {
    accent: lightAccent,
    ink: lightInk,
    paper: lightPaper,
    muted: lightMuted,
  }
}

export function isMagazineThemeName(value: string): value is MagazineThemeName {
  return value in MAGAZINE_THEMES
}

export function resolveMagazineTheme(
  spec: MagazineThemeSpec,
): ResolvedMagazineTheme {
  let name: MagazineThemeName | "custom"
  let colors: MagazineThemeColors

  switch (spec.kind) {
    case "named": {
      const def = MAGAZINE_THEMES[spec.name]
      const override = spec.accentOverride?.trim()
      name = def.name
      colors =
        override && isValidHexColor(override)
          ? { ...def.colors, accent: override }
          : def.colors
      break
    }
    case "custom": {
      name = "custom"
      colors = spec.colors
      break
    }
    default:
      return assertNever(spec, "Unhandled MagazineThemeSpec kind")
  }

  const isDark = relativeLuminance(colors.paper) < 0.35
  const light = isDark ? deriveLightPalette(colors) : colors
  const dark = isDark ? colors : deriveDarkPalette(colors)

  const cssVars: Readonly<Record<string, string>> = {
    "--mag-accent": colors.accent,
    "--mag-ink": colors.ink,
    "--mag-paper": colors.paper,
    "--mag-muted": colors.muted,
    "--mag-light-accent": light.accent,
    "--mag-light-ink": light.ink,
    "--mag-light-paper": light.paper,
    "--mag-light-muted": light.muted,
    "--mag-dark-accent": dark.accent,
    "--mag-dark-ink": dark.ink,
    "--mag-dark-paper": dark.paper,
    "--mag-dark-muted": dark.muted,
  }

  return {
    name,
    colors,
    isDark,
    light,
    dark,
    cssVars,
  }
}
