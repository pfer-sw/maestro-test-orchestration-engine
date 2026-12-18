#!/usr/bin/env python3
"""vr_compare.py <baseline.png> <current.png> <out_prefix> [--top N] [--bottom N] [--mask y0:y1 ...] [--tol 16] [--cell 24]

App-area visual comparison for release reports (RELEASE_REPORT_TEMPLATE.md → Visual Regression — rules).
Maestro's assertScreenshot stays the pass/fail gate in the flow; this script produces what the REPORT shows:
  - system bars cut out: --top = status bar height, --bottom = y where the navigation bar starts, in px of the capture.
    Read them once per device from `adb shell dumpsys window` (statusBars / navigationBars inset frames) and note them in
    docs/app/android-automation-notes.md *(unit)*; without flags the whole screen is compared
  - declared dynamic regions (--mask, full-width y bands, e.g. the animated glow behind the gesture handle) painted
    identically in both images, so they never count
  - match % over the remaining app area, changed regions as boxes (grid-clustered), and three PNGs:
    <out_prefix>_baseline.png · _current.png · _diff.png (current with numbered red boxes), all cropped to the app area
Prints JSON: {"score": 99.12, "regions": [[x0,y0,x1,y1], ...], "app_area": [top, bottom]} — region y in full-screen px.
Some vendor skins (e.g. Samsung One UI) ignore Android demo mode, so the bars cannot be frozen — they are cut instead.
"""
import json, sys
from PIL import Image, ImageChops, ImageDraw



def main(argv):
    base, cur, out = argv[:3]
    masks, tol, cell, top, bottom = [], 16, 24, 0, None
    rest = argv[3:]
    while rest:
        k = rest.pop(0)
        if k == "--mask":
            y0, y1 = rest.pop(0).split(":"); masks.append((int(y0), int(y1)))
        elif k == "--tol":
            tol = int(rest.pop(0))
        elif k == "--cell":
            cell = int(rest.pop(0))
        elif k == "--top":
            top = int(rest.pop(0))
        elif k == "--bottom":
            bottom = int(rest.pop(0))
    a, b = Image.open(base).convert("RGB"), Image.open(cur).convert("RGB")
    if a.size != b.size:
        print(json.dumps({"error": f"NOT COMPARABLE: sizes differ {a.size} vs {b.size}"})); return 2
    w, h = a.size
    bottom = h if bottom is None else min(bottom, h)
    for img in (a, b):
        d = ImageDraw.Draw(img)
        for y0, y1 in masks:
            d.rectangle((0, y0, w, y1), fill=(200, 200, 200))
    a, b = a.crop((0, top, w, bottom)), b.crop((0, top, w, bottom))
    diff = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v > tol else 0)
    px = diff.load(); cw, ch = a.size
    changed = sum(1 for v in diff.getdata() if v)
    masked = sum(max(0, min(y1, bottom) - max(y0, top)) for y0, y1 in masks) * cw
    score = 100.0 * (1 - changed / max(1, cw * ch - masked))
    # grid-cluster changed pixels into boxes
    gx, gy = (cw + cell - 1) // cell, (ch + cell - 1) // cell
    hot = set()
    for y in range(0, ch, 2):
        for x in range(0, cw, 2):
            if px[x, y]:
                hot.add((x // cell, y // cell))
    regions, seen = [], set()
    for c0 in sorted(hot):
        if c0 in seen: continue
        stack, cells = [c0], []
        seen.add(c0)
        while stack:
            cx, cy = stack.pop(); cells.append((cx, cy))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    n = (cx + dx, cy + dy)
                    if n in hot and n not in seen:
                        seen.add(n); stack.append(n)
        xs, ys = [c[0] for c in cells], [c[1] for c in cells]
        regions.append([min(xs) * cell, min(ys) * cell + top, min(cw, (max(xs) + 1) * cell), min(ch, (max(ys) + 1) * cell) + top])
    regions = merge(regions)
    marked = b.copy(); d = ImageDraw.Draw(marked)
    for n, (x0, y0, x1, y1) in enumerate(regions, 1):
        d.rectangle((x0, y0 - top, x1, y1 - top), outline=(220, 38, 38), width=5)
        tx, ty = x0 + 4, max(0, y0 - top - 46) if y0 - top >= 46 else y1 - top + 4
        d.rectangle((tx, ty, tx + 42, ty + 42), fill=(220, 38, 38))
        d.text((tx + 13, ty + 6), str(n), fill="white", font_size=30)
    a.save(out + "_baseline.png"); b.save(out + "_current.png"); marked.save(out + "_diff.png")
    print(json.dumps({"score": round(score, 2), "regions": regions, "app_area": [top, bottom], "masks": masks}))
    return 0


def merge(boxes, gap=30):
    """Merge boxes that overlap or sit within `gap` px of each other (one box per visual change)."""
    boxes = [list(b) for b in boxes]
    changed = True
    while changed:
        changed = False
        for i in range(len(boxes)):
            for j in range(i + 1, len(boxes)):
                p, q = boxes[i], boxes[j]
                if p[0] - gap <= q[2] and q[0] - gap <= p[2] and p[1] - gap <= q[3] and q[1] - gap <= p[3]:
                    boxes[i] = [min(p[0], q[0]), min(p[1], q[1]), max(p[2], q[2]), max(p[3], q[3])]
                    boxes.pop(j); changed = True; break
            if changed: break
    return sorted(boxes, key=lambda b: (b[1], b[0]))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
