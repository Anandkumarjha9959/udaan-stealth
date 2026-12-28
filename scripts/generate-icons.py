#!/usr/bin/env python3
"""
Generate original UDAAN Stealth logo (SVG) and crisp PNG icons (16, 32, 48, 128).
Design concept: Minimalist obsidian squircle tile with a refined champagne-gold
stealth chevron/location-pin silhouette merged with an orbital precision reticle.
100% original artwork created mathematically for UDAAN Stealth by Anand Kumar Jha.
"""

from pathlib import Path
from PIL import Image, ImageDraw
import math

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "src" / "assets"
ICONS_DIR = ASSETS_DIR / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)

SVG_LOGO = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="UDAAN Stealth">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#19191E"/>
      <stop offset="55%" stop-color="#0E0E12"/>
      <stop offset="100%" stop-color="#070709"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="20%" y1="5%" x2="80%" y2="95%">
      <stop offset="0%" stop-color="#F5DC9B"/>
      <stop offset="48%" stop-color="#D4AF5A"/>
      <stop offset="100%" stop-color="#9A762F"/>
    </linearGradient>
    <linearGradient id="goldSub" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#C8A24E"/>
      <stop offset="100%" stop-color="#7D5E24"/>
    </linearGradient>
    <linearGradient id="rimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E8C777" stop-opacity="0.58"/>
      <stop offset="50%" stop-color="#D4AF5A" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.08"/>
    </linearGradient>
    <radialGradient id="topSheen" cx="50%" cy="22%" r="55%">
      <stop offset="0%" stop-color="#D4AF5A" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#D4AF5A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Obsidian squircle container -->
  <rect x="4" y="4" width="120" height="120" rx="28" ry="28" fill="url(#bgGrad)"/>
  <rect x="4" y="4" width="120" height="120" rx="28" ry="28" fill="url(#topSheen)"/>
  <rect x="4.5" y="4.5" width="119" height="119" rx="27.5" ry="27.5" fill="none" stroke="url(#rimGrad)" stroke-width="2.2"/>
  <!-- Outer precision compass arcs (clear of emblem tips) -->
  <path d="M27 52 A39 39 0 0 1 42 29" fill="none" stroke="#D4AF5A" stroke-opacity="0.32" stroke-width="2" stroke-linecap="round"/>
  <path d="M86 29 A39 39 0 0 1 101 52" fill="none" stroke="#D4AF5A" stroke-opacity="0.32" stroke-width="2" stroke-linecap="round"/>
  <path d="M101 76 A39 39 0 0 1 86 99" fill="none" stroke="#D4AF5A" stroke-opacity="0.24" stroke-width="2" stroke-linecap="round"/>
  <path d="M42 99 A39 39 0 0 1 27 76" fill="none" stroke="#D4AF5A" stroke-opacity="0.24" stroke-width="2" stroke-linecap="round"/>
  <!-- Stealth Wing-Pin Emblem: ascending stealth chevron + downward locator vector -->
  <path d="M64 25 L92 64 L77 64 L64 45 L51 64 L36 64 Z" fill="url(#goldGrad)"/>
  <path d="M64 103 L43 68 L55 68 L64 83 L73 68 L85 68 Z" fill="url(#goldSub)"/>
  <!-- Inner precision reticle diamond -->
  <polygon points="64,55 73,66 64,77 55,66" fill="#0B0B0E" stroke="#F0D38E" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="64" cy="66" r="2.8" fill="#F5DC9B"/>
</svg>
"""


def lerp(a, b, t):
    return a + (b - a) * t


def render_icon(size: int) -> Image.Image:
    scale = 8
    S = size * scale
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    pad = S * 0.035
    radius = S * 0.22
    box = [pad, pad, S - pad, S - pad]

    # Exact row-by-row smooth obsidian background gradient (zero gaps/stripes)
    bg_1d = Image.new("RGBA", (1, S))
    px = bg_1d.load()
    for y in range(S):
        t = y / (S - 1)
        # Subtle warm sheen near top center
        r = int(lerp(27, 8, t))
        g = int(lerp(26, 8, t))
        b = int(lerp(32, 11, t))
        px[0, y] = (r, g, b, 255)
    bg = bg_1d.resize((S, S), Image.Resampling.NEAREST)

    # Subtle radial champagne top sheen
    sheen_w = S // 4
    sheen = Image.new("RGBA", (sheen_w, sheen_w), (0, 0, 0, 0))
    spx = sheen.load()
    cx, cy = sheen_w * 0.5, sheen_w * 0.22
    max_r = sheen_w * 0.58
    for y in range(sheen_w):
        for x in range(sheen_w):
            d = math.hypot(x - cx, y - cy) / max_r
            if d < 1.0:
                a = int((1.0 - d * d) * 34)
                spx[x, y] = (212, 175, 90, a)
    sheen = sheen.resize((S, S), Image.Resampling.BILINEAR)
    bg = Image.alpha_composite(bg, sheen)

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    img.paste(bg, (0, 0), mask)

    draw = ImageDraw.Draw(img, "RGBA")
    # Refined gold border rim
    rim_w = max(2, int(S * (0.020 if size >= 32 else 0.036)))
    draw.rounded_rectangle(box, radius=radius, outline=(220, 186, 104, 138), width=rim_w)

    def pt(x, y):
        return (x / 128.0 * S, y / 128.0 * S)

    # Subtle outer corner compass arcs (never overlapping emblem)
    if size >= 32:
        arc_box = [S * 0.195, S * 0.195, S * 0.805, S * 0.805]
        aw = max(2, int(S * 0.017))
        draw.arc(arc_box, start=202, end=236, fill=(212, 175, 90, 92), width=aw)
        draw.arc(arc_box, start=304, end=338, fill=(212, 175, 90, 92), width=aw)
        draw.arc(arc_box, start=22, end=56, fill=(212, 175, 90, 68), width=aw)
        draw.arc(arc_box, start=124, end=158, fill=(212, 175, 90, 68), width=aw)

    is_tiny = size <= 16
    top_pts = [pt(64, 21), pt(96, 63), pt(78, 63), pt(64, 43), pt(50, 63), pt(32, 63)] if is_tiny else \
              [pt(64, 25), pt(92, 64), pt(77, 64), pt(64, 45), pt(51, 64), pt(36, 64)]
    bot_pts = [pt(64, 107), pt(39, 68), pt(54, 68), pt(64, 85), pt(74, 68), pt(89, 68)] if is_tiny else \
              [pt(64, 103), pt(43, 68), pt(55, 68), pt(64, 83), pt(73, 68), pt(85, 68)]

    # Smooth gold vertical gradient image for emblem
    gold_1d = Image.new("RGBA", (1, S))
    gpx = gold_1d.load()
    for y in range(S):
        t = y / (S - 1)
        if t < 0.52:
            u = t / 0.52
            col = (int(lerp(247, 212, u)), int(lerp(222, 175, u)), int(lerp(156, 90, u)), 255)
        else:
            u = (t - 0.52) / 0.48
            col = (int(lerp(212, 146, u)), int(lerp(175, 110, u)), int(lerp(90, 42, u)), 255)
        gpx[0, y] = col
    gold_layer = gold_1d.resize((S, S), Image.Resampling.NEAREST)

    emblem_mask = Image.new("L", (S, S), 0)
    em_draw = ImageDraw.Draw(emblem_mask)
    em_draw.polygon(top_pts, fill=255)
    em_draw.polygon(bot_pts, fill=218)

    emblem_rgba = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    emblem_rgba.paste(gold_layer, (0, 0), emblem_mask)
    img = Image.alpha_composite(img, emblem_rgba)
    draw = ImageDraw.Draw(img, "RGBA")

    # Inner diamond reticle core
    d_pts = [pt(64, 54), pt(74, 66), pt(64, 78), pt(54, 66)] if is_tiny else \
            [pt(64, 55), pt(73, 66), pt(64, 77), pt(55, 66)]
    draw.polygon(d_pts, fill=(11, 11, 14, 255))
    draw.line(d_pts + [d_pts[0]], fill=(242, 215, 148, 255),
              width=max(2, int(S * (0.022 if not is_tiny else 0.032))), joint="curve")

    dot_r = S * (0.034 if is_tiny else 0.023)
    dcx, dcy = pt(64, 66)
    draw.ellipse([dcx - dot_r, dcy - dot_r, dcx + dot_r, dcy + dot_r], fill=(247, 222, 156, 255))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main():
    svg_path = ASSETS_DIR / "logo.svg"
    svg_path.write_text(SVG_LOGO.strip() + "\n", encoding="utf-8")
    print(f"Wrote {svg_path}")

    for sz in (16, 32, 48, 128):
        out = ICONS_DIR / f"icon-{sz}.png"
        render_icon(sz).save(out, format="PNG", optimize=True)
        print(f"Wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
