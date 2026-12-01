# Travel Magazine & Local Studio Guide

`anujgtm.com` pairs a static, photo-first web magazine reader at `/travel/<slug>/` with a **dev-only Magazine Studio** at `/studio` and a Typst print/booklet exporter.

---

## 1. Launching `/studio`

Start the local Astro dev server and open Studio directly:

```bash
npm run studio
```

This opens `http://localhost:4321/studio`. Point Studio at any local trip photo folder (JPEG, PNG, WebP, AVIF, TIFF, or macOS HEIC/HEIF) by pasting the folder path, clicking **Browse…** (macOS native folder picker), or clicking **Load Sample Folder** if `~/Projects/travel-magazine/photos` exists.

If the folder contains legacy `notes.txt` or `trip.md` files, Studio imports them automatically; once saved, `.magazine-studio.json` inside the photo folder becomes the source of truth.

---

## 2. End-to-End Workflow

1. **Curate Photos & Focal Points (`1. Curate Photos`)**
   - Studio analyzes EXIF metadata (`taken`, `camera`, `gps`), dimensions/aspect shape (`portrait`, `tall`, `landscape`, `panorama`, `square`), `topCalm`/`bottomCalm` overlay zones, and `averageColor`.
   - Toggle editorial tags (`#fav`, `#cover`, `#back`, `#spread`, `#us`, `#food`, `#detail`, `#skip`), write short captions (3–10 words), and click any thumbnail to open the focal-point picker (`<dialog>`) so crops keep subjects centered.
2. **Trip Brief (`2. Trip Brief`)**
   - Set magazine title, issue number, trip title, URL slug, Travel Atlas coordinates/stamp code, target print page count (`8`, `12`, `16`, `20`, `24`), and theme (`terracotta`, `ocean`, `forest`, `desert`, `blossom`, `nordic`, `olive`, `night`, `mono`, or `auto` extracted from your photos).
   - Fill in route stops, numbers at a glance, the three optional articles (*About the trip*, *Best & worst*, *Things we loved*), quote, and colophon credits.
3. **Auto-Layout, Live Preview & Inspector (`3. Layout & Preview`)**
   - Toggle **Fill empty slots with wireframe placeholders** and click **Auto-Layout Draft** (or **Auto-Layout Issue**) to generate a paginated issue across the 29 layouts in `tools/magazine/layouts.json`.
   - Click **Full-Screen Preview** from the top bar, Trip Brief, or Layout sidebar to inspect facing spreads in a clean full-viewport reader modal without sidebar clutter.
   - Review validation warnings (cover/back-cover placement, even-page `spread` parity, duplicate photos, consecutive heavy spreads, `maxPerIssue`, placeholder slots, and 4-page print multiples).
   - Reorder, add, or delete pages and edit per-page copy or swap photo slots in the inspector while previewing facing spreads live.
4. **Wireframe Draft Mode (0 or Partial Photos)**
   - Click **New Wireframe Draft** from the Getting Started screen or top bar to compose a complete placeholder-filled magazine issue immediately—even before selecting a photo folder.
   - Auto-layout fills any missing photo slots with architectural wireframe placeholders (`portrait`, `landscape`, `square`, `panorama`, `tall`) and subtle `[Draft: ...]` text markers.
   - Export folderless drafts anytime via **Download Draft JSON** (`.magazine-studio.json`), **Download Typst (.typ)** (emitting `none` wireframe frames), or **Export Print PDF** (even with no photo folder connected).
   - Connect a photo folder later to swap real photos into placeholder slots via the inspector or by clicking any wireframe slot on the page. Publishing to the live site prompts for confirmation if any placeholder slots remain.
5. **Save, Publish & Print**
   - **Save Draft** (or auto-save) writes `.magazine-studio.json` in your photo folder.
   - **Publish to Site** optimizes and writes WebP photos to `public/images/travel/<slug>/`, writes the validated issue JSON to `src/data/magazines/<slug>.json`, and creates/updates the Travel Atlas entry at `src/content/travel/<slug>.md`.
   - **Export Print PDF** writes `print-output/<slug>/<slug>.typ` and—when [Typst](https://typst.app/) is installed (`brew install typst`)—compiles `<slug>.pdf` (screen), `<slug>-print.pdf` (0.125 in bleed), and `<slug>-booklet.pdf` (saddle-stitch sheet imposition for Letter, A4, Tabloid, or A3).

---

## 3. AI Art Director Workflow

Instead of tweaking every spread by hand, you can collaborate with an AI coding assistant in this repository using `.agents/skills/magazine-art-director/SKILL.md`:

1. Load and tag your photos in `/studio`, then click **Copy AI Prompt** in the top bar.
2. Paste the prompt into your AI chat. The prompt includes your folder path, `.magazine-studio.json` location, brief summary, photo tag/shape counts, current page plan, and validation warnings.
3. The AI inspects `.magazine-studio.json`, proposes a paced page plan (and 2–3 layout alternatives), writes the updated `schemaVersion: 1` `issue` JSON back to `.magazine-studio.json`, and validates it with `parseMagazineIssue` + `validateMagazineIssue`.
4. Click **Reload Draft** in `/studio` to inspect the updated spreads live.

### Example Prompts

- **Full curated draft:**
  > *(Paste copied AI prompt)* — "Compose a 16-page issue that puts my two `#spread` landscapes on `p.4–5` and `p.10–11`, keeps at least 30% of pages text-free, and gives me 2 pacing options for the middle chapter."
- **Calm a heavy spread:**
  > "Pages 6 and 7 are both heavy (`full-bleed` facing `opener`). Convert p.6 into a light `framed` or `pair` breather using Day 2 photos and update `.magazine-studio.json`."
- **Swap cover & adjust fold:**
  > "Swap the cover on p.1 to `DSCF0412.jpg` (`topCalm: true`) and check that the `spread` on p.4–5 keeps `focalPoint.x` outside 40–60 so the fold misses the subject."

---

## 4. Security Model

- **Dev-only `/studio` route:** `src/integrations/magazineStudio.ts` registers `/studio` and `/__studio/api/*` **only when `command === "dev"`**. Static production builds (`npm run build` → `dist/`) contain zero Studio routes or filesystem endpoints.
- **Loopback-only `/__studio/api/*` guard:** Every `/__studio/api/*` request checks `isLoopbackAddress(req.socket?.remoteAddress)` (`127.0.0.1`, `::1`, or `::ffff:127.0.0.1`) and returns HTTP `403` JSON for non-loopback callers—protecting local filesystem access even if dev server `--host` is enabled.
- **Path & slug containment:** `isSafeChildFilename`, `resolveSafeChildPath`, `sanitizeSlug`, and `isValidSlug` block directory traversal outside the selected photo folder or publish directories.
- **Future public standalone demo pattern (Browser-Only Sandbox):** If a public interactive Studio demo is ever hosted online, it must **never** expose filesystem APIs. Instead, build a browser-only sandbox using `<input type="file" webkitdirectory>` + `URL.createObjectURL()`, client-side Canvas/EXIF extraction, client-side `generateAutoIssue`, and JSON download/import.

---

## 5. Library-Shaped Extraction Boundaries

The magazine engine is structured with strict dependency boundaries so core logic stays portable across Node tests, browser islands, and print exporters:

| Layer | Path | Responsibility & Boundaries |
| --- | --- | --- |
| **Leaf Domain Types** | `src/types/magazine.ts` | Zero-dependency TypeScript types (`MAGAZINE_SCHEMA_VERSION`, `MagazineIssue`, `MagazinePage` union, `StudioPhotoEntry`, `StudioTripBrief`, `StudioProjectState`). No Astro, SolidJS, or Node imports. |
| **Pure Magazine Engine** | `src/lib/magazine/` | Backend-neutral modules: `layouts.ts` (29-layout registry), `schema.ts` (`parseMagazineIssue`, `validateMagazineIssue`), `pagination.ts`, `themes.ts`, `autoLayout.ts`, `typstExporter.ts`, `studio.ts` (`parseNotesTxt`, `parseTripMd`, `parseStudioProjectState`, `isLoopbackAddress`, `buildAiArtDirectorPrompt`), and `issues.ts`. |
| **Web Reader UI** | `src/components/magazine/` | Pure SolidJS reader (`MagazineReader.tsx`, `MagazinePageView.tsx`) decoupled from Studio and dev APIs. |
| **Dev Composer & Bridge** | `src/components/studio/`, `src/integrations/` | Dev-only `/studio` SolidJS composer, Vite middleware, EXIF parser (`studioExif.ts`), and Typst print bridge (`tools/magazine/`). |
