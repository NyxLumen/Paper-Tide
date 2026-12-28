import numpy as np
from PIL import Image

HERO_PATH = "/home/lumen/Code/Paper-Tide/public/sky-cumulus.jpg"
SIDE_PATH = "/home/lumen/.gemini/antigravity/brain/686dbc92-a79f-46ee-9f83-0719f3aab2e2/sky_side_horizon_1798434993167.jpg"
REAR_PATH = "/home/lumen/.gemini/antigravity/brain/686dbc92-a79f-46ee-9f83-0719f3aab2e2/sky_rear_horizon_v2_1798434960154.jpg"

OUT_PANO = "/home/lumen/Code/Paper-Tide/public/sky-360.jpg"

def load_rgb(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)

hero = load_rgb(HERO_PATH)
side_r = load_rgb(SIDE_PATH)
rear = load_rgb(REAR_PATH)
side_l = np.fliplr(side_r)
rear_flip = np.fliplr(rear)

# Match sky tone cleanly across panels using top 12% mean color
def match_sky_tone(img, ref):
    ref_top = ref[:80].mean(axis=(0, 1))
    img_top = img[:80].mean(axis=(0, 1))
    gain = np.clip(ref_top / np.maximum(img_top, 1.0), 0.90, 1.12)
    return np.clip(img * (0.40 + 0.60 * gain), 0, 255)

side_r = match_sky_tone(side_r, hero)
side_l = match_sky_tone(side_l, hero)
rear = match_sky_tone(rear, hero)
rear_flip = match_sky_tone(rear_flip, hero)

# Pure seamless 360° horizon sky belt (6144 x 720) — ZERO np.roll, ZERO internal seams!
# Each panel spans ~56° wide (matching the camera's 51° horizontal FOV) so clouds stay
# tall and airy instead of stretched/squished vertically.
W, H = 6144, 720
acc = np.zeros((H, W, 3), dtype=np.float32)
wt = np.zeros((H, W, 1), dtype=np.float32)

# Smoothstep-cosine blend window with long feather tails so NO visible vertical crease occurs
def blend_weight(target_w, edge=0.22):
    x_norm = np.linspace(-1.0, 1.0, target_w, dtype=np.float32)
    t = np.clip((np.abs(x_norm) - edge) / (1.0 - edge), 0.0, 1.0)
    # Quintic smoothstep (zero 1st AND 2nd derivative at both ends -> zero seam!)
    return 1.0 - (t * t * t * (t * (t * 6.0 - 15.0) + 10.0))

def place_panel(img, center_x, target_w, edge=0.22):
    resized = np.asarray(
        Image.fromarray(img.astype(np.uint8)).resize((target_w, H), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    alpha_x = blend_weight(target_w, edge=edge)
    xs = (np.arange(target_w) + int(round(center_x - target_w / 2))) % W
    acc[:, xs, :] += resized * alpha_x[None, :, None]
    wt[:, xs, 0] += alpha_x[None, :]

# 8 panels spaced every 768px (W / 8), panel_w = 1080 -> 312px+ quintic overlap between every neighbor
step = W // 8  # 768
place_panel(rear,      0 * step, 1080, edge=0.20)  # Rear wrap seam (u = 0 / 1)
place_panel(side_l,    1 * step, 1080, edge=0.20)
place_panel(rear_flip, 2 * step, 1080, edge=0.20)  # Left 90°
place_panel(side_r,    3 * step, 1080, edge=0.20)  # Hero left flank
place_panel(hero,      4 * step, 1020, edge=0.34)  # Hero towering cumulus dead-center (u = 0.5)
place_panel(side_l,    5 * step, 1080, edge=0.20)  # Hero right flank
place_panel(rear,      6 * step, 1080, edge=0.20)  # Right 90°
place_panel(side_r,    7 * step, 1080, edge=0.20)

belt = acc / np.maximum(wt, 1e-4)

# Softly blend the very bottom 8% into exact #afc6d0 misty horizon color
horizon_col = np.array([175.0, 198.0, 208.0], dtype=np.float32)
bot_rows = int(H * 0.08)
bot_fade = np.linspace(1.0, 0.0, bot_rows, dtype=np.float32)[:, None, None]
bot_fade = bot_fade * bot_fade * (3.0 - 2.0 * bot_fade)
belt[-bot_rows:] = belt[-bot_rows:] * bot_fade + horizon_col[None, None, :] * (1.0 - bot_fade)

# Compute exact top edge mean color to match sky.js zenith seamlessly
top_mean = belt[:12].mean(axis=(0, 1))
seam_delta = np.abs(belt[:, 0] - belt[:, -1]).mean()
print(f"sky-360 wrap seam mean RGB delta: {seam_delta:.3f}")
print(f"sky-360 top edge mean RGB: ({top_mean[0]:.1f},{top_mean[1]:.1f},{top_mean[2]:.1f}) hex=#{int(top_mean[0]):02x}{int(top_mean[1]):02x}{int(top_mean[2]):02x}")

Image.fromarray(np.clip(belt, 0, 255).astype(np.uint8)).save(OUT_PANO, quality=92, optimize=True)
print(f"wrote {OUT_PANO} ({W}x{H})")

# === Extract 3 soft-feathered alpha drifting cloud cards (clean sky-key + gaussian feather, zero streaks) ===
from PIL import ImageFilter

def extract_cloud_card(src_img, crop_box, out_path):
    y_a, y_b, x_a, x_b = crop_box
    crop = src_img[y_a:y_b, x_a:x_b].copy()
    ch, cw, _ = crop.shape

    # Sample actual sky gradient from the source panel rows directly using the most blue-saturated pixels in each row
    src_crop_rows = src_img[y_a:y_b]
    sr, sg, sb = src_crop_rows[..., 0], src_crop_rows[..., 1], src_crop_rows[..., 2]
    src_sat = (sb - sr) / np.maximum(sb, 1.0)
    # Per-row sky reference = mean of the top-20% most blue-saturated pixels in that row
    sky_grad = np.zeros((ch, 3), dtype=np.float32)
    for y in range(ch):
        thresh = np.percentile(src_sat[y], 82)
        mask = src_sat[y] >= thresh
        sky_grad[y] = src_crop_rows[y, mask].mean(axis=0)

    r, g, b = crop[..., 0], crop[..., 1], crop[..., 2]
    blue_sat = (b - r) / np.maximum(b, 1.0)
    sky_blue_sat = (sky_grad[:, 2] - sky_grad[:, 0]) / np.maximum(sky_grad[:, 2], 1.0)
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    sky_luma = (0.299 * sky_grad[:, 0] + 0.587 * sky_grad[:, 1] + 0.114 * sky_grad[:, 2]) / 255.0

    # Cloud pixels are distinctly LESS blue-saturated OR brighter than the actual sky at that exact row
    sat_diff = sky_blue_sat[:, None] - blue_sat
    luma_diff = luma - sky_luma[:, None]

    # Strict sky rejection so zero blue sky halo sneaks into drifting cards
    raw = np.clip(sat_diff * 5.2 + np.maximum(0.0, luma_diff) * 3.8 - 0.16, 0.0, 1.0)
    alpha = np.clip((raw - 0.22) / 0.36, 0.0, 1.0)

    # Smooth tiny speckles and soften silhouette edge
    a_img = Image.fromarray((alpha * 255.0).astype(np.uint8), mode="L")
    a_img = a_img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5))
    a_img = a_img.filter(ImageFilter.GaussianBlur(radius=2.0))
    alpha = np.asarray(a_img, dtype=np.float32) / 255.0
    alpha = np.clip((alpha - 0.10) / 0.72, 0.0, 1.0)

    # Soft elliptical border feathering so zero hard edges ever appear on drifting planes
    fx = np.linspace(-1.0, 1.0, cw, dtype=np.float32)
    fy = np.linspace(-1.0, 1.0, ch, dtype=np.float32)
    ex = np.clip((1.0 - np.abs(fx)) / 0.26, 0.0, 1.0)
    ey_top = np.clip((1.0 + fy) / 0.20, 0.0, 1.0)
    ey_bot = np.clip((1.0 - fy) / 0.34, 0.0, 1.0)
    border = (ex[None, :] * ey_top[:, None] * ey_bot[:, None]) ** 0.85
    alpha = alpha * border
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)

    # Remove any cool blue fringe on semi-transparent borders
    fringe = np.clip((0.60 - alpha) / 0.60, 0.0, 1.0)[..., None]
    out_rgb = crop * (1.0 - fringe * 0.45) + np.array([235.0, 241.0, 245.0], dtype=np.float32) * (fringe * 0.45)

    rgba = np.zeros((ch, cw, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(rgba, mode="RGBA").save(out_path, optimize=True)
    print(f"wrote {out_path} ({cw}x{ch})")

extract_cloud_card(side_r, (390, 710, 700, 1300), "/home/lumen/Code/Paper-Tide/public/cloud-drift-1.png")
extract_cloud_card(side_r, (430, 710, 30, 620), "/home/lumen/Code/Paper-Tide/public/cloud-drift-2.png")
extract_cloud_card(rear, (380, 700, 560, 1240), "/home/lumen/Code/Paper-Tide/public/cloud-drift-3.png")
