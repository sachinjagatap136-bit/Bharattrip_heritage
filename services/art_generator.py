"""Generates high-resolution atmospheric Indian scenic backdrops for BharatTrip."""

import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter

THEMES_PALETTE = {
    "backwaters": {"sky": [(10, 28, 48), (24, 78, 92), (242, 168, 96)], "water": (12, 48, 64), "fg": (8, 22, 24), "sun": (255, 214, 138), "motif": "palms_boat"},
    "tea_hills": {"sky": [(12, 34, 42), (34, 94, 88), (186, 224, 198)], "water": (22, 62, 58), "fg": (10, 30, 22), "sun": (235, 250, 224), "motif": "hills_mist"},
    "heritage_stone": {"sky": [(24, 18, 36), (112, 54, 48), (240, 164, 92)], "water": (48, 34, 42), "fg": (22, 14, 18), "sun": (255, 206, 130), "motif": "hampi_ruins"},
    "palace": {"sky": [(16, 24, 52), (76, 52, 108), (236, 158, 126)], "water": (24, 28, 56), "fg": (14, 14, 28), "sun": (255, 212, 168), "motif": "palace_domes"},
    "desert_palace": {"sky": [(34, 18, 32), (148, 66, 46), (248, 184, 102)], "water": (118, 68, 42), "fg": (36, 18, 14), "sun": (255, 224, 144), "motif": "desert_fort"},
    "himalaya_lake": {"sky": [(8, 20, 46), (26, 78, 138), (168, 216, 248)], "water": (14, 62, 114), "fg": (10, 24, 44), "sun": (240, 248, 255), "motif": "peaks_lake"},
    "himalaya_pine": {"sky": [(10, 24, 40), (36, 82, 108), (192, 222, 236)], "water": (22, 48, 66), "fg": (10, 24, 24), "sun": (246, 246, 232), "motif": "pine_peaks"},
    "monastery": {"sky": [(18, 24, 54), (64, 72, 128), (234, 178, 126)], "water": (28, 34, 64), "fg": (18, 16, 30), "sun": (255, 220, 164), "motif": "gompa"},
    "taj_heritage": {"sky": [(18, 26, 58), (94, 72, 118), (246, 184, 148)], "water": (38, 44, 76), "fg": (16, 16, 30), "sun": (255, 228, 188), "motif": "taj"},
    "river_ghat": {"sky": [(20, 18, 44), (112, 56, 74), (246, 162, 92)], "water": (38, 32, 58), "fg": (16, 12, 24), "sun": (255, 198, 112), "motif": "ghat_lamps"},
    "coastal_beach": {"sky": [(10, 32, 62), (28, 104, 138), (248, 188, 124)], "water": (16, 76, 108), "fg": (14, 24, 34), "sun": (255, 222, 146), "motif": "ocean_palms"},
    "coastal_heritage": {"sky": [(16, 30, 56), (54, 96, 128), (236, 176, 122)], "water": (22, 66, 92), "fg": (16, 22, 32), "sun": (255, 216, 152), "motif": "sea_fort"},
    "waterfall": {"sky": [(8, 28, 36), (24, 86, 84), (154, 218, 196)], "water": (18, 72, 78), "fg": (8, 24, 20), "sun": (222, 248, 232), "motif": "cascade"},
    "temple": {"sky": [(24, 18, 42), (118, 52, 64), (244, 168, 98)], "water": (44, 28, 46), "fg": (18, 12, 20), "sun": (255, 212, 138), "motif": "gopuram"},
    "wildlife": {"sky": [(18, 28, 24), (72, 96, 48), (238, 184, 98)], "water": (34, 48, 28), "fg": (12, 20, 12), "sun": (255, 218, 132), "motif": "savanna"},
    "island_lagoon": {"sky": [(8, 42, 74), (22, 136, 168), (168, 236, 236)], "water": (14, 112, 146), "fg": (8, 36, 48), "sun": (255, 248, 210), "motif": "atoll"},
}


def _lerp_color(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def _paint_sky(img, palette, w, h, horizon_y):
    draw = ImageDraw.Draw(img)
    c_top, c_mid, c_bot = palette["sky"]
    for y in range(horizon_y):
        t = y / max(1, horizon_y - 1)
        if t < 0.55:
            col = _lerp_color(c_top, c_mid, t / 0.55)
        else:
            col = _lerp_color(c_mid, c_bot, (t - 0.55) / 0.45)
        draw.line([(0, y), (w, y)], fill=col)

    # Water / ground base below horizon
    c_water = palette["water"]
    c_fg = palette["fg"]
    for y in range(horizon_y, h):
        t = (y - horizon_y) / max(1, h - horizon_y - 1)
        col = _lerp_color(c_water, c_fg, t * 0.78)
        draw.line([(0, y), (w, y)], fill=col)


def _draw_sun_glow(img, palette, cx, cy, radius):
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    sun = palette["sun"]
    for r, alpha in [(radius * 3.8, 26), (radius * 2.5, 48), (radius * 1.5, 85), (radius, 195)]:
        od.ellipse([cx - r, cy - r, cx + r, cy + r], fill=sun + (alpha,))
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=max(6, radius // 3)))
    base = img.convert("RGBA")
    return Image.alpha_composite(base, overlay).convert("RGB")


def _draw_mountain_ridge(draw, w, base_y, amp, seed, color, snow=False, snow_col=(235, 244, 255)):
    rng = random.Random(seed)
    pts = [(0, base_y + amp)]
    steps = 28
    peaks = []
    for i in range(steps + 1):
        x = int(i * w / steps)
        y = int(base_y - abs(math.sin(i * 0.42 + seed)) * amp - rng.randint(0, int(amp * 0.35)))
        pts.append((x, y))
        peaks.append((x, y))
    pts.append((w, base_y + amp))
    draw.polygon(pts, fill=color)
    if snow:
        for i in range(1, len(peaks) - 1):
            px, py = peaks[i]
            if py < base_y - amp * 0.55:
                cap = [(px, py), (px - w // 42, py + amp // 4), (px + w // 42, py + amp // 4)]
                draw.polygon(cap, fill=snow_col)


def _draw_motif(img, palette, w, h, horizon_y, seed):
    draw = ImageDraw.Draw(img)
    motif = palette["motif"]
    fg = palette["fg"]
    mid = _lerp_color(palette["water"], fg, 0.45)

    # Subtle stars in upper sky
    rng = random.Random(seed + 11)
    for _ in range(45):
        sx = rng.randint(0, w - 1)
        sy = rng.randint(0, int(horizon_y * 0.48))
        alpha_c = _lerp_color(palette["sky"][0], (255, 255, 255), rng.uniform(0.2, 0.55))
        draw.point((sx, sy), fill=alpha_c)

    if motif in ("peaks_lake", "pine_peaks", "gompa"):
        _draw_mountain_ridge(draw, w, horizon_y, int(h * 0.25), seed, mid, snow=(motif != "gompa"))
        _draw_mountain_ridge(draw, w, horizon_y + 18, int(h * 0.16), seed + 3, fg, snow=(motif == "peaks_lake"))
        if motif == "gompa":
            gx, gy = int(w * 0.62), horizon_y - int(h * 0.13)
            draw.rectangle([gx - 55, gy, gx + 55, horizon_y + 20], fill=(32, 26, 46))
            draw.polygon([(gx - 65, gy), (gx, gy - 26), (gx + 65, gy)], fill=(196, 134, 62))
            draw.rectangle([gx - 18, gy - 42, gx + 18, gy - 20], fill=(224, 174, 88))
        if motif == "pine_peaks":
            for tx in range(20, w, max(26, w // 28)):
                th = rng.randint(int(h * 0.08), int(h * 0.16))
                ty = h - th // 3
                draw.polygon([(tx, ty - th), (tx - 16, ty), (tx + 16, ty)], fill=fg)
    elif motif == "taj":
        _draw_mountain_ridge(draw, w, horizon_y + 10, int(h * 0.04), seed, mid)
        cx, base = int(w * 0.56), horizon_y + 10
        dome_col = _lerp_color(palette["sky"][2], (245, 238, 235), 0.55)
        draw.rectangle([cx - 95, base - 75, cx + 95, base], fill=dome_col)
        draw.pieslice([cx - 48, base - 148, cx + 48, base - 52], 180, 360, fill=dome_col)
        draw.line([(cx, base - 165), (cx, base - 145)], fill=dome_col, width=3)
        # Side minarets
        for mx in (cx - 135, cx - 110, cx + 110, cx + 135):
            draw.rectangle([mx - 6, base - 115, mx + 6, base], fill=dome_col)
        # Reflection in Yamuna/pool
        draw.rectangle([cx - 65, base + 12, cx + 65, base + 95], fill=_lerp_color(palette["water"], dome_col, 0.28))
    elif motif in ("palace_domes", "desert_fort"):
        _draw_mountain_ridge(draw, w, horizon_y + 14, int(h * 0.10), seed, mid)
        cx, base = int(w * 0.58), horizon_y + 12
        pal_col = _lerp_color(fg, (92, 54, 48), 0.42)
        draw.rectangle([cx - 130, base - 65, cx + 130, base], fill=pal_col)
        for dx, dr in [(-80, 26), (0, 40), (80, 26)]:
            draw.pieslice([cx + dx - dr, base - 65 - dr * 1.4, cx + dx + dr, base - 65 + dr * 0.4], 180, 360, fill=pal_col)
        # Lit warm windows
        for wx in range(cx - 105, cx + 110, 28):
            draw.rectangle([wx - 4, base - 45, wx + 4, base - 30], fill=palette["sun"])
    elif motif in ("hampi_ruins", "gopuram", "sea_fort"):
        _draw_mountain_ridge(draw, w, horizon_y + 12, int(h * 0.11), seed, mid)
        cx, base = int(w * 0.58), horizon_y + 12
        stone = _lerp_color(fg, (76, 48, 38), 0.35)
        for tier in range(6):
            tw = 88 - tier * 11
            th = 16
            y0 = base - (tier + 1) * th
            draw.rectangle([cx - tw, y0, cx + tw, y0 + th], fill=stone)
        draw.ellipse([cx - 18, base - 116, cx + 18, base - 92], fill=palette["sun"])
    elif motif in ("palms_boat", "ocean_palms", "atoll"):
        # Horizon shimmer
        for y in range(horizon_y, h, 4):
            shimmer_w = int(w * 0.18 * (1 - (y - horizon_y) / max(1, h - horizon_y)))
            sx = int(w * 0.56)
            draw.line([(sx - shimmer_w, y), (sx + shimmer_w, y)], fill=_lerp_color(palette["water"], palette["sun"], 0.35), width=2)
        # Palm silhouettes
        for px in (int(w * 0.12), int(w * 0.19), int(w * 0.84)):
            py = int(horizon_y + h * 0.18)
            top_x = px + (24 if px < w // 2 else -24)
            top_y = py - int(h * 0.36)
            draw.line([(px, py), (top_x, top_y)], fill=fg, width=7)
            for ang in range(0, 360, 45):
                ex = top_x + int(math.cos(math.radians(ang)) * 58)
                ey = top_y + int(math.sin(math.radians(ang)) * 32 + 10)
                draw.line([(top_x, top_y), (ex, ey)], fill=fg, width=4)
        if motif == "palms_boat":
            bx, by = int(w * 0.55), int(horizon_y + h * 0.16)
            draw.polygon([(bx - 65, by), (bx + 65, by), (bx + 42, by + 18), (bx - 42, by + 18)], fill=fg)
            draw.pieslice([bx - 28, by - 22, bx + 28, by + 14], 180, 360, fill=(42, 30, 22))
    elif motif in ("cascade", "hills_mist"):
        _draw_mountain_ridge(draw, w, horizon_y + 10, int(h * 0.22), seed, mid)
        _draw_mountain_ridge(draw, w, horizon_y + 32, int(h * 0.14), seed + 7, fg)
        if motif == "cascade":
            fx = int(w * 0.58)
            for s in range(5):
                ox = fx + (s - 2) * 16
                draw.rectangle([ox - 4, horizon_y - 40, ox + 4, int(horizon_y + h * 0.22)], fill=_lerp_color(palette["water"], (235, 252, 255), 0.72))
    elif motif == "ghat_lamps":
        # Ghat steps + floating diya glow
        for step in range(5):
            y0 = horizon_y - 40 + step * 10
            draw.rectangle([0, y0, int(w * 0.45), y0 + 10], fill=_lerp_color(fg, (78, 42, 42), step * 0.15))
        for _ in range(28):
            lx = rng.randint(int(w * 0.15), int(w * 0.85))
            ly = rng.randint(horizon_y + 12, h - 25)
            draw.ellipse([lx - 4, ly - 3, lx + 4, ly + 3], fill=palette["sun"])
    else:
        _draw_mountain_ridge(draw, w, horizon_y + 12, int(h * 0.14), seed, mid)
        _draw_mountain_ridge(draw, w, horizon_y + 30, int(h * 0.08), seed + 9, fg)


def generate_all_assets(static_dir: str):
    """Generate hero (1280x720) and portrait card (540x720) backdrops for every theme."""
    hero_dir = os.path.join(static_dir, "images", "hero")
    card_dir = os.path.join(static_dir, "images", "cards")
    os.makedirs(hero_dir, exist_ok=True)
    os.makedirs(card_dir, exist_ok=True)

    for idx, (theme, pal) in enumerate(THEMES_PALETTE.items()):
        hero_path = os.path.join(hero_dir, f"{theme}.jpg")
        if not os.path.exists(hero_path):
            w, h = 1280, 720
            horizon_y = int(h * 0.60)
            img = Image.new("RGB", (w, h))
            _paint_sky(img, pal, w, h, horizon_y)
            img = _draw_sun_glow(img, pal, int(w * 0.62), int(horizon_y * 0.74), 56)
            _draw_motif(img, pal, w, h, horizon_y, seed=idx * 17 + 5)
            img.save(hero_path, "JPEG", quality=88, optimize=True)

        card_path = os.path.join(card_dir, f"{theme}.jpg")
        if not os.path.exists(card_path):
            w, h = 540, 720
            horizon_y = int(h * 0.56)
            img = Image.new("RGB", (w, h))
            _paint_sky(img, pal, w, h, horizon_y)
            img = _draw_sun_glow(img, pal, int(w * 0.54), int(horizon_y * 0.68), 44)
            _draw_motif(img, pal, w, h, horizon_y, seed=idx * 23 + 11)
            img.save(card_path, "JPEG", quality=88, optimize=True)
