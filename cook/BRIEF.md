# Brief: Paper Tide (Pass 1 — Static Hero)

- **Started:** 2026-12-28 00:41:53 +05:30
- **Hard cap:** 25 minutes (end by ~01:06 +05:30)
- **Deliverable:** Full-bleed 16:9 Vite + Three.js static hero section titled "PAPER TIDE", real 3D space ready for Pass 2 GSAP ScrollTrigger camera zoom/orbit to the side of the paper boat.
- **Reference:** `cook/refs/R01.jpg` (copied from `ref.jpg`, 848×1696 portrait, adapted to 16:9 by extending sky and glassy water horizontally without cropping the towering cumulus cloud).

## Hard Rules
- Pass 1 is STATIC ONLY (no scroll animations, no boat bobbing, no moving ripples).
- No flat 2D CSS background or naive SVG clouds: 3D sky dome + real 3D volumetric raymarched cumulus cloud field blended seamlessly into horizon fog.
- Real 3D folded paper boat mesh (crisp creases, subtle paper grain roughness, zero z-fighting, looks great from front, 3/4, and side close-up).
- Large water plane extending to horizon with real-time view-dependent planar reflection (Reflector pass) distorted by concentric ripples around the boat and soft horizontal wave slices breaking up the cloud reflection.
- Upper-left sun direction: warm-white sunlit left faces, cool slate-blue shadows (`#5C738A`), no harsh black shadows.
- Horizon around 50%–55% down viewport (target ~52%).
- Clean named camera rig (default hero position + target) for Pass 2 scroll animation.
- Ultra-minimal editorial UI: "PAPER TIDE" in upper sky, subtle top nav, one quiet scroll cue at bottom, nothing overlapping the boat or its reflection.
- NO dark gradient scrims over the sky, NO floating glassmorphic cards, NO generic SaaS badges.
- Zero external image/model/texture assets (everything procedural in code; system/web-safe or clean embedded CSS editorial font fallback — let's use bundled/Google Fonts optional or crisp serif stack so offline headless render still looks sharp!).

## Bar (stretch targets, 0–100 similarity to R01 in core region & mood)
- Composition: 92+ (16:9 adapted cleanly, horizon ~52%, monumental cloud uncropped, boat centered)
- Light: 92+ (upper-left sun, warm ivory highlights, `#5C738A` cool shadows, soft horizon haze)
- Color: 92+ (cerulean sky gradient, warm-white cloud peaks, deep marine foreground water)
- Materials: 92+ (crisp matte paper grain boat, glassy Fresnel water with sharp boat reflection & sliced cloud reflection)
- Detail density: 90+ (cauliflower cumulus billows, wispy upper cirrus specks, layered concentric ripples)
- Motion: N/A (Pass 1 static only)

## Permissions
- Local dev & build only. Local Playwright Chromium cache (`~/.cache/ms-playwright/chromium-1255`) available for headless rendering and visual comparison. No push/publish.
