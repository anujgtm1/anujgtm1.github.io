// ============================================================================
//  magazine.typ: a reusable travel photo magazine template for Typst
// ----------------------------------------------------------------------------
//  Import it from an issue file that sits in the SAME folder:
//
//    #import "magazine.typ": *
//    #show: magazine.with(title: "Wander", issue: "No. 04", date: "Spring 2026")
//    #cover("photos/cover.jpg", tagline: [...])
//    #hero("photos/a.jpg", photos: ("photos/b.jpg", "photos/c.jpg"))
//    ...
//
//  Every layout function makes exactly one page (spread() makes two).
//  Photos can be given as a plain path, or with ph() to add a caption or
//  move the crop:  ph("photos/a.jpg", caption: [Sunset at the fort], y: 30%)
//  Use none for an empty grey slot while you are still choosing photos.
// ============================================================================

#let _cfg = state("magazine-config", none)

#let _defaults = (
  title: "Wander",
  issue: none,
  date: none,
  // Page size. 8.5 x 11 in is US Letter; A4 is (210mm, 297mm).
  width: 8.5in,
  height: 11in,
  // Bleed adds extra photo around every edge for a print shop to trim off.
  // Leave at 0pt for screen PDFs; most printers ask for 0.125in (3mm).
  bleed: 0pt,
  margin: (top: 0.6in, bottom: 0.85in, inside: 0.8in, outside: 0.6in),
  gutter: 0.16in,
  accent: rgb("#b4532a"),
  ink: rgb("#1f1c1a"),
  paper: rgb("#fbf8f2"),
  muted: rgb("#857b70"),
  display-font: "Playfair Display",
  body-font: "Source Serif 4",
  sans-font: "Inter",
  body-size: 10pt,
  folios: true,
)

// ---------------------------------------------------------------------------
//  Colour themes. Pick one per trip:  #show: magazine.with(theme: themes.ocean)
//  or make your own (hex strings are fine, so a theme can come from JSON):
//    theme: (accent: "#9c4a2f", paper: "#fbf7f1", ink: "#1e1a17", muted: "#8a7d70")
//  scan_photos.py writes a theme.json picked from your photos:
//    theme: json("photos/theme.json")
// ---------------------------------------------------------------------------
#let themes = (
  terracotta: (accent: rgb("#b4532a"), ink: rgb("#1f1c1a"), paper: rgb("#fbf8f2"), muted: rgb("#857b70")),
  ocean:      (accent: rgb("#1f6f8b"), ink: rgb("#14212b"), paper: rgb("#f5f8f9"), muted: rgb("#6c818c")),
  forest:     (accent: rgb("#3f6b47"), ink: rgb("#1a211b"), paper: rgb("#f7f8f2"), muted: rgb("#77806e")),
  desert:     (accent: rgb("#c0793a"), ink: rgb("#2a1f17"), paper: rgb("#fbf4e8"), muted: rgb("#957f68")),
  blossom:    (accent: rgb("#bf5679"), ink: rgb("#2a1c22"), paper: rgb("#fdf7f6"), muted: rgb("#957d86")),
  nordic:     (accent: rgb("#4a6fa5"), ink: rgb("#1b1f27"), paper: rgb("#f6f6f4"), muted: rgb("#7b818b")),
  olive:      (accent: rgb("#7a7a32"), ink: rgb("#22221a"), paper: rgb("#f8f6ee"), muted: rgb("#85826c")),
  night:      (accent: rgb("#e0a458"), ink: rgb("#ece6dc"), paper: rgb("#1a1c21"), muted: rgb("#9a958c")),
  mono:       (accent: rgb("#222222"), ink: rgb("#111111"), paper: rgb("#ffffff"), muted: rgb("#888888")),
)

#let _colorize(v) = if type(v) == str and v.starts-with("#") { rgb(v) } else { v }

/// Apply with: #show: magazine.with(title: "...", issue: "...", date: "...", theme: themes.ocean)
#let magazine(theme: none, ..args, body) = {
  let c = _defaults
  let given = if theme == none { (:) } else { theme }
  for (k, v) in args.named() { given.insert(k, v) }
  for (k, v) in given {
    if k == "margin" { c.margin = _defaults.margin + v } else { c.insert(k, _colorize(v)) }
  }
  // build.py passes --input bleed=0.125in for the print-shop PDF
  if "bleed" in sys.inputs { c.bleed = eval(sys.inputs.bleed) }
  set document(title: c.title)
  set page(
    width: c.width + 2 * c.bleed,
    height: c.height + 2 * c.bleed,
    margin: 0pt,
    fill: c.paper,
  )
  set text(font: c.body-font, size: c.body-size, fill: c.ink, lang: "en", hyphenate: true)
  set par(justify: true, leading: 0.68em, spacing: 0.95em)
  _cfg.update(c)
  body
}

// ---------------------------------------------------------------------------
//  Photo helpers
// ---------------------------------------------------------------------------

/// A photo with options.
///  x, y: which part of the photo to keep when it is cropped to fit
///        (0% = left/top edge, 50% = centre, 100% = right/bottom edge).
#let ph(src, caption: none, x: 50%, y: 50%) = (src: src, caption: caption, fx: x, fy: y)

#let _norm(p) = {
  if p == none { (src: none, caption: none, fx: 50%, fy: 50%) }
  else if type(p) == str { (src: p, caption: none, fx: 50%, fy: 50%) }
  else if type(p) == dictionary { (src: none, caption: none, fx: 50%, fy: 50%) + p }
  else { panic("A photo must be a path string, ph(...), or none") }
}

#let _cap-of(p) = _norm(p).caption

// Draw photo p cropped ("cover") into an exact w x h box. Must run in context.
#let _img(p, w, h) = {
  let p = _norm(p)
  if p.src == none {
    return [#metadata("empty photo slot (none)") <mag-warn>] + box(width: w, height: h, fill: luma(225), stroke: 0.5pt + luma(190),
      align(center + horizon, text(font: "Inter", size: 8pt, fill: luma(140), tracking: 0.1em)[PHOTO]))
  }
  let nat = measure(image(p.src))
  let ar = nat.width / nat.height
  let (iw, ih) = if ar > w / h { (h * ar, h) } else { (w, w / ar) }
  // recorded so build.py can check print resolution
  [#metadata((src: p.src, w: iw, h: ih, page: here().page())) <mag-img>]
  box(width: w, height: h, clip: true,
    place(top + left,
      dx: (w - iw) * (p.fx / 100%),
      dy: (h - ih) * (p.fy / 100%),
      image(p.src, width: iw, height: ih)))
}

// Natural aspect ratio (width / height) of a photo. Must run in context.
#let _ratio(p) = {
  let p = _norm(p)
  if p.src == none { return 1.5 }
  let nat = measure(image(p.src))
  nat.width / nat.height
}

#let _at(x, y, body) = place(top + left, dx: x, dy: y, body)

// ---------------------------------------------------------------------------
//  Page geometry: a 12-column grid inside the margins.
//  Odd pages are right-hand (recto) pages, so the inside margin is on the left.
// ---------------------------------------------------------------------------
#let _geo() = {
  let c = _cfg.get()
  let pg = here().page()
  let recto = calc.odd(pg)
  let m = c.margin
  let b = c.bleed
  let cw = c.width - m.inside - m.outside
  let g = c.gutter
  let colw = (cw - 11 * g) / 12
  (
    c: c, b: b, pg: pg, recto: recto, g: g,
    // full page including bleed
    W: c.width + 2 * b, H: c.height + 2 * b,
    // content area
    x0: b + (if recto { m.inside } else { m.outside }),
    y0: b + m.top,
    cw: cw,
    ch: c.height - m.top - m.bottom,
    // x of column i (0-11) relative to content area, and width of n columns
    cx: i => (colw + g) * i,
    span: n => colw * n + g * (n - 1),
  )
}

// ---------------------------------------------------------------------------
//  Typography helpers
// ---------------------------------------------------------------------------
#let _kicker(c, body, fill: auto) = block(above: 0pt, below: 6pt, text(font: c.sans-font, size: 7.5pt, weight: 600,
  tracking: 0.2em, fill: if fill == auto { c.accent } else { fill }, upper(body)))

#let _caption(c, body, fill: auto, size: 7.5pt, align-to: left) = {
  set par(justify: false, leading: 0.5em)
  set align(align-to)
  text(font: c.sans-font, size: size, fill: if fill == auto { c.muted } else { fill }, body)
}

#let _display(c, body, size: 36pt, weight: 700, style: "normal", fill: auto) = {
  set par(justify: false, leading: 0.22em)
  block(above: 0pt, below: size * 0.3, text(font: c.display-font, size: size, weight: weight, style: style,
    hyphenate: false, fill: if fill == auto { c.ink } else { fill }, body))
}

#let _folio(g, show-it: true, light: false) = {
  if not (show-it and g.c.folios) { return }
  let c = g.c
  let n = counter(page).get().first()
  let col = if light { white } else { c.muted }
  let num = text(weight: 700, fill: if light { white } else { c.ink }, str(n))
  let name = upper(c.title)
  let t = text(font: c.sans-font, size: 7pt, fill: col, tracking: 0.12em,
    if g.recto { name + h(0.8em) + num } else { num + h(0.8em) + name })
  _at(g.x0, g.H - g.b - g.c.margin.bottom + 0.38in,
    box(width: g.cw, align(if g.recto { right } else { left }, t)))
}

// Dark gradient behind text placed on top of a photo.
#let _shade(w, h, from-top: false, strength: 55%) = {
  let clear = black.transparentize(100%)
  let dark = black.transparentize(100% - strength)
  rect(width: w, height: h, stroke: none,
    fill: gradient.linear(..if from-top { (dark, clear) } else { (clear, dark) }, dir: ttb))
}

// Small numbered badge drawn on a photo corner.
#let _badge(c, n) = box(inset: (x: 4pt, y: 2.5pt), fill: white,
  text(font: c.sans-font, size: 6.5pt, weight: 700, fill: c.ink, str(n)))

// "1 Caption. 2 Caption." line used under grids and mosaics.
#let _numbered-captions(c, photos) = {
  let parts = ()
  for (i, p) in photos.enumerate() {
    let cap = _cap-of(p)
    if cap != none { parts.push([#text(weight: 700, fill: c.ink)[#(i + 1)]#h(0.35em)#cap]) }
  }
  _caption(c, parts.join(h(1em)))
}

#let _has-captions(photos) = photos.any(p => _cap-of(p) != none)

// Register a page in the automatic contents list (contents(auto)).
#let _toc(entry) = if entry != none { [#metadata(entry) <mag-toc>] }

/// Optional lead-in for story text: #lead[It was raining] when we landed...
#let lead(body) = context {
  let c = _cfg.get()
  text(font: c.sans-font, size: 0.85em, weight: 700, tracking: 0.08em, fill: c.accent, upper(body))
}

// ===========================================================================
//  LAYOUTS
// ===========================================================================

/// COVER: full-bleed photo with masthead and optional cover lines.
///  lines: (([Big line], [small line]), ...)
#let cover(photo, tagline: none, lines: (), title: auto, title-size: 112pt, dark-text: false) = page(context {
  let g = _geo()
  let c = g.c
  let fg = if dark-text { c.ink } else { white }
  _at(0pt, 0pt, _img(photo, g.W, g.H))
  if not dark-text {
    _at(0pt, 0pt, _shade(g.W, g.H * 0.42, from-top: true, strength: 50%))
    if lines.len() > 0 { _at(0pt, g.H * 0.55, _shade(g.W, g.H * 0.45, strength: 60%)) }
  }
  let meta = (c.issue, c.date).filter(x => x != none)
  _at(0pt, g.b + 0.42in, box(width: g.W, align(center,
    if meta.len() > 0 { text(font: c.sans-font, size: 8pt, weight: 600, tracking: 0.35em, fill: fg, upper(meta.join("   ·   "))) })))
  _at(0pt, g.b + 0.62in, box(width: g.W, align(center, {
    _display(c, if title == auto { c.title } else { title }, size: title-size, weight: 900, fill: fg)
    if tagline != none {
      v(0.5em)
      _display(c, tagline, size: 15pt, weight: 400, style: "italic", fill: fg)
    }
  })))
  if lines.len() > 0 {
    _at(g.b + 0.6in, g.H - g.b - 0.6in, place(bottom + left, block(width: 4.2in, {
      for (i, l) in lines.enumerate() {
        if i > 0 { v(0.9em) }
        let (big, small) = if type(l) == array { (l.at(0), l.at(1, default: none)) } else { (l, none) }
        _display(c, big, size: 21pt, weight: 700, fill: fg)
        if small != none { _caption(c, small, fill: fg, size: 8.5pt) }
      }
    })))
  }
})

/// CONTENTS: photo band on top, intro on the left, numbered list on the right.
///  entries: ((page: 4, title: [Lisbon], note: [Tiles and tarts]), ...)
///  entries: auto builds the list from every opener, story, route, glance,
///  best-worst, loved and field-notes page, with the right page numbers.
#let contents(entries, photo: none, intro: none, title: [In this issue]) = page(context {
  let g = _geo()
  let c = g.c
  let entries = if entries == auto {
    query(<mag-toc>).map(m => (page: counter(page).at(m.location()).first(), title: m.value.title,
      note: m.value.at("note", default: none)))
  } else { entries }
  let top = if photo != none { g.H * 0.44 } else { g.y0 }
  if photo != none {
    _at(0pt, 0pt, _img(photo, g.W, top))
    if _cap-of(photo) != none {
      _at(g.x0, top + 0.08in, block(width: g.cw, _caption(c, _cap-of(photo), align-to: right)))
    }
  }
  let y = top + 0.55in
  _at(g.x0, y, block(width: (g.span)(4), {
    _kicker(c)[Contents]
    v(0.5em)
    _display(c, title, size: 32pt)
    if intro != none {
      v(0.6em)
      set text(size: 9.5pt)
      set par(justify: false)
      intro
    }
  }))
  _at(g.x0 + (g.cx)(5), y + 0.05in, block(width: (g.span)(7), {
    for (i, e) in entries.enumerate() {
      if i > 0 { line(length: 100%, stroke: 0.4pt + c.muted.transparentize(60%)); }
      grid(columns: (0.8in, 1fr), column-gutter: 0.1in, row-gutter: 0pt, inset: (y: 0.09in),
        _display(c, str(e.at("page", default: "")), size: 24pt, weight: 400, fill: c.accent),
        {
          _display(c, e.title, size: 14pt, weight: 700)
          if e.at("note", default: none) != none { _caption(c, e.note, size: 8pt) }
        })
    }
  }))
  _folio(g)
})

/// FULL BLEED: one photo fills the page, with an optional caption on it.
///  caption-at: any corner, e.g. bottom + left, top + right
#let full-bleed(photo, caption: auto, caption-at: bottom + left, title: none) = page(context {
  let g = _geo()
  let c = g.c
  _at(0pt, 0pt, _img(photo, g.W, g.H))
  let cap = if caption == auto { _cap-of(photo) } else { caption }
  let bottom-side = caption-at.y == bottom or caption-at.y == none
  if cap != none or title != none {
    let sh = g.H * 0.32
    _at(0pt, if bottom-side { g.H - sh } else { 0pt }, _shade(g.W, sh, from-top: not bottom-side, strength: 50%))
    let inset = g.b + 0.55in
    place(caption-at, dx: if caption-at.x == right { -inset } else { inset },
      dy: if bottom-side { -inset } else { inset },
      block(width: 3.4in, {
        set align(if caption-at.x == right { right } else { left })
        if title != none { _display(c, title, size: 30pt, fill: white); v(0.3em) }
        if cap != none { _caption(c, cap, fill: white, size: 8.5pt, align-to: if caption-at.x == right { right } else { left }) }
      }))
  }
})

/// SPREAD: one photo across two facing pages. Must start on an even (left)
/// page. Keep the main subject away from the centre fold.
#let spread(photo, caption: auto, title: none, caption-at: left) = {
  let cap = if caption == auto { _cap-of(photo) } else { caption }
  for side in (0, 1) {
    page(context {
      let g = _geo()
      let c = g.c
      let full-w = 2 * g.W - 2 * g.b // the two pages overlap their inner bleeds
      _at(if side == 0 { 0pt } else { -(g.W - 2 * g.b) }, 0pt, _img(photo, full-w, g.H))
      if side == 0 and g.recto {
        [#metadata("spread() starts on a right-hand page " + str(g.pg) + ". Add or remove one page before it.") <mag-warn>]
        _at(0.3in, 0.3in, box(fill: red, inset: 6pt, text(font: c.sans-font, fill: white, size: 9pt)[
          ⚠ spread() starts on a right-hand page. Add or remove one page before it.]))
      }
      let here-side = if caption-at == left { 0 } else { 1 }
      if side == here-side and (cap != none or title != none) {
        let sh = g.H * 0.3
        _at(0pt, g.H - sh, _shade(g.W, sh, strength: 50%))
        let inset = g.b + 0.6in
        place(bottom + (if side == 0 { left } else { right }),
          dx: if side == 0 { inset } else { -inset }, dy: -inset,
          block(width: 3.6in, {
            set align(if side == 0 { left } else { right })
            if title != none { _display(c, title, size: 40pt, fill: white); v(0.25em) }
            if cap != none { _caption(c, cap, fill: white, size: 8.5pt, align-to: if side == 0 { left } else { right }) }
          }))
      }
    })
  }
}

/// HERO: a big bleeding photo with 2-3 smaller photos underneath.
///  hero-at: top or bottom. title/body (optional) take the place of one small photo.
#let hero(main, photos: (), hero-at: top, size: 60%, title: none, body: none) = page(context {
  let g = _geo()
  let c = g.c
  let hh = g.H * (size / 100%)
  let hy = if hero-at == top { 0pt } else { g.H - hh }
  _at(0pt, hy, _img(main, g.W, hh))
  let has-text = title != none or body != none
  let caps = photos.map(_cap-of) + (_cap-of(main),)
  let cap-space = if caps.any(x => x != none) { 0.38in } else { 0pt }
  // zone for the small photos
  let zy = if hero-at == top { hh + g.g * 1.6 } else { g.y0 }
  let zh = if hero-at == top { g.y0 + g.ch - zy } else { hy - g.g * 1.6 - g.y0 }
  let ph-h = zh - cap-space
  let n = photos.len()
  let text-cols = if has-text { if n >= 2 { 4 } else { 6 } } else { 0 }
  let start-col = text-cols
  if has-text {
    _at(g.x0, zy + 0.05in, block(width: (g.span)(text-cols - 1) + g.g, {
      if title != none { _display(c, title, size: 22pt); v(0.4em) }
      if body != none { set text(size: 9pt); set par(justify: false); body }
    }))
  }
  if n > 0 {
    let avail = 12 - start-col
    let per = calc.floor(avail / n)
    let extra = avail - per * n
    let col = start-col
    for (i, p) in photos.enumerate() {
      let cols = per + (if i == 0 { extra } else { 0 })
      _at(g.x0 + (g.cx)(col), zy, _img(p, (g.span)(cols), ph-h))
      if _cap-of(p) != none {
        _at(g.x0 + (g.cx)(col), zy + ph-h + 0.07in, block(width: (g.span)(cols), _caption(c, _cap-of(p))))
      }
      col += cols
    }
  }
  if _cap-of(main) != none {
    _at(0pt, hy + hh - 0.9in, _shade(g.W, 0.9in, strength: 45%))
    _at(g.x0, hy + hh - (if hero-at == top { 0.32in } else { g.b + 0.8in }),
      block(width: g.cw, _caption(c, _cap-of(main), fill: white, align-to: right)))
  }
  _folio(g, light: hero-at == bottom)
})

/// HERO SIDE: a tall photo bleeding off the outer edge, 2-3 photos stacked
/// on the inner side. Looks great facing another hero-side page.
#let hero-side(main, photos: (), width: 7, title: none, body: none) = page(context {
  let g = _geo()
  let c = g.c
  let side-cols = 12 - width
  // tall photo spans `width` columns, out to the outer bleed
  let (hx, hw) = if g.recto {
    let x = g.x0 + (g.cx)(side-cols)
    (x, g.W - x)
  } else {
    (0pt, g.x0 + (g.span)(width))
  }
  _at(hx, 0pt, _img(main, hw, g.H))
  if _cap-of(main) != none {
    _at(hx, g.H - 1.4in, _shade(hw, 1.4in, strength: 45%))
    _at(hx + 0.3in, g.H - g.b - 0.85in, block(width: hw - 0.6in,
      _caption(c, _cap-of(main), fill: white, align-to: if g.recto { right } else { left })))
  }
  let sx = if g.recto { g.x0 } else { g.x0 + (g.cx)(width) }
  let sw = (g.span)(side-cols)
  let y = g.y0
  if title != none or body != none {
    _at(sx, y, block(width: sw, {
      if title != none { _display(c, title, size: 22pt); v(0.4em) }
      if body != none { set text(size: 9pt); set par(justify: false); body }
    }))
    y += if body != none { 2.1in } else { 0.9in }
  }
  let n = photos.len()
  if n > 0 {
    let cap-h = if _has-captions(photos) { 0.42in } else { 0pt }
    let each = (g.y0 + g.ch - y - (n - 1) * g.g * 2) / n - cap-h
    for p in photos {
      _at(sx, y, _img(p, sw, each))
      if _cap-of(p) != none { _at(sx, y + each + 0.07in, block(width: sw, _caption(c, _cap-of(p)))) }
      y += each + cap-h + g.g * 2
    }
  }
  _folio(g, light: true)
})

/// GRID: an even grid of photos (2x2, 3x2, 3x3...). Use sparingly: one or two
/// per issue, as a "contact sheet" pause between big photos.
#let photo-grid(photos, cols: 2, title: none, kicker: none, gap: auto) = page(context {
  let g = _geo()
  let c = g.c
  let gap = if gap == auto { g.g } else { gap }
  let y = g.y0
  if title != none or kicker != none {
    _at(g.x0, y, block(width: g.cw, {
      if kicker != none { _kicker(c, kicker); v(0.3em) }
      if title != none { _display(c, title, size: 26pt) }
    }))
    y += if title != none { 0.9in } else { 0.35in }
  }
  let rows = calc.ceil(photos.len() / cols)
  let cap-h = if _has-captions(photos) { 0.32in } else { 0pt }
  let w = (g.cw - (cols - 1) * gap) / cols
  let h = (g.y0 + g.ch - y - cap-h - (rows - 1) * gap) / rows
  for (i, p) in photos.enumerate() {
    let r = calc.floor(i / cols)
    let k = calc.rem(i, cols)
    let px = g.x0 + k * (w + gap)
    let py = y + r * (h + gap)
    _at(px, py, _img(p, w, h))
    if _cap-of(p) != none { _at(px + 5pt, py + h - 15pt, _badge(c, i + 1)) }
  }
  if cap-h > 0pt { _at(g.x0, g.y0 + g.ch - cap-h + 0.1in, block(width: g.cw, _numbered-captions(c, photos))) }
  _folio(g)
})

/// MOSAIC: five photos in an asymmetric arrangement: one large, four smaller.
///  flip: true mirrors it left to right. Order: big, top-small, mid-small, bottom-left, bottom-right.
#let mosaic(photos, flip: false) = page(context {
  let g = _geo()
  let c = g.c
  let ps = (photos + (none,) * 5).slice(0, 5)
  let cap-h = if _has-captions(ps) { 0.34in } else { 0pt }
  let ch = g.ch - cap-h
  let top-h = ch * 0.6
  let bot-h = ch - top-h - g.g
  let small-h = (top-h - g.g) / 2
  let X(col, cols) = if flip { g.x0 + (g.cx)(12 - col - cols) } else { g.x0 + (g.cx)(col) }
  let cells = (
    (X(0, 8), g.y0, (g.span)(8), top-h),
    (X(8, 4), g.y0, (g.span)(4), small-h),
    (X(8, 4), g.y0 + small-h + g.g, (g.span)(4), small-h),
    (X(0, 5), g.y0 + top-h + g.g, (g.span)(5), bot-h),
    (X(5, 7), g.y0 + top-h + g.g, (g.span)(7), bot-h),
  )
  for (i, (x, y, w, h)) in cells.enumerate() {
    _at(x, y, _img(ps.at(i), w, h))
    if _cap-of(ps.at(i)) != none { _at(x + 5pt, y + h - 15pt, _badge(c, i + 1)) }
  }
  if cap-h > 0pt { _at(g.x0, g.y0 + ch + 0.12in, block(width: g.cw, _numbered-captions(c, ps))) }
  _folio(g)
})

/// FRAMED: one photo, uncropped, floating in white space. A breather page.
#let framed(photo, caption: auto, title: none, kicker: none, scale: 85%) = page(context {
  let g = _geo()
  let c = g.c
  let cap = if caption == auto { _cap-of(photo) } else { caption }
  let max-w = g.cw * (scale / 100%)
  let max-h = g.ch * 0.7 * (scale / 100%) / 0.85
  let r = _ratio(photo)
  let (w, h) = if max-w / r <= max-h { (max-w, max-w / r) } else { (max-h * r, max-h) }
  let y = g.y0 + (g.ch - h) * 0.42
  _at(g.x0 + (g.cw - w) / 2, y, _img(photo, w, h))
  if title != none or kicker != none {
    _at(g.x0, g.y0, block(width: g.cw, align(center, {
      if kicker != none { _kicker(c, kicker); v(0.4em) }
      if title != none { _display(c, title, size: 26pt, style: "italic", weight: 400) }
    })))
  }
  if cap != none {
    _at(g.x0 + (g.cw - w) / 2, y + h + 0.14in, block(width: w, align(center,
      text(font: c.display-font, style: "italic", size: 10.5pt, fill: c.muted, cap))))
  }
  _folio(g)
})

/// DUO: two photos staggered diagonally, with a title or captions in the gaps.
#let duo(first, second, title: none, body: none, flip: false) = page(context {
  let g = _geo()
  let c = g.c
  let X(col, cols) = if flip { g.x0 + (g.cx)(12 - col - cols) } else { g.x0 + (g.cx)(col) }
  let h1 = g.ch * 0.56
  let h2 = g.ch - h1 - g.g * 3
  _at(X(0, 7), g.y0, _img(first, (g.span)(7), h1))
  _at(X(4, 8), g.y0 + h1 + g.g * 3, _img(second, (g.span)(8), h2))
  // top-right gap: title/body/first caption
  _at(X(7, 5) + (if flip { 0pt } else { g.g }), g.y0 + 0.05in, block(width: (g.span)(5) - g.g, {
    if title != none { _display(c, title, size: 24pt); v(0.5em) }
    if body != none { set text(size: 9pt); set par(justify: false); body; v(0.6em) }
    if _cap-of(first) != none {
      _caption(c, [#text(fill: c.accent)[#if flip [→] else [←]]#h(0.4em)#_cap-of(first)])
    }
  }))
  // bottom-left gap: second caption
  if _cap-of(second) != none {
    _at(X(0, 4), g.y0 + g.ch - 0.6in, block(width: (g.span)(4) - g.g,
      _caption(c, [#_cap-of(second)#h(0.4em)#text(fill: c.accent)[#if flip [←] else [→]]], align-to: if flip { left } else { right })))
  }
  _folio(g)
})

/// FIELD NOTES: a caption-heavy page. 2-4 photos, each with a numbered note.
///  items: ((photo: "...", title: [Name], text: [A few sentences]), ...)
#let field-notes(items, title: [Field notes], kicker: none, intro: none, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: kicker) } else { toc })
  let g = _geo()
  let c = g.c
  _at(g.x0, g.y0, block(width: g.cw, {
    if kicker != none { _kicker(c, kicker); v(0.4em) }
    grid(columns: ((g.span)(6), 1fr), column-gutter: g.g * 2,
      _display(c, title, size: 30pt),
      if intro != none { set text(size: 9.5pt); set par(justify: false); pad(top: 0.3em, intro) })
  }))
  let y0 = g.y0 + 1.45in
  let n = items.len()
  let odd = calc.odd(n)
  let rows = calc.ceil(n / 2)
  let text-h = 0.95in
  let row-h = (g.y0 + g.ch - y0 - (rows - 1) * g.g * 2) / rows
  let img-h = row-h - text-h
  let slot(item, i, x, y, w) = {
    _at(x, y, _img(item.photo, w, img-h))
    _at(x, y + img-h + 0.1in, block(width: w, grid(columns: (0.38in, 1fr), column-gutter: 0.04in,
      _display(c, str(i + 1), size: 22pt, weight: 400, fill: c.accent),
      {
        set par(justify: false, leading: 0.55em)
        text(font: c.display-font, weight: 700, size: 11pt, item.at("title", default: []))
        v(0.25em)
        text(size: 8.5pt, item.at("text", default: []))
      })))
  }
  let i = 0
  let y = y0
  for r in range(rows) {
    if odd and r == 0 {
      slot(items.at(0), 0, g.x0, y, g.cw)
      i += 1
    } else {
      for k in range(2) {
        if i < n { slot(items.at(i), i, g.x0 + (g.cx)(6 * k), y, (g.span)(6)); i += 1 }
      }
    }
    y += row-h + g.g * 2
  }
  _folio(g)
})

/// STORY: a short article page. Photo on top, headline, standfirst, and
/// body text in two columns. Made for one to three short paragraphs.
#let story(title, body, kicker: none, standfirst: none, byline: none, photo: none, photo-size: 44%, columns: 2, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: kicker) } else { toc })
  let g = _geo()
  let c = g.c
  let y = g.y0
  if photo != none {
    let ph-h = g.H * (photo-size / 100%)
    _at(0pt, 0pt, _img(photo, g.W, ph-h))
    if _cap-of(photo) != none {
      _at(g.x0, ph-h + 0.07in, block(width: g.cw, _caption(c, _cap-of(photo), align-to: right)))
    }
    y = ph-h + 0.45in
  }
  _at(g.x0, y, block(width: g.cw, height: g.y0 + g.ch - y, {
    if kicker != none { _kicker(c, kicker); v(0.5em) }
    _display(c, title, size: 34pt)
    if standfirst != none {
      v(0.55em)
      block(width: (g.span)(10), _display(c, standfirst, size: 13pt, weight: 400, style: "italic", fill: c.muted))
    }
    if byline != none { v(0.45em); _caption(c, upper(byline), fill: c.ink) }
    v(0.5em)
    line(length: (g.span)(2), stroke: 1.2pt + c.accent)
    v(0.7em)
    std.columns(columns, gutter: g.g * 2, body)
  }))
  _folio(g)
})

/// BEST & WORST: each person's best and worst moment, side by side.
///  people: ((name: [Anuj], photo: "...", best: [...], worst: [...]), ...)
#let best-worst(people, title: [The best & the worst], kicker: [Two of us, one trip], photo: none, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: kicker) } else { toc })
  let g = _geo()
  let c = g.c
  let y = g.y0
  if photo != none {
    let hh = g.H * 0.36
    _at(0pt, 0pt, _img(photo, g.W, hh))
    y = hh + 0.4in
  }
  _at(g.x0, y, block(width: g.cw, align(center, {
    _kicker(c, kicker)
    v(0.45em)
    _display(c, title, size: 32pt, style: "italic", weight: 500)
  })))
  y += 1.05in
  let n = people.len()
  let cols = calc.floor(12 / n)
  for (i, p) in people.enumerate() {
    let x = g.x0 + (g.cx)(i * cols)
    let w = (g.span)(cols)
    if i > 0 {
      _at(x - g.g / 2 - g.g / 2, y, line(angle: 90deg, length: g.y0 + g.ch - y - 0.1in, stroke: 0.4pt + c.muted.transparentize(50%)))
    }
    _at(x + g.g / 2, y, block(width: w - g.g, {
      set align(center)
      if p.at("photo", default: none) != none {
        box(width: 1.6in, height: 1.6in, radius: 50%, clip: true, _img(p.photo, 1.6in, 1.6in))
        v(0.35em)
      }
      _display(c, p.name, size: 20pt, style: "italic", weight: 400)
      v(1.1em)
      set align(left)
      set par(justify: false)
      for (label, key, sym) in (([The best], "best", "+"), ([The worst], "worst", "−")) {
        grid(columns: (0.32in, 1fr), column-gutter: 0.05in,
          _display(c, sym, size: 24pt, weight: 400, fill: if key == "best" { c.accent } else { c.muted }),
          {
            _kicker(c, label, fill: if key == "best" { c.accent } else { c.muted })
            v(0.35em)
            text(size: 11pt, p.at(key, default: []))
          })
        v(1.8em)
      }
    }))
  }
  _folio(g)
})

/// THINGS WE LOVED: up to six favourites, each with a photo and one line.
///  items: ((photo: "...", name: [Pastéis de nata], note: [Warm, from Manteigaria]), ...)
#let loved(items, title: [Things we loved], kicker: none, intro: none, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: kicker) } else { toc })
  let g = _geo()
  let c = g.c
  _at(g.x0, g.y0, block(width: g.cw, {
    if kicker != none { _kicker(c, kicker); v(0.4em) }
    _display(c, title, size: 32pt)
    if intro != none { v(0.4em); block(width: (g.span)(8), { set text(size: 9.5pt); set par(justify: false); intro }) }
  }))
  let y0 = g.y0 + (if intro != none { 1.45in } else { 0.95in })
  let n = items.len()
  let cols = if n <= 4 { 2 } else { 3 }
  let rows = calc.ceil(n / cols)
  let w = (g.cw - (cols - 1) * g.g * 2) / cols
  let text-h = 0.85in
  let row-h = (g.y0 + g.ch - y0 - (rows - 1) * g.g * 2) / rows
  let img-h = calc.min(row-h - text-h, w * 1.25)
  let row-h = img-h + text-h + 0.15in
  for (i, it) in items.enumerate() {
    let x = g.x0 + calc.rem(i, cols) * (w + g.g * 2)
    let y = y0 + calc.floor(i / cols) * (row-h + g.g * 2)
    _at(x, y, _img(it.photo, w, img-h))
    _at(x, y + img-h + 0.1in, block(width: w, {
      set par(justify: false, leading: 0.5em)
      text(font: c.sans-font, size: 7pt, weight: 700, fill: c.accent, tracking: 0.15em)[
        #if i < 9 [0]#(i + 1)]
      h(0.6em)
      text(font: c.display-font, size: 12.5pt, weight: 700, it.name)
      if it.at("note", default: none) != none { v(0.15em); text(size: 8.5pt, fill: c.muted, it.note) }
    }))
  }
  _folio(g)
})

/// QUOTE: one line, big. On a photo (darkened) or on a coloured page.
#let quote(body, by: none, photo: none, fill: auto) = page(context {
  let g = _geo()
  let c = g.c
  if photo != none {
    _at(0pt, 0pt, _img(photo, g.W, g.H))
    _at(0pt, 0pt, rect(width: g.W, height: g.H, fill: black.transparentize(55%)))
  } else {
    _at(0pt, 0pt, rect(width: g.W, height: g.H, fill: if fill == auto { c.accent } else { fill }))
  }
  _at(g.x0 + (g.cx)(1), 0pt, box(width: (g.span)(10), height: g.H, align(horizon, {
    _display(c, "“", size: 110pt, weight: 400, fill: white.transparentize(30%))
    v(-0.45in)
    _display(c, body, size: 32pt, style: "italic", weight: 400, fill: white)
    if by != none { v(1.2em); _kicker(c, [— #by], fill: white) }
  })))
})

/// OPENER: a chapter or city opener. Full-bleed photo with a big number and title.
#let opener(photo, title, number: none, sub: none, kicker: none, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: sub) } else { toc })
  let g = _geo()
  let c = g.c
  _at(0pt, 0pt, _img(photo, g.W, g.H))
  _at(0pt, g.H * 0.5, _shade(g.W, g.H * 0.5, strength: 60%))
  _at(0pt, 0pt, _shade(g.W, g.H * 0.25, from-top: true, strength: 35%))
  if number != none {
    _at(g.x0, g.y0 - 0.2in, _display(c, number, size: 120pt, weight: 400, fill: white.transparentize(15%)))
  }
  _at(g.x0, g.H - g.b - 0.7in, place(bottom + left, block(width: (g.span)(9), {
    if kicker != none { _kicker(c, kicker, fill: white); v(0.5em) }
    _display(c, title, size: 54pt, weight: 700, fill: white)
    if sub != none { v(0.4em); _display(c, sub, size: 14pt, weight: 400, style: "italic", fill: white) }
  })))
})

/// AT A GLANCE: the trip in numbers, with an optional route line and photo.
///  facts: (("12", [days]), ("3", [cities]), ...)
#let glance(facts, title: [The trip at a glance], route: none, photo: none, body: none, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: [By the numbers]) } else { toc })
  let g = _geo()
  let c = g.c
  _at(g.x0, g.y0, block(width: g.cw, {
    _kicker(c)[By the numbers]
    v(0.4em)
    _display(c, title, size: 32pt)
    if route != none {
      v(0.6em)
      _display(c, route, size: 12.5pt, weight: 400, style: "italic", fill: c.muted)
    }
    v(0.8in)
    let per = if facts.len() == 4 { 2 } else { calc.min(facts.len(), 3) }
    grid(columns: (1fr,) * per, column-gutter: g.g * 2, row-gutter: 0.7in,
      ..facts.map(((val, l)) => block(width: 100%, {
        line(length: 100%, stroke: 0.5pt + c.ink)
        v(0.25em)
        _display(c, val, size: 60pt, weight: 400, fill: c.accent)
        _kicker(c, l, fill: c.ink)
      })))
    if body != none {
      v(0.4in)
      block(width: (g.span)(9), { set text(size: 9.5pt); body })
    }
  }))
  if photo != none {
    let hh = g.H * 0.36
    _at(0pt, g.H - hh, _img(photo, g.W, hh))
    if _cap-of(photo) != none {
      _at(g.x0, g.H - hh - 0.22in, block(width: g.cw, _caption(c, _cap-of(photo), align-to: right)))
    }
    _folio(g, light: true)
  } else { _folio(g) }
})

/// BACK COVER: a quiet closing photo with a short line of text.
#let back-cover(photo, body: none) = page(context {
  let g = _geo()
  let c = g.c
  _at(0pt, 0pt, _img(photo, g.W, g.H))
  if body != none {
    _at(0pt, g.H * 0.6, _shade(g.W, g.H * 0.4, strength: 50%))
    _at(0pt, g.H - g.b - 1.1in, box(width: g.W, align(center, {
      _display(c, body, size: 18pt, style: "italic", weight: 400, fill: white)
      v(0.6em)
      text(font: c.sans-font, size: 7.5pt, weight: 600, tracking: 0.3em, fill: white,
        upper((c.title, c.issue, c.date).filter(x => x != none).join("  ·  ")))
    })))
  }
})

/// BLANK: an empty paper page, for when you need to shift a spread by one page.
#let blank() = page(context { let g = _geo(); _folio(g) })

// ===========================================================================
//  PICTURE-ONLY PAGES: no text at all, just photos.
// ===========================================================================

/// STRIPS: 2-4 tall photos side by side, edge to edge, with thin gaps.
#let strips(photos, gap: 5pt) = page(context {
  let g = _geo()
  let n = photos.len()
  let w = (g.W - (n - 1) * gap) / n
  for (i, p) in photos.enumerate() { _at(i * (w + gap), 0pt, _img(p, w, g.H)) }
})

/// BANDS: 2-3 wide photos stacked top to bottom, edge to edge.
///  sizes: relative heights, e.g. (2, 1) makes the top band twice as tall.
#let bands(photos, sizes: none, gap: 5pt) = page(context {
  let g = _geo()
  let n = photos.len()
  let sizes = if sizes == none { (1,) * n } else { sizes }
  let total = sizes.sum()
  let avail = g.H - (n - 1) * gap
  let y = 0pt
  for (i, p) in photos.enumerate() {
    let h = avail * sizes.at(i) / total
    _at(0pt, y, _img(p, g.W, h))
    y += h + gap
  }
})

/// TILES: an edge-to-edge grid (2x2, 2x3, 3x3) with hairline gaps.
#let tiles(photos, cols: 2, gap: 5pt) = page(context {
  let g = _geo()
  let rows = calc.ceil(photos.len() / cols)
  let w = (g.W - (cols - 1) * gap) / cols
  let h = (g.H - (rows - 1) * gap) / rows
  for (i, p) in photos.enumerate() {
    _at(calc.rem(i, cols) * (w + gap), calc.floor(i / cols) * (h + gap), _img(p, w, h))
  }
})

/// INSET: a full-bleed photo with a smaller, white-bordered photo laid on a corner.
///  at: bottom + right, top + left, etc.   size: width of the inset
#let inset(main, small, at: bottom + right, size: 40%) = page(context {
  let g = _geo()
  _at(0pt, 0pt, _img(main, g.W, g.H))
  let r = _ratio(small)
  let w = g.cw * (size / 100%)
  let h = w / r
  if h > g.ch * 0.5 { h = g.ch * 0.5; w = h * r }
  let x = if at.x == left { g.x0 } else { g.x0 + g.cw - w }
  let y = if at.y == top { g.y0 } else { g.H - g.b - 0.6in - h }
  _at(x - 7pt, y - 7pt, box(fill: white, inset: 7pt, _img(small, w, h)))
})

/// BORDERED: one photo inside an even white (or black) frame, like a print on a mat.
#let bordered(photo, border: 0.55in, dark: false) = page(context {
  let g = _geo()
  if dark { _at(0pt, 0pt, rect(width: g.W, height: g.H, fill: rgb("#141414"))) }
  let b = g.b + border
  _at(b, b, _img(photo, g.W - 2 * b, g.H - 2 * b - 0.35in))
})

/// PAIR: two photos side by side at the same height, uncropped, like a gallery wall.
///  stagger: true drops the second photo a little for a looser feel.
#let pair(first, second, stagger: false) = page(context {
  let g = _geo()
  let gap = g.g * 2
  let (r1, r2) = (_ratio(first), _ratio(second))
  let h = calc.min((g.cw - gap) / (r1 + r2), g.ch * 0.62)
  let w1 = h * r1
  let w2 = h * r2
  let x = g.x0 + (g.cw - w1 - w2 - gap) / 2
  let drop = if stagger { 0.9in } else { 0pt }
  let y = g.y0 + (g.ch - h - drop) * 0.45
  _at(x, y, _img(first, w1, h))
  _at(x + w1 + gap, y + drop, _img(second, w2, h))
  _folio(g)
})

/// SCRAPBOOK: 3-5 photos as loose white-bordered prints, slightly tilted.
#let scrapbook(photos) = page(context {
  let g = _geo()
  let presets = (
    (0, 0),
    ((0.22, 0.2, 0.62, 0deg),),
    ((0.0, 0.05, 0.6, -3deg), (0.38, 0.45, 0.6, 2.5deg)),
    ((0.0, 0.0, 0.62, -3deg), (0.4, 0.33, 0.58, 2.5deg), (0.04, 0.63, 0.56, -1.5deg)),
    ((0.0, 0.0, 0.54, -3deg), (0.48, 0.05, 0.5, 3deg), (0.03, 0.5, 0.5, 2deg), (0.5, 0.53, 0.5, -2.5deg)),
    ((0.0, 0.0, 0.52, -2deg), (0.5, 0.03, 0.48, 3deg), (0.22, 0.33, 0.56, -1deg), (0.0, 0.66, 0.48, 2.5deg), (0.52, 0.64, 0.47, -3deg)),
  )
  let ps = photos.slice(0, calc.min(photos.len(), 5))
  let border = 8pt
  for (i, p) in ps.enumerate() {
    let (fx, fy, fw, ang) = presets.at(ps.len()).at(i)
    let r = _ratio(p)
    let w = g.cw * fw
    let h = w / r
    if h > g.ch * 0.42 { h = g.ch * 0.42; w = h * r }
    let print = box(fill: white, inset: border, _img(p, w, h))
    let shadow = box(width: w + 2 * border, height: h + 2 * border, fill: black.transparentize(85%))
    let x = g.x0 + g.cw * fx
    let y = g.y0 + g.ch * fy
    _at(x + 3pt, y + 4pt, rotate(ang, shadow))
    _at(x, y, rotate(ang, print))
  }
  _folio(g)
})

/// JUSTIFIED: rows of photos that keep their own shapes (nothing cropped)
/// and line up to the same width. Good for a mix of portraits and landscapes.
///  rows: how many photos per row, e.g. (2, 3, 2). auto picks for you.
#let justified(photos, rows: auto, gap: auto) = page(context {
  let g = _geo()
  let gap = if gap == auto { g.g } else { gap }
  let n = photos.len()
  let rows = if rows == auto {
    let k = calc.ceil(n / 3)
    let base = calc.floor(n / k)
    let extra = n - base * k
    range(k).map(i => base + (if i >= k - extra { 1 } else { 0 }))
  } else { rows }
  // split photos into rows and compute each row's natural height
  let groups = ()
  let i = 0
  for c in rows { groups.push(photos.slice(i, calc.min(i + c, n))); i += c }
  let heights = groups.map(row => {
    let rs = row.map(_ratio)
    (g.cw - (row.len() - 1) * gap) / rs.sum()
  })
  let total = heights.sum() + (groups.len() - 1) * gap
  let s = calc.min(1, (g.ch - (groups.len() - 1) * gap) / heights.sum())
  let y = g.y0 + calc.max(0pt, (g.ch - (heights.sum() * s + (groups.len() - 1) * gap)) / 2)
  for (row, h0) in groups.zip(heights) {
    let h = h0 * s
    let row-w = row.map(p => h * _ratio(p)).sum() + (row.len() - 1) * gap
    let x = g.x0 + (g.cw - row-w) / 2
    for p in row {
      let w = h * _ratio(p)
      _at(x, y, _img(p, w, h))
      x += w + gap
    }
    y += h + gap
  }
  _folio(g)
})


// ===========================================================================
//  MORE MAGAZINE PAGES
// ===========================================================================

/// ROUTE: the journey as a line of stops, optionally under a map image
/// (a screenshot or export of your route from a maps app works well).
///  stops: ((place: [Lisbon], when: [Days 1-4], note: [Trams and tiles]), ...)
///  style: auto (a line across for 5 or fewer stops, a list down the page for more), "across", "down"
#let route(stops, title: [The route], kicker: [Where we went], map: none, body: none, style: auto, toc: auto) = page(context {
  _toc(if toc == auto { (title: title, note: kicker) } else { toc })
  let g = _geo()
  let c = g.c
  let n = stops.len()
  let style = if style == auto { if n <= 5 { "across" } else { "down" } } else { style }
  let y = g.y0
  if map != none {
    let mh = g.H * 0.5
    _at(0pt, 0pt, _img(map, g.W, mh))
    y = mh + 0.4in
  }
  _at(g.x0, y, block(width: g.cw, {
    _kicker(c, kicker)
    _display(c, title, size: 32pt)
    if body != none { v(0.3em); block(width: (g.span)(9), { set text(size: 9.5pt); set par(justify: false); body }) }
  }))
  y += if body != none { 1.5in } else { 1.0in }
  let dot = circle(radius: 5pt, fill: c.accent, stroke: 2.5pt + c.paper)
  if style == "across" {
    let step = g.cw / n
    let ly = y + 0.2in
    _at(g.x0 + step / 2, ly, line(length: step * (n - 1), stroke: 1.2pt + c.accent))
    for (i, st) in stops.enumerate() {
      let cx = g.x0 + step * (i + 0.5)
      _at(cx - 7.5pt, ly - 7.5pt, dot)
      _at(cx - step / 2 + 3pt, ly + 0.25in, block(width: step - 6pt, align(center, {
        set par(justify: false, leading: 0.5em)
        if st.at("when", default: none) != none { _kicker(c, st.when, fill: c.muted) }
        _display(c, st.place, size: 15pt)
        if st.at("note", default: none) != none { text(size: 8.5pt, fill: c.muted, st.note) }
      })))
    }
  } else {
    let avail = g.y0 + g.ch - y
    let row = calc.min(avail / n, 1.25in)
    _at(g.x0 + 7.5pt - 0.6pt, y + 7.5pt, line(angle: 90deg, length: row * (n - 1), stroke: 1.2pt + c.accent))
    for (i, st) in stops.enumerate() {
      let ry = y + row * i
      _at(g.x0, ry, dot)
      _at(g.x0 + 0.4in, ry - 2pt, block(width: g.cw - 0.4in, {
        set par(justify: false, leading: 0.5em)
        grid(columns: (1.3in, 1fr), column-gutter: 0.15in,
          _kicker(c, st.at("when", default: []), fill: c.muted),
          {
            _display(c, st.place, size: 19pt)
            if st.at("note", default: none) != none { text(size: 9.5pt, fill: c.muted, st.note) }
          })
      }))
    }
  }
  _folio(g)
})

/// COLOPHON: the small "about this issue" page, usually just before the back cover.
///  credits: (([Photos], [Anuj]), ([Camera], [iPhone 15 Pro]), ...)
#let colophon(credits: (), body: none, photo: none, title: [About this issue]) = page(context {
  let g = _geo()
  let c = g.c
  let y = g.y0 + g.ch * 0.18
  if photo != none {
    let r = _ratio(photo)
    let w = (g.span)(6)
    let h = calc.min(w / r, g.ch * 0.4)
    let w = h * r
    _at(g.x0 + (g.cw - w) / 2, g.y0 + 0.2in, _img(photo, w, h))
    y = g.y0 + 0.2in + h + 0.5in
  }
  _at(g.x0 + (g.span)(2) + g.g, y, block(width: (g.span)(8), {
    set align(center)
    _kicker(c)[Colophon]
    _display(c, title, size: 24pt, style: "italic", weight: 400)
    if body != none { v(0.2em); set text(size: 9.5pt); set par(justify: false); body }
    v(0.5em)
    line(length: 0.6in, stroke: 0.8pt + c.accent)
    v(0.6em)
    set par(justify: false)
    grid(columns: (1fr, 1fr), column-gutter: 0.2in, row-gutter: 0.75em,
      ..credits.map(((k, val)) => (
        align(right, text(font: c.sans-font, size: 7.5pt, weight: 600, tracking: 0.15em, fill: c.muted, upper(k))),
        align(left, text(size: 9.5pt, val)),
      )).flatten())
    v(1.2em)
    text(font: c.sans-font, size: 7.5pt, weight: 600, tracking: 0.3em, fill: c.muted,
      upper((c.title, c.issue, c.date).filter(x => x != none).join("  ·  ")))
  }))
  _folio(g)
})
