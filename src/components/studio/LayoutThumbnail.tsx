import type { JSX } from "solid-js"
import type { MagazinePageType } from "../../types/magazine"
import { assertNever } from "../../lib/magazine"

type LayoutThumbnailProps = {
  readonly type: MagazinePageType
  readonly class?: string
}

type PhotoSlotProps = {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly rx?: number
  readonly tone?: "accent" | "atlas"
  readonly strokeWidth?: number
  readonly glyph?: boolean
}

function PhotoSlot(p: PhotoSlotProps): JSX.Element {
  const fill = p.tone === "atlas" ? "var(--atlas-soft)" : "var(--accent-soft)"
  const border =
    p.tone === "atlas"
      ? "color-mix(in oklab, var(--atlas) 50%, var(--border))"
      : "color-mix(in oklab, var(--accent) 48%, var(--border))"
  const glyphColor = p.tone === "atlas" ? "var(--atlas)" : "var(--accent)"
  const showGlyph = p.glyph ?? (p.w >= 14 && p.h >= 12)
  const cx = p.x + p.w / 2
  const cy = p.y + p.h / 2
  const mScale = Math.min(p.w * 0.26, p.h * 0.26, 8)

  return (
    <g>
      <rect
        x={p.x}
        y={p.y}
        width={p.w}
        height={p.h}
        rx={p.rx ?? 1}
        fill={fill}
        stroke={border}
        stroke-width={p.strokeWidth ?? 0.9}
      />
      {showGlyph ? (
        <g opacity="0.6">
          <circle
            cx={cx + mScale * 0.55}
            cy={cy - mScale * 0.45}
            r={Math.max(1.1, mScale * 0.23)}
            fill={glyphColor}
          />
          <path
            d={`M ${cx - mScale} ${cy + mScale * 0.65} L ${cx - mScale * 0.25} ${cy - mScale * 0.2} L ${cx + mScale * 0.2} ${cy + mScale * 0.28} L ${cx + mScale * 0.55} ${cy - mScale * 0.05} L ${cx + mScale} ${cy + mScale * 0.65} Z`}
            fill={glyphColor}
          />
        </g>
      ) : null}
    </g>
  )
}

type TextLineProps = {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h?: number
  readonly strong?: boolean
  readonly invert?: boolean
}

function TextLine(p: TextLineProps): JSX.Element {
  return (
    <rect
      x={p.x}
      y={p.y}
      width={p.w}
      height={p.h ?? 2}
      rx={0.8}
      fill={
        p.invert ? "var(--bg)" : p.strong ? "var(--ink)" : "var(--ink-muted)"
      }
      opacity={p.invert ? 0.9 : p.strong ? 0.88 : 0.62}
    />
  )
}

function PaperFrame(): JSX.Element {
  return (
    <rect
      x="1.5"
      y="1.5"
      width="82"
      height="107"
      rx="3"
      fill="var(--bg)"
      stroke="var(--border)"
      stroke-width="1.2"
    />
  )
}

function renderLayoutSchematic(type: MagazinePageType): JSX.Element {
  switch (type) {
    case "cover":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={3} y={3} w={79} h={104} rx={2} />
          <rect
            x="10"
            y="8"
            width="65"
            height="14"
            rx="1.5"
            fill="var(--bg)"
            opacity="0.88"
          />
          <TextLine x={26} y={10.5} w={33} h={1.8} />
          <TextLine x={14} y={14.5} w={57} h={4.5} strong />
          <rect
            x="8"
            y="88"
            width="46"
            height="13"
            rx="1.5"
            fill="var(--bg)"
            opacity="0.88"
          />
          <TextLine x={11} y={91} w={39} h={3} strong />
          <TextLine x={11} y={96} w={27} h={2} />
        </g>
      )

    case "contents":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={7} w={71} h={27} />
          <TextLine x={7} y={40} w={32} h={4} strong />
          <g>
            <rect x="7" y="50" width="4" height="3" rx="0.6" fill="var(--accent)" />
            <TextLine x={14} y={50.5} w={56} h={2} />
            <rect x="7" y="60" width="4" height="3" rx="0.6" fill="var(--accent)" />
            <TextLine x={14} y={60.5} w={48} h={2} />
            <rect x="7" y="70" width="4" height="3" rx="0.6" fill="var(--accent)" />
            <TextLine x={14} y={70.5} w={58} h={2} />
            <rect x="7" y="80" width="4" height="3" rx="0.6" fill="var(--accent)" />
            <TextLine x={14} y={80.5} w={44} h={2} />
            <rect x="7" y="90" width="4" height="3" rx="0.6" fill="var(--accent)" />
            <TextLine x={14} y={90.5} w={52} h={2} />
          </g>
        </g>
      )

    case "story":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={7} w={71} h={34} />
          <TextLine x={7} y={45} w={18} h={1.8} />
          <TextLine x={7} y={49} w={54} h={4} strong />
          <g>
            <TextLine x={7} y={59} w={33} />
            <TextLine x={7} y={65} w={31} />
            <TextLine x={7} y={71} w={33} />
            <TextLine x={7} y={77} w={29} />
            <TextLine x={7} y={83} w={33} />
            <TextLine x={7} y={89} w={31} />
            <TextLine x={7} y={95} w={24} />
            <TextLine x={45} y={59} w={33} />
            <TextLine x={45} y={65} w={30} />
            <TextLine x={45} y={71} w={33} />
            <TextLine x={45} y={77} w={32} />
            <TextLine x={45} y={83} w={28} />
            <TextLine x={45} y={89} w={33} />
            <TextLine x={45} y={95} w={22} />
          </g>
        </g>
      )

    case "spread":
      return (
        <g>
          <rect
            x="2"
            y="27"
            width="81"
            height="56"
            rx="2.5"
            fill="var(--bg)"
            stroke="var(--border)"
            stroke-width="1.2"
          />
          <PhotoSlot x={3.5} y={28.5} w={78} h={53} rx={1.5} />
          <rect x="40.5" y="28.5" width="4" height="53" fill="var(--ink)" opacity="0.1" />
          <line
            x1="42.5"
            y1="27"
            x2="42.5"
            y2="83"
            stroke="var(--ink)"
            stroke-width="0.9"
            stroke-dasharray="2 1.5"
            opacity="0.45"
          />
          <rect
            x="7"
            y="69"
            width="28"
            height="7"
            rx="1"
            fill="var(--bg)"
            opacity="0.9"
          />
          <TextLine x={9} y={71.2} w={24} h={2.5} strong />
        </g>
      )

    case "full-bleed":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={80} h={105} rx={2} />
          <rect
            x="7"
            y="94"
            width="34"
            height="7"
            rx="1"
            fill="var(--bg)"
            opacity="0.88"
          />
          <TextLine x={9.5} y={96.5} w={29} h={2} strong />
        </g>
      )

    case "opener":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={80} h={105} rx={2} />
          <rect
            x="7"
            y="8"
            width="28"
            height="22"
            rx="1.5"
            fill="var(--bg)"
            opacity="0.85"
          />
          <text
            x="10.5"
            y="24.5"
            font-size="16"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--ink)"
          >
            02
          </text>
          <rect
            x="7"
            y="85"
            width="50"
            height="14"
            rx="1.5"
            fill="var(--bg)"
            opacity="0.88"
          />
          <TextLine x={10} y={88} w={42} h={3.5} strong />
          <TextLine x={10} y={94} w={28} h={2} />
        </g>
      )

    case "hero":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={7} w={71} h={58} />
          <PhotoSlot x={7} y={69} w={21.5} h={33} tone="atlas" />
          <PhotoSlot x={31.75} y={69} w={21.5} h={33} />
          <PhotoSlot x={56.5} y={69} w={21.5} h={33} tone="atlas" />
        </g>
      )

    case "hero-side":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={3} y={3} w={48} h={104} rx={1.5} />
          <PhotoSlot x={54} y={7} w={25} h={31} tone="atlas" />
          <PhotoSlot x={54} y={40.5} w={25} h={31} />
          <PhotoSlot x={54} y={74} w={25} h={31} tone="atlas" />
        </g>
      )

    case "mosaic":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={7} w={44} h={50} />
          <PhotoSlot x={54} y={7} w={24} h={23.5} tone="atlas" />
          <PhotoSlot x={54} y={33.5} w={24} h={23.5} />
          <PhotoSlot x={7} y={60} w={26} h={43} tone="atlas" />
          <PhotoSlot x={36} y={60} w={42} h={43} />
        </g>
      )

    case "photo-grid":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={9} w={33} h={33} />
          <TextLine x={7} y={44.5} w={24} h={2} />
          <PhotoSlot x={45} y={9} w={33} h={33} tone="atlas" />
          <TextLine x={45} y={44.5} w={24} h={2} />
          <PhotoSlot x={7} y={55} w={33} h={33} tone="atlas" />
          <TextLine x={7} y={90.5} w={24} h={2} />
          <PhotoSlot x={45} y={55} w={33} h={33} />
          <TextLine x={45} y={90.5} w={24} h={2} />
        </g>
      )

    case "framed":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={18} y={28} w={49} h={42} />
          <TextLine x={27} y={75} w={31} h={2} />
        </g>
      )

    case "duo":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={8} w={35} h={48} />
          <TextLine x={46} y={14} w={29} h={3.5} strong />
          <TextLine x={46} y={22} w={31} />
          <TextLine x={46} y={27} w={27} />
          <TextLine x={46} y={32} w={21} />
          <PhotoSlot x={31} y={60} w={47} h={40} tone="atlas" />
        </g>
      )

    case "field-notes":
      return (
        <g>
          <PaperFrame />
          <TextLine x={7} y={9} w={40} h={4} strong />
          <g>
            <PhotoSlot x={7} y={20} w={26} h={22} />
            <TextLine x={37} y={21} w={28} h={2.5} strong />
            <TextLine x={37} y={27} w={41} />
            <TextLine x={37} y={32} w={36} />
            <TextLine x={37} y={37} w={29} />
          </g>
          <g>
            <PhotoSlot x={7} y={49} w={26} h={22} tone="atlas" />
            <TextLine x={37} y={50} w={30} h={2.5} strong />
            <TextLine x={37} y={56} w={41} />
            <TextLine x={37} y={61} w={34} />
            <TextLine x={37} y={66} w={31} />
          </g>
          <g>
            <PhotoSlot x={7} y={78} w={26} h={22} />
            <TextLine x={37} y={79} w={26} h={2.5} strong />
            <TextLine x={37} y={85} w={40} />
            <TextLine x={37} y={90} w={37} />
            <TextLine x={37} y={95} w={25} />
          </g>
        </g>
      )

    case "best-worst":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={7} y={7} w={71} h={25} />
          <TextLine x={22} y={37} w={41} h={3.5} strong />
          <g>
            <circle
              cx="23"
              cy="53"
              r="8.5"
              fill="var(--accent-soft)"
              stroke="var(--accent)"
              stroke-width="0.9"
            />
            <TextLine x={10} y={66} w={26} h={2.5} strong />
            <TextLine x={10} y={72} w={28} />
            <TextLine x={10} y={77} w={23} />
            <TextLine x={10} y={85} w={28} />
            <TextLine x={10} y={90} w={21} />
          </g>
          <g>
            <circle
              cx="62"
              cy="53"
              r="8.5"
              fill="var(--atlas-soft)"
              stroke="var(--atlas)"
              stroke-width="0.9"
            />
            <TextLine x={49} y={66} w={26} h={2.5} strong />
            <TextLine x={49} y={72} w={28} />
            <TextLine x={49} y={77} w={24} />
            <TextLine x={49} y={85} w={27} />
            <TextLine x={49} y={90} w={22} />
          </g>
        </g>
      )

    case "loved":
      return (
        <g>
          <PaperFrame />
          <TextLine x={7} y={9} w={44} h={4} strong />
          <g>
            <PhotoSlot x={7} y={19} w={33} h={30} />
            <TextLine x={7} y={51.5} w={22} h={2.2} strong />
            <TextLine x={7} y={55.5} w={30} h={1.8} />
          </g>
          <g>
            <PhotoSlot x={45} y={19} w={33} h={30} tone="atlas" />
            <TextLine x={45} y={51.5} w={24} h={2.2} strong />
            <TextLine x={45} y={55.5} w={29} h={1.8} />
          </g>
          <g>
            <PhotoSlot x={7} y={62} w={33} h={30} tone="atlas" />
            <TextLine x={7} y={94.5} w={21} h={2.2} strong />
            <TextLine x={7} y={98.5} w={31} h={1.8} />
          </g>
          <g>
            <PhotoSlot x={45} y={62} w={33} h={30} />
            <TextLine x={45} y={94.5} w={23} h={2.2} strong />
            <TextLine x={45} y={98.5} w={28} h={1.8} />
          </g>
        </g>
      )

    case "glance":
      return (
        <g>
          <PaperFrame />
          <TextLine x={7} y={9} w={38} h={4} strong />
          <text
            x="10"
            y="32"
            font-size="13"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--accent)"
          >
            11
          </text>
          <TextLine x={10} y={35} w={22} h={1.8} />
          <text
            x="47"
            y="32"
            font-size="13"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--accent)"
          >
            6
          </text>
          <TextLine x={47} y={35} w={20} h={1.8} />
          <text
            x="10"
            y="54"
            font-size="13"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--ink)"
          >
            412
          </text>
          <TextLine x={10} y={57} w={25} h={1.8} />
          <text
            x="47"
            y="54"
            font-size="13"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--ink)"
          >
            31
          </text>
          <TextLine x={47} y={57} w={22} h={1.8} />
          <PhotoSlot x={7} y={66} w={71} h={35} />
        </g>
      )

    case "route":
      return (
        <g>
          <PaperFrame />
          <TextLine x={7} y={9} w={34} h={4} strong />
          <line
            x1="13"
            y1="22"
            x2="13"
            y2="58"
            stroke="var(--accent)"
            stroke-width="1.3"
          />
          <circle cx="13" cy="22" r="2.4" fill="var(--accent)" />
          <TextLine x={19} y={20.5} w={46} h={2.5} strong />
          <circle cx="13" cy="34" r="2.4" fill="var(--accent)" />
          <TextLine x={19} y={32.5} w={38} h={2.5} />
          <circle cx="13" cy="46" r="2.4" fill="var(--accent)" />
          <TextLine x={19} y={44.5} w={50} h={2.5} />
          <circle cx="13" cy="58" r="2.4" fill="var(--accent)" />
          <TextLine x={19} y={56.5} w={34} h={2.5} />
          <PhotoSlot x={7} y={67} w={71} h={34} tone="atlas" glyph={false} />
          <path
            d="M 16 91 C 26 74, 41 92, 52 79 C 60 71, 67 84, 72 75"
            fill="none"
            stroke="var(--atlas)"
            stroke-width="1.4"
            stroke-dasharray="2.5 1.8"
          />
          <circle cx="16" cy="91" r="2" fill="var(--accent)" />
          <circle cx="72" cy="75" r="2" fill="var(--accent)" />
        </g>
      )

    case "quote":
      return (
        <g>
          <PaperFrame />
          <rect
            x="3"
            y="3"
            width="79"
            height="104"
            rx="2"
            fill="color-mix(in oklab, var(--ink) 84%, var(--bg))"
          />
          <text
            x="42.5"
            y="42"
            text-anchor="middle"
            font-size="26"
            font-weight="700"
            font-family="ui-serif, Georgia, serif"
            fill="var(--accent)"
          >
            “
          </text>
          <TextLine x={16} y={48} w={53} h={3} invert />
          <TextLine x={20} y={54} w={45} h={3} invert />
          <TextLine x={25} y={60} w={35} h={3} invert />
          <TextLine x={33} y={71} w={19} h={1.8} invert />
        </g>
      )

    case "colophon":
      return (
        <g>
          <PaperFrame />
          <TextLine x={9} y={13} w={28} h={3.5} strong />
          <TextLine x={9} y={20} w={36} h={2} />
          <PhotoSlot x={53} y={10} w={23} h={27} />
          <line
            x1="9"
            y1="45"
            x2="76"
            y2="45"
            stroke="var(--border)"
            stroke-width="0.9"
          />
          <g>
            <TextLine x={9} y={52} w={24} h={2} strong />
            <TextLine x={9} y={57} w={29} />
            <TextLine x={9} y={66} w={22} h={2} strong />
            <TextLine x={9} y={71} w={28} />
            <TextLine x={9} y={80} w={25} h={2} strong />
            <TextLine x={9} y={85} w={27} />
            <TextLine x={44} y={52} w={24} h={2} strong />
            <TextLine x={44} y={57} w={31} />
            <TextLine x={44} y={66} w={22} h={2} strong />
            <TextLine x={44} y={71} w={29} />
            <TextLine x={44} y={80} w={26} h={2} strong />
            <TextLine x={44} y={85} w={24} />
          </g>
        </g>
      )

    case "back-cover":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={3} y={3} w={79} h={104} rx={2} tone="atlas" />
          <rect
            x="23"
            y="91"
            width="39"
            height="6.5"
            rx="1"
            fill="var(--bg)"
            opacity="0.88"
          />
          <TextLine x={27} y={93.2} w={31} h={2} strong />
        </g>
      )

    case "blank":
      return (
        <g>
          <PaperFrame />
          <rect
            x="10"
            y="12"
            width="65"
            height="86"
            rx="1"
            fill="none"
            stroke="var(--border)"
            stroke-width="0.7"
            stroke-dasharray="2.5 2"
          />
          <text
            x="42.5"
            y="57.5"
            text-anchor="middle"
            font-size="7.5"
            font-family="ui-monospace, monospace"
            letter-spacing="1.8"
            fill="var(--ink-muted)"
            opacity="0.75"
          >
            BLANK
          </text>
        </g>
      )

    case "strips":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={25.3} h={105} />
          <PhotoSlot x={29.8} y={2.5} w={25.4} h={105} tone="atlas" />
          <PhotoSlot x={57.2} y={2.5} w={25.3} h={105} />
        </g>
      )

    case "bands":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={80} h={61} />
          <PhotoSlot x={2.5} y={65.5} w={80} h={42} tone="atlas" />
        </g>
      )

    case "tiles":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={39.2} h={51.7} />
          <PhotoSlot x={43.3} y={2.5} w={39.2} h={51.7} tone="atlas" />
          <PhotoSlot x={2.5} y={55.8} w={39.2} h={51.7} tone="atlas" />
          <PhotoSlot x={43.3} y={55.8} w={39.2} h={51.7} />
        </g>
      )

    case "inset":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={80} h={105} rx={2} />
          <rect
            x="44"
            y="64"
            width="33"
            height="37"
            rx="1.5"
            fill="var(--bg)"
            stroke="var(--border)"
            stroke-width="0.9"
          />
          <PhotoSlot x={46.5} y={66.5} w={28} h={32} tone="atlas" />
        </g>
      )

    case "bordered":
      return (
        <g>
          <PaperFrame />
          <rect
            x="7"
            y="8"
            width="71"
            height="94"
            rx="1.5"
            fill="var(--surface)"
            stroke="var(--border)"
            stroke-width="1"
          />
          <PhotoSlot x={19} y={21} w={47} h={68} />
        </g>
      )

    case "pair":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={8} y={20} w={32} h={56} />
          <PhotoSlot x={45} y={30} w={32} h={56} tone="atlas" />
        </g>
      )

    case "scrapbook":
      return (
        <g>
          <PaperFrame />
          <g transform="rotate(-5 27 32)">
            <rect
              x="10"
              y="12"
              width="34"
              height="39"
              rx="1.2"
              fill="var(--bg)"
              stroke="var(--border)"
              stroke-width="0.9"
            />
            <PhotoSlot x={12.5} y={14.5} w={29} h={32} />
          </g>
          <g transform="rotate(4 57 34)">
            <rect
              x="41"
              y="16"
              width="33"
              height="37"
              rx="1.2"
              fill="var(--bg)"
              stroke="var(--border)"
              stroke-width="0.9"
            />
            <PhotoSlot x={43.5} y={18.5} w={28} h={30} tone="atlas" />
          </g>
          <g transform="rotate(3 28 71)">
            <rect
              x="12"
              y="52"
              width="33"
              height="38"
              rx="1.2"
              fill="var(--bg)"
              stroke="var(--border)"
              stroke-width="0.9"
            />
            <PhotoSlot x={14.5} y={54.5} w={28} h={31} tone="atlas" />
          </g>
          <g transform="rotate(-4 57 74)">
            <rect
              x="40"
              y="55"
              width="34"
              height="39"
              rx="1.2"
              fill="var(--bg)"
              stroke="var(--border)"
              stroke-width="0.9"
            />
            <PhotoSlot x={42.5} y={57.5} w={29} h={32} />
          </g>
        </g>
      )

    case "justified":
      return (
        <g>
          <PaperFrame />
          <PhotoSlot x={2.5} y={2.5} w={50} h={51.5} />
          <PhotoSlot x={54.5} y={2.5} w={28} h={51.5} tone="atlas" />
          <PhotoSlot x={2.5} y={56} w={28} h={51.5} tone="atlas" />
          <PhotoSlot x={32.5} y={56} w={50} h={51.5} />
        </g>
      )

    default:
      return assertNever(type, "Unhandled page type in LayoutThumbnail")
  }
}

export function LayoutThumbnail(props: LayoutThumbnailProps): JSX.Element {
  return (
    <svg
      viewBox="0 0 85 110"
      class={props.class}
      aria-hidden="true"
    >
      {renderLayoutSchematic(props.type)}
    </svg>
  )
}
