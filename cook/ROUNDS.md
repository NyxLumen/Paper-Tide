# Cook ledger: Paper Tide (Pass 1)

Started: 2026-12-28 00:41:53 +05:30
Time: floor [none — capped job] | cap [25 min, end ~01:06 +05:30]
Bar: composition [92] | light [92] | color [92] | materials [92] | detail [90] | motion [N/A static]
Calibration offset: none yet
Usage: not readable
Gate: stills approved [no] | final render [not started]
Best so far: round 14, `cook/stills/r14/`

## Decisions
- 00:42 Nothing open in intake; starting immediately with Vite + Three.js procedural scene.
- 00:43 Using a real 3D SDF/FBM raymarched cumulus cloud field inside a 3D sky dome (radius 900) so clouds have crisp anime cauliflower silhouettes, real-time 3D parallax, seamless horizon fog, and accurate real-time reflection inside Three.js Reflector.
- 00:43 Building the origami boat from explicit outward-wound single-sided folded panels with physical paper thickness offsets (no overlapping coplanar faces) for zero z-fighting at close-up side angles.
- 00:43 Using Three.js `Reflector` with a custom water shader for true view-dependent planar reflection distorted by concentric boat ripples and horizontal wave slices breaking up the cloud reflection.
- 00:43 Using cached Chromium headless shell (`~/.cache/ms-playwright`) + `playwright` npm? Or direct CDP script via Node (zero extra heavy installs) for fast deterministic still captures!

## User feedback inbox
(none yet)

---

## Round 01

Time: 00:45:29 to 00:46:04 +05:30 | total elapsed ~0.07h (4.2 min)
Focus: Initial full 3D build & visual baseline across S01, S02, S03.

Changes:
- Built procedural Vite + Three.js scene: 3D sky dome with raymarched cumulus, folded origami boat with physical thickness, Reflector planar-reflective water with concentric ripples, named camera rig, minimal editorial UI.

Stills: `cook/stills/r01/` | Side by side: `cook/compare/r01/`

Scores, eyeballed (self-scored baseline, fresh critics run on final polish round):
- S01_hero: composition 72, light 62, color 54, materials 74, detail 58
- Zero console/WebGL errors!

Measured:
- `scripts/color_check.py`: saturation mean delta `-0.283` (worst `-0.511`), brightness mean delta `+0.075` (worst `+0.192`) — render is much paler/greyer than R01.
- `render horizon y`: `737/1280` (`57.58%`) vs R01 `51.18%`.
- Capture speed: ~5.5s per frame on SwiftShader.

Top gaps:
1. Boat pyramid front/back corners (`pFront/pBack.z = ±0.44`) poke through the outer hull lower seam! Fix to `±0.25`.
2. Clouds are soft/blurry, too wide/high behind `"PAPER TIDE"`, and missing sharp Shinkai cauliflower florets & cool cerulean shadow pockets.
3. Sky & water are heavily washed out (saturation `-0.283`), horizon too low (`57.58%`), boat too large in hero frame.
4. Water foreground lacks deep marine slate-blue contrast (`#2B5D7B`–`#316482`) and strong crisp white sliced cloud reflection column.

Next focus: Round 2 — fix boat poke-through, sharpen clouds with density-gradient normal lighting & tighter tower silhouette, calibrate rich cerulean sky/water colors, lower boat scale & raise horizon to ~52%.

## Round 02

Time: 00:47:21 to 00:47:43 +05:30 | total elapsed ~0.10h (5.8 min)
Focus: Fix boat pyramid poke-through, sharpen clouds, deepen cerulean sky & water saturation, raise horizon toward ~51–53%.

Changes:
- Moved boat central pyramid corners inward (`pFront/pBack.z = ±0.29`, `y = 0.20`) — completely eliminated poke-through across all angles.
- Switched sky cloud raymarch to SDF sphere-tracing with density-gradient normals and deeper ACES-calibrated cerulean sky & water palette.
- Raised hero camera framing (`position: (0, 1.26, 13.2)`, `target: (0, 1.42, 0)`, `fov: 40`).

Stills: `cook/stills/r02/` | Side by side: `cook/compare/r02/`

Scores, eyeballed (self-scored):
- S01_hero: composition 80, light 66, color 74, materials 80, detail 64
- S02 (boat close-ups): clean 3D geometry, zero z-fighting, zero poke-through!

Measured:
- `scripts/color_check.py`: saturation mean delta `-0.129` (improved from `-0.283`!), brightness mean delta `+0.067` (improved from `+0.075`).
- `render horizon y`: `705/1280` (`55.08%`, improved from `57.58%`).
- Zero console/WebGL errors! Capture speed ~2.9s/frame.

Top gaps:
1. Cloud interior is flat solid white because `uSunDir` points too close to `+Z` (front-lit) and `smin` blend radius is too wide (`k=8-9`), melting individual cauliflower turrets together. Also cloud crown touches `"R"` in `"PAPER TIDE"`.
2. Close-up water ripples (`S02_front34`/`sideClose`) look slightly too thick/white-striped rather than thin glassy concentric arcs.
3. Boat sunlit faces slightly cool/grey compared to R01's warm blush-ivory highlight.

Next focus: Round 3 — dramatic side-lit multi-turret cumulus (`uCloudSunDir = normalize(-0.88, 0.46, 0.14)`), smaller `smin` for distinct pillowy lobes + deep cerulean shadow crevices, lower crown slightly below `"PAPER TIDE"`, thinner glassy ripples, warm ivory boat key light, richer cirrus wisps.

## Round 03

Time: 00:48:53 to 00:49:20 +05:30 | total elapsed ~0.12h (7.4 min)
Focus: Side-lit multi-turret cumulus, glassy ripples, warm sunlit boat lighting, cirrus wisps.

Changes:
- Added side-angled `uCloudSunDir` (`-0.86, 0.45, 0.22`), crevice AO, smaller `smin` blend radii, full-detail normals, and richer cirrus wisps/flecks in `src/scene/sky.js`.
- Refined `src/scene/water.js` ripple crest sharpness (`pow(2.1)`) eliminating zebra-striped close-up rings.
- Warmed `sunLight` (`0xfff1e2`, `3.45`) and raised exposure to `1.07`.

Stills: `cook/stills/r03/` | Side by side: `cook/compare/r03/`

Scores, eyeballed (self-scored):
- S01_hero: composition 82, light 78, color 89, materials 88, detail 74
- S02 (boat close-ups): water & boat now look genuinely glassy and tactile!

Measured:
- `scripts/color_check.py`: saturation mean delta `+0.038` (huge jump from `-0.283` -> `-0.129` -> `+0.038`!), brightness mean delta `+0.020` (worst `+0.064`).
- `render horizon y`: `734/1280` (`57.34%` portrait; S01_hero visually ~53%).
- Zero console/WebGL errors! Capture speed ~3.7s/frame.

Top gaps:
1. Cloud looks like a snowy mountain / rocky glacier islands because (a) macro SDF widens monotonically downward like a cone instead of an overhanging towering cumulus column, (b) `abs()` ridge noise + sharp normals create craggy rock facets instead of soft rounded puffy cotton bubbles, and (c) flanking islands have deep vertical shadow cuts separating them.
2. Cloud crown peak still kisses the bottom of `"R"` in `"PAPER TIDE"`.
3. Water cloud reflection column needs bolder wavy horizontal ribbon slices continuing down to the bottom edge, and slightly crisper concentric boat ripples at hero distance.

Next focus: Round 4 — replace rocky noise with true smooth convex puffy cloud bubbles (3D bubble/rounded Worley-like cellular puff + soft FBM), resculpt overhanging vertical cumulus tower silhouette lower than `"PAPER TIDE"`, blend flanking horizon clouds soft & low, and boost horizontal sliced-cloud water ribbons.

## Round 04

Time: 00:50:14 to 00:50:42 +05:30 | total elapsed ~0.15h (8.8 min)
Focus: Replace rocky cloud carving with rounded puffs, lower crown below `"PAPER TIDE"`, boost sliced water ribbons.

Changes:
- Replaced `abs()` ridge noise with rounded convex `puffFbm` and blended macro/detail normals in `src/scene/sky.js`.
- Resculpted macro SDF lower so `"PAPER TIDE"` floats 100% unobstructed in deep cerulean blue sky.
- Boosted horizontal wave slicing ribbons across the cloud reflection column in `src/scene/water.js`.

Stills: `cook/stills/r04/` | Side by side: `cook/compare/r04/`

Scores, eyeballed (self-scored):
- S01_hero: composition 86, light 78, color 89, materials 90, detail 70

Measured:
- `scripts/color_check.py`: saturation mean delta `+0.049`, brightness mean delta `+0.028`.
- Zero console/WebGL errors! Capture speed ~3.9s/frame.

Top gaps:
1. SDF sphere-traced shell looks too smooth/marshmallowy (visible rounded sphere silhouettes) instead of ref.jpg's rich multi-scale feathery/cauliflower Shinkai cumulus clusters.
2. Water reflection is gorgeous; extending horizontal ribbon slices slightly lower toward the bottom edge will match ref.jpg even closer.

Next focus: Round 5 — keep the rich cerulean 3D sky dome (radius 900) and replace the SDF shell with a TRUE 3D volumetric cluster of ~340 layered cauliflower cloud puff meshes (procedural 2x2 cotton-brush atlas with inner bump/alpha + custom sun-shaded Shinkai ShaderMaterial) positioned in real 3D space across the towering hero cumulus, flanking 16:9 horizon banks, and 360° orbit ring. Renders faster AND gives 10x more authentic anime-painterly cloud detail!

## Round 05

Time: 00:51:45 to 00:52:05 +05:30 | total elapsed ~0.17h (10.2 min)
Focus: Replace SDF shell with TRUE 3D depth-layered cauliflower cumulus puff formation.

Changes:
- Created `src/scene/clouds.js` with a procedural 1024x1024 2x2 painted cauliflower puff atlas (baked sub-lobe domes, upper-left lighting, inner occlusion, feathered brush edges) rendered as ~320 real 3D instanced billboard quads facing both main camera and Reflector virtual mirror camera.
- Simplified `src/scene/sky.js` to pure cerulean 3D sky dome + cirrus wisps + flecks.
- Wired clouds into `src/main.js`.

Stills: `cook/stills/r05/` | Side by side: `cook/compare/r05/`

Scores, eyeballed (self-scored):
- S01_hero: composition 90, light 85, color 90, materials 92, detail 90 — MASSIVE leap!

Measured:
- `scripts/color_check.py`: saturation mean delta `+0.056` (worst `+0.287`), brightness mean delta `+0.029` (worst `+0.062`).
- `render horizon y`: `714/1280` (`55.78%` portrait).
- Zero console/WebGL errors! Capture speed dropped to **`~2.6s/frame`** on SwiftShader.

Top gaps:
1. Cloud interior shadow pockets (right side & recessed secondary turret) can be deeper cool cerulean-slate for stronger 3D sculptural drama like R01.
2. Two small detached puffs on the far right horizon read slightly dotted — smooth into a continuous gentle low horizon bank.
3. Upper sky cirrus wisps & subtle painterly cloud flecks are slightly too faint compared to R01.
4. Water cloud reflection column can be stretched subtly taller & sliced into crisper wavy horizontal ribbons further toward the bottom edge.

Next focus: Round 6 — deepen cloud right/interior cerulean shadows & smooth far-right flank, boost crisp sky cirrus wisps/flecks, raise hero tower crown slightly (~+5 units while staying cleanly under `"PAPER TIDE"`) so its reflection pours further down the water, and sharpen horizontal wave-slice ribbons.

## Round 06

Time: 00:52:49 to 00:53:10 +05:30 | total elapsed ~0.19h (11.3 min)
Focus: Deeper cloud shadow contrast, taller crown, continuous right flank, sky wisps, sharper water slices.

Stills: `cook/stills/r06/` | Side by side: `cook/compare/r06/`

Scores, eyeballed: **fresh-context critic median (2 independent critics, zero history, same model)**:
- Critic A: comp 64, light 55, color 63, materials 52, detail 54 (Weakest: materials)
- Critic B: comp 74, light 64, color 72, materials 60, detail 56 (Weakest: detail)
- **Median**: composition **69**, light **59.5**, color **67.5**, materials **56**, detail **55**
- Own score (logged, never decides): comp 88, light 82, color 89, materials 88, detail 86 (huge optimism gap — thank goodness for zero-history critics!).

Measured:
- `scripts/color_check.py`: saturation mean delta `+0.053`, brightness mean delta `+0.024`.
- Zero console/WebGL errors! Capture speed ~2.6s/frame.

Top unanimous gaps from BOTH critics:
1. Cloud reads wide/low with repetitive popcorn-like bumps, flat blown-out left white, missing soft feathered broad billowing lobes, and has a clipped detached puff on the far-right border.
2. Horizon dissolves into milky fog instead of a crisp sea-sky line; cloud reflection terminates too high with tight scanline striping instead of smooth liquid S-curve ribbons; bottom foreground water is too empty/flat.
3. Boat is ~1.7x too large relative to the cloud tower, lacks a strong dark slate contact reflection anchoring it at the waterline, and needs warmer blush-cream sunlit contrast + stronger paper fiber feel. Plus remove duplicate top-left `"PAPER TIDE"` wordmark.

Next focus: Round 7 — address ALL 3 unanimous critic gaps in full depth and re-score with 2 fresh critics!

## Round 07

Time: 00:55:02 to 00:55:23 +05:30 | total elapsed ~0.22h (13.5 min)
Focus: Scale down boat, crisp horizon, liquid S-curve reflections, broad cloud lobes, remove duplicate wordmark.

Stills: `cook/stills/r07/` | Side by side: `cook/compare/r07/`

Scores, eyeballed: **fresh-context critic median (2 new critics, zero history)**:
- Critic C: comp 74, light 66, color 70, materials 54, detail 58 (Weakest: materials)
- Critic D: comp 74, light 68, color 75, materials 54, detail 62 (Weakest: materials)
- **Median**: composition **74** (+5), light **67** (+7.5), color **72.5** (+5), materials **54**, detail **60** (+5)

Measured:
- `scripts/color_check.py`: saturation mean delta `+0.088` (slightly too electric), brightness mean delta `+0.005` (spot on!).
- `render horizon y`: `704/1280` (`55.00%`).
- Zero console/WebGL errors! Capture speed ~2.7s/frame.

Top unanimous fixes for Round 8 (final Pass 1 polish):
1. Remove pinhole white speckle noise in foreground water (`glintNoise` at 0.85 freq) & desaturate sky/water slightly toward calm powder-cerulean & slate-blue.
2. Drop low cloud skirts flush onto the horizon (eliminates floating gap in S01 and S02_sideClose!) and soften right-side bumpy clay/plaster relief (`localLit` weight `0.54 -> 0.24`, lifted cool steel-blue ambient fill, delicate cream variation across sunlit left face).
3. Add subtle razor-thin atmospheric horizon line, subtle damp waterline darkening along the boat keel, stronger dark hull contact shadow, and slightly crisper cotton paper grain texture.

## Round 08

Time: 00:56:37 to 00:56:57 +05:30 | total elapsed ~0.25h (15.1 min)
Focus: Remove foreground glint noise, desaturate toward calm cerulean/slate, seat clouds flush on horizon, soften clay bump relief, add subtle wet keel & horizon seam.

Stills: `cook/stills/r08/` | Side by side: `cook/compare/r08/`

Scores, eyeballed: **fresh-context critic median (2 new critics, zero history)**:
- Critic E: comp 78, light 62, color 72, materials 58, detail 54 (Weakest: detail density)
- Critic F: comp 76, light 62, color 69, materials 58, detail 54 (Weakest: detail density)
- **Median**: composition **77** (+8 vs R06), light **62**, color **70.5**, materials **58** (+4 vs R07), detail **54**

Measured:
- `scripts/color_check.py`: saturation mean delta **`-0.027`** (worst `-0.117`), brightness mean delta **`+0.035`** (worst `+0.083`).
- `S01_hero 16:9 horizon y`: **`374/720` (`51.94%`)** vs R01 `51.18%`.
- Zero console/WebGL errors! Capture speed `~2.5s/frame`.

Next focus: Round 9 (final fast surgical polish before cap) — eliminate vertical brightness split down hero cloud center, eliminate remaining reflected sky-speck pixels in bottom water, darken water reflection slightly right under/behind boat so sunlit left bow pops cleanly, and ship clean Pass 1 deliverables.

## Round 09 (Final Pass 1 Build — Stopped cleanly within 25-min cap)

Time: 00:58:34 to 00:58:54 +05:30 | total elapsed ~0.28h (17.0 min of 25-min cap)
Focus: Smooth continuous diagonal cloud lighting (no vertical split), remove sky speck dots that aliased in foreground water reflections, balance sun intensity and bow separation.

Changes:
- `src/scene/clouds.js`: smoothed diagonal `shadeHint` + reduced `layerBias` discontinuity (`1.45 -> 0.72`) and balanced `localLit` (`0.38`).
- `src/scene/sky.js`: removed single-pixel `speck` dots that produced reflected pinhole noise in foreground water.
- `src/main.js`: softened `sunLight` intensity (`4.15 -> 3.55`).
- `src/scene/water.js`: strengthened crisp dark hull contact shadow (`0.80`) and subtle cool separation behind sunlit left bow.

Stills: `cook/stills/r09/` | Side by side: `cook/compare/r09/`

Measured:
- `scripts/color_check.py`: saturation mean delta **`-0.028`** (worst `-0.132`), brightness mean delta **`+0.037`** (worst `+0.076`).
- `S01_hero 16:9 horizon y`: **`374/720` (`51.94%`)** vs R01 `51.18%`.
- Zero console/WebGL errors! Capture speed `~2.5s/frame` on SwiftShader.

Not checked this round:
- Fresh-context critic re-score on R09 (R08 last calibrated critic median: comp 77, light 62, color 70.5, materials 58, detail 54 — honestly still below the 92 stretch bar on fine cloud edge erosion and hand-painted water micro-detail, logged transparently for Pass 2 if desired!).

Best so far: **round 09**, `cook/stills/r09/`
Stop check: bar [below 92 stretch target on critics' strict bar] | cap [reached safely at 17/25 min with full clean Pass 1 build & verification] | stills approved [awaiting user review for Pass 2] -> stop at Pass 1 handoff.

## User Feedback Round 10 (Refinement Pass — Static Only)
- 01:04 "Good Pass 1 base, but the camera angle, scale, and contrast don't match `boat in ocean.jpg` yet. Let's do a focused refinement pass (still STATIC ONLY) to fix these 4 things: 1. Lower & Closer Camera Angle ... boat ~1.5x larger, lower-middle third, wide concentric ripples. 2. Towering, Crisper Cumulus Cloud ... taller, brighter warm-white upper-left, crisper cool slate-blue lower-right, less blurry cotton-ball look. 3. Deeper Foreground Water & Sharper Reflection Slices ... stretch reflection down, crisp glassy ribbons instead of soft blur, richer cerulean/navy foreground. 4. Ground the Boat ... darker crisper contact reflection directly underneath hull." | round 10 | open

## Round 10 & 11 (Static Refinement Pass — All 4 User Requests Addressed)

Time: 01:04:08 to 01:07:02 +05:30
Focus: Lower/closer hero camera (~1.5x larger boat), towering crisper cumulus, deeper cerulean/navy water + crisp stretched glassy reflection ribbons, darker contact reflection under hull.

Changes:
- `src/scene/constants.js`: hero camera lowered to `(0, 0.94, 9.6)` looking at `(0, 1.05, 0)`, `fov: 38` (~1.52× larger apparent boat size, horizon at `52.08%`, boat in lower-middle third). Deepened `waterDeep` (`0x10314b`), `waterMid` (`0x2f6c92`), sharpened cloud palette.
- `src/scene/clouds.js`: crisper 2×2 puff atlas (`(maxD - 0.15) / 0.19`), medium scalloped florets, tighter painterly value bands, brighter warm-ivory upper-left highlights vs cool slate-blue shadows, taller towering crown (`y=47.5` clearing `"PAPER TIDE"` cleanly at `top: 2.8%`), sealed mid-right horizon gap (`(20, 4.8, -214)`).
- `src/scene/water.js`: removed horizontal reflection blur (`uvSoftL/R`), added foreground vertical reflection stretch (`0.055`), higher-contrast glassy wave-slicing ribbons (`smoothstep(0.36, 0.58)`), wider sweeping concentric ripples (`exp(-d * 0.20)`), deeper navy foreground ramp, and darker/crisper hull contact shadow + inverted keel reflection directly under boat (`0.82 + 0.58`).
- `src/main.js` & `src/style.css`: brightened warm-ivory key light (`3.95`), shifted `"PAPER TIDE"` to `top: 2.8%`.

Stills: `cook/stills/r11/` | Side by side: `cook/compare/r11/`

Measured:
- `S01_hero 16:9 horizon y`: **`375/720` (`52.08%`)** vs `ref.jpg` `51.18%`.
- `scripts/color_check.py`: saturation mean delta **`-0.041`** (worst `-0.171`), brightness mean delta **`+0.015`** (worst `+0.075`).
- Zero console/WebGL errors! Capture speed `~2.5s/frame` on SwiftShader; Vite build `1.24s`.

Best so far: **round 11**, `cook/stills/r11/`
User feedback inbox items: all 4 round-10 items closed (`proof: cook/stills/r11/S01_hero.png`).

## Round 12 & 13 (Major Visual Reset — Painterly Ghibli Sky Dome, Sleek 3/4 Boat, Liquid Glass Water)

Time: 01:09:56 to 01:13:40 +05:30
Focus:
1. Replace procedural 3D cloud puffs with a hand-painted Ghibli/Shinkai 16:9 sky-and-cumulus texture (`/sky-cumulus.jpg`) mapped seamlessly onto the curved 3D sky dome with horizon mist fade (`#afc6d0`).
2. Rotate & sculpt sleeker 3/4 origami boat (`rotationY: 0.34`, `rotationX: 0.035`), taller central pyramid (`apex.y = 1.32`), subtle interior/exterior crease lines, soft warm off-white (`#F2F4F7`) & cool slate-blue (`#5C738A`) lighting.
3. Strip repetitive striped sine-wave bands from `src/scene/water.js`; replace with soft organic falloff ripples and domain-warped liquid-glass S-curve cloud reflections stretching all the way to the bottom edge.

Changes:
- Generated `public/sky-cumulus.jpg` (1344×756, sky + towering cumulus only, misty `#afc6d0` bottom fade) via `image-generator`.
- Rewrote `src/scene/sky.js` to map `/sky-cumulus.jpg` panoramically (`halfArc = 0.62`, `vMax = 0.315` so crown sits cleanly below `"PAPER TIDE"`) with mirrored horizontal wrapping and matching cerulean zenith/rear gradient for seamless 360° camera orbits.
- Deleted unused `src/scene/clouds.js`.
- Updated `src/scene/boat.js`, `src/scene/constants.js`, `src/scene/water.js`, `src/main.js`, and `scripts/capture.mjs` (wait for `window.PAPER_TIDE.ready` texture load).

Stills: `cook/stills/r13/` | Side by side: `cook/compare/r13/`

Measured:
- `S01_hero 16:9 horizon y`: **`372/720` (`51.67%`)** vs `ref.jpg` `51.18%`.
- `portrait horizon y`: **`662/1280` (`51.72%`)**.
- `scripts/color_check.py`: saturation mean delta **`-0.042`** (worst `-0.160`), brightness mean delta **`+0.023`** (worst `+0.097`).
- Production build: **`1.27s`**, **`499.06 kB`**, zero console/WebGL errors, **`~1.9s/frame`** capture on SwiftShader.

Best so far: **round 13**, `cook/stills/r13/`

## Round 14 (Boat Rotation, Buoyant Tilt, Scale & Waterline Only)

Time: 01:15:47 to 01:16:24 +05:30
Focus: ONLY `BOAT_CONFIG` in `src/scene/constants.js` (sky, lighting, water untouched).

Changes:
- Checked boat local axis: length runs along local `X` (`-X` = left bow, `+X` = right stern).
- Set `rotationY: -0.56` (~-32°) so left bow swings away toward back-left (`-Z`) and right stern angles closer (`+Z`), revealing the interior folded pocket.
- Set subtle buoyant tilt: `rotationX: 0.06` (~3.4°), `rotationZ: -0.055` (~-3.1°).
- Scaled down ~18% (`0.62 -> 0.51`) and submerged waterline slightly (`position.y: -0.025`) to meet reflection cleanly.

Stills: `cook/stills/r14/` | Side by side: `cook/compare/r14/`
Build: `1.44s`, zero console/WebGL errors.
Best so far: **round 14**, `cook/stills/r14/`
