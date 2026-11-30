#!/usr/bin/env python3
"""
build.py: turn an issue into PDFs you can print, and check it first.

    python3 build.py lisbon.typ                  # home booklet on Letter paper (default)
    python3 build.py lisbon.typ --sheet tabloid  # full-size booklet on 11x17 paper
    python3 build.py lisbon.typ --sheet a4       # for A4 printers

Makes, next to lisbon.typ:
  lisbon.pdf          for reading on screen
  lisbon-booklet.pdf  PRINT THIS AT HOME: pages arranged so that a double-sided print,
                      folded in half and stapled on the fold, becomes the magazine
  lisbon-print.pdf    for an online print shop (adds 0.125 in bleed around every page)
  lisbon-spreads.png  the issue as facing pages, for a quick look

and checks: page count (a multiple of 4 for a stapled magazine), spreads on the
wrong side, empty photo slots, and photos too small to print sharply.

Needs the typst command (https://typst.app/open-source/#download) and Pillow (pip install pillow).
"""
import argparse, glob, json, math, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SHEETS = {  # landscape sheet size (w, h) in inches
    "letter": (11, 8.5), "tabloid": (17, 11), "a4": (11.69, 8.27), "a3": (16.54, 11.69),
    "superb": (19, 13), "a3plus": (19, 12.95),  # 13x19 large-format photo printers
}


def length_in(v):
    v = str(v).strip()
    for unit, f in (("mm", 1 / 25.4), ("cm", 1 / 2.54), ("in", 1.0), ("pt", 1 / 72)):
        if v.endswith(unit):
            return float(v[: -len(unit)]) * f
    return float(v)


def sheet_size(name):
    if name in SHEETS:
        return SHEETS[name]
    try:  # custom, e.g. 24x18 (inches)
        w, h = (float(x) for x in name.lower().split("x"))
        return (max(w, h), min(w, h))
    except ValueError:
        sys.exit(f"Unknown sheet '{name}'. Use one of {', '.join(SHEETS)} or WIDTHxHEIGHT in inches, e.g. 19x13.")


def run(args, **kw):
    r = subprocess.run(args, cwd=HERE, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        sys.exit(f"\n✗ {' '.join(args[:3])} failed:\n{r.stderr.strip()}")
    return r.stdout


def typst(*args):
    return run(["typst", *args[:1], "--font-path", "fonts", *args[1:]])


def query(src, label):
    out = typst("query", src, f"<{label}>", "--field", "value")
    return json.loads(out or "[]")


def pt(v):
    return float(str(v).replace("pt", ""))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("issue", help="the issue .typ file (in this folder)")
    ap.add_argument("--leaves", action="store_true",
                    help="single-sided printing (roll / large-format printers): each sheet is folded in half "
                         "with the print outside and the stack is bound on the open edge")
    ap.add_argument("--sheet", default=None,
                    help="paper in your printer: letter (default), tabloid, a4, a3, superb (13x19), a3plus, or WxH in inches")
    ap.add_argument("--bleed", default="0.125in", help="bleed for the print-shop PDF (default 0.125in)")
    ap.add_argument("--min-ppi", type=int, default=150, help="warn when a photo prints below this (default 150)")
    a = ap.parse_args()
    if not shutil.which("typst"):
        sys.exit("The typst command isn't installed. Get it from https://typst.app/open-source/#download")

    src = os.path.relpath(os.path.abspath(a.issue), HERE)
    if src.startswith(".."):
        sys.exit("Put the issue file in the same folder as magazine.typ and build.py.")
    base = os.path.splitext(src)[0]
    problems, notes = [], []

    # 1. screen PDF
    print(f"Building {src}")
    typst("compile", src, f"{base}.pdf")
    print(f"  ✓ {base}.pdf")

    # 2. page count and a spreads preview
    tmp = tempfile.mkdtemp()
    typst("compile", src, os.path.join(tmp, "p{0p}.png"), "--ppi", "30")
    pngs = sorted(glob.glob(os.path.join(tmp, "p*.png")))
    n = len(pngs)
    try:
        from PIL import Image, ImageOps
        ims = [Image.open(p).convert("RGB") for p in pngs]
        w, h = ims[0].size
        spreads = [(None, 0)] + [(i, i + 1 if i + 1 < n else None) for i in range(1, n, 2)]
        cols, pad = 3, 12
        rows = math.ceil(len(spreads) / cols)
        sheet = Image.new("RGB", (cols * (2 * w + pad) + pad, rows * (h + pad) + pad), (70, 70, 70))
        for k, (l, r) in enumerate(spreads):
            x, y = pad + (k % cols) * (2 * w + pad), pad + (k // cols) * (h + pad)
            for j, idx in enumerate((l, r)):
                if idx is not None:
                    sheet.paste(ims[idx], (x + j * w, y))
        sheet.save(f"{base}-spreads.png")
        print(f"  ✓ {base}-spreads.png")
        have_pil = True
    except ImportError:
        have_pil = False
        notes.append("Install Pillow (pip install pillow) for the spreads preview and the photo resolution check.")
    shutil.rmtree(tmp, ignore_errors=True)

    if n % 4:
        problems.append(f"{n} pages. A stapled magazine needs a multiple of 4 (e.g. {n + 4 - n % 4}). "
                        f"The booklet gets {4 - n % 4} blank page(s) before the back cover.")
    for w_ in query(src, "mag-warn"):
        problems.append(str(w_))

    # 3. photo resolution
    if have_pil:
        low, seen = [], {}
        for im in query(src, "mag-img"):
            path = os.path.join(HERE, im["src"].lstrip("/"))
            if path not in seen:
                try:
                    seen[path] = ImageOps.exif_transpose(Image.open(path)).size
                except Exception:
                    seen[path] = None
            if not seen[path]:
                continue
            ppi = seen[path][0] / (pt(im["w"]) / 72)
            if ppi < a.min_ppi:
                low.append((ppi, im["src"], im["page"]))
        for ppi, s, pg in sorted(low):
            problems.append(f"page {pg}: {s} prints at {ppi:.0f} ppi and may look soft. "
                            f"Use a bigger original or a smaller slot ({a.min_ppi}+ is fine, 300 is ideal).")

    # 4. print-shop PDF with bleed
    typst("compile", src, f"{base}-print.pdf", "--input", f"bleed={a.bleed}")
    print(f"  ✓ {base}-print.pdf  (print shop, {a.bleed} bleed)")

    # 5. home booklet, imposed for saddle stitching
    order = list(range(1, n + 1))
    if n % 4:
        order = order[:-1] + [None] * (4 - n % 4) + order[-1:]
    m = len(order)
    sides = []
    for i in range(m // 4):
        sides.append((order[m - 1 - 2 * i], order[2 * i]))          # front of sheet
        sides.append((order[2 * i + 1], order[m - 2 - 2 * i]))      # back of sheet
    if a.leaves:
        # single-sided folded leaves: sheet k shows [page 2k-1 | page 2k]; fold with print outside
        order = list(range(1, n + 1))
        if n % 2:
            order = order[:-1] + [None] + order[-1:]
        m = len(order)
        sides = [(order[i], order[i + 1]) for i in range(0, m, 2)]
    # magazine page size (trim), from the screen PDF
    import re
    mb = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)", open(os.path.join(HERE, f"{base}.pdf"), "rb").read())
    pw, ph = (float(mb.group(1)) / 72, float(mb.group(2)) / 72) if mb else (8.5, 11)
    b = length_in(a.bleed)
    room = 0.45  # space outside the trim for crop marks
    if a.sheet is None and a.leaves:  # exact size, ideal for roll paper
        sw, sh = round(2 * pw + 2 * (b + room), 2), round(ph + 2 * (b + room), 2)
    else:
        sw, sh = sheet_size(a.sheet or "letter")
    trim_mode = sw >= 2 * pw + 2 * (b + room) and sh >= ph + 2 * (b + room)
    if a.leaves and not trim_mode:
        sys.exit(f"--leaves needs a sheet of at least {2 * pw + 2 * (b + room):.2f} x {ph + 2 * (b + room):.2f} in. "
                 "Leave --sheet out to use exactly that size.")

    body = [f"#set page(width: {sw}in, height: {sh}in, margin: 0pt)"]
    if trim_mode:
        # Full size with bleed and crop marks: print, fold, staple, then trim the 3 open edges.
        x, y = (sw - 2 * pw) / 2, (sh - ph) / 2

        def slot(pg, left):
            if pg is None:
                return ""
            img = f'image("/{base}-print.pdf", page: {pg}, width: {pw + 2 * b}in)'
            if left:  # keep outer bleed, cut the bleed at the fold
                return (f"#place(top + left, dx: {x - b}in, dy: {y - b}in, box(width: {pw + b}in, "
                        f"height: {ph + 2 * b}in, clip: true, {img}))")
            return (f"#place(top + left, dx: {x + pw}in, dy: {y - b}in, box(width: {pw + b}in, "
                    f"height: {ph + 2 * b}in, clip: true, place(dx: {-b}in, {img})))")

        L = 0.25  # mark length
        o = b + 0.06  # marks start just outside the bleed
        mk = []
        for cx, sx in ((x, -1), (x + 2 * pw, 1)):
            for cy, sy in ((y, -1), (y + ph, 1)):
                # horizontal and vertical crop marks at each outer corner
                mk.append(f"#place(top + left, dx: {cx + (sx * o if sx > 0 else -o - L)}in, dy: {cy}in, line(length: {L}in, stroke: 0.4pt))")
                mk.append(f"#place(top + left, dx: {cx}in, dy: {cy + (sy * o if sy > 0 else -o - L)}in, line(angle: 90deg, length: {L}in, stroke: 0.4pt))")
        # fold marks (dashed) at the spine
        for cy in (y - o - L, y + ph + o):
            mk.append(f'#place(top + left, dx: {x + pw}in, dy: {cy}in, line(angle: 90deg, length: {L}in, stroke: (thickness: 0.4pt, dash: "dashed")))')
        marks = "\n".join(mk)
        for k, (l, r) in enumerate(sides):
            if k:
                body.append("#pagebreak()")
            body += [slot(l, True), slot(r, False), marks, "#box()"]
    else:
        def slot(pg, dx):
            if pg is None:
                return ""
            return (f'#place(top + left, dx: {dx}in, box(width: {sw / 2}in, height: {sh}in, '
                    f'align(center + horizon, image("/{base}.pdf", page: {pg}, width: {sw / 2}in, height: {sh}in, fit: "contain"))))')

        for k, (l, r) in enumerate(sides):
            if k:
                body.append("#pagebreak()")
            body.append(slot(l, 0))
            body.append(slot(r, sw / 2))
            body.append("#box()")  # keep empty sides as real pages
    outname = f"{base}-leaves.pdf" if a.leaves else f"{base}-booklet.pdf"
    imp = f"_booklet_{os.getpid()}.typ"
    with open(os.path.join(HERE, imp), "w") as fh:
        fh.write("\n".join(body))
    try:
        typst("compile", imp, outname)
    finally:
        os.remove(os.path.join(HERE, imp))
    mode = "full size with bleed and crop marks" if trim_mode else (
        "full size" if abs(sw / 2 - pw) < 0.3 else f"pages scaled to fit")
    sheets = len(sides) if a.leaves else m // 4
    print(f"  ✓ {outname}  ({sheets} sheets of {sw:g} x {sh:g} in, {'single-sided, ' if a.leaves else ''}{mode})")

    # report
    print(f"\n{n} pages.")
    if problems:
        print("Check before printing:")
        for p in problems:
            print(f"  • {p}")
    else:
        print("No problems found.")
    for s in notes:
        print(f"  ({s})")
    if a.leaves:
        print(f"""
To print: open {outname} and print it SINGLE-sided at 100% (one sheet per PDF page).
1. Trim each sheet along the crop marks at top and bottom and on the left and right ends.
2. Fold each sheet in half along the dashed fold marks, print facing OUT.
3. Stack the folded leaves in order (sheet 1 on top). The folds are the outer edge.
4. Bind the open edge: glue the spine (clamp, brush on PVA glue, add a strip of paper),
   or punch/drill 3-5 holes 3/8 in from the edge and sew or use screw posts.""")
        return
    print(f"""
To print at home: open {base}-booklet.pdf, print double-sided, "flip on short edge",
at actual size / 100%. Fold the stack in half and staple twice on the fold.""")
    if trim_mode:
        print("""Then trim: line a ruler or paper cutter up with the crop marks and cut the top, bottom
and open (right) edge of the folded magazine. The photos run past the marks, so the
edges come out clean, edge to edge.""")


if __name__ == "__main__":
    main()
