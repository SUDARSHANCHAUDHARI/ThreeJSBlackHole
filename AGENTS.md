# ThreeJSBlackHole Repository Instructions

## Scope

ThreeJSBlackHole is a single static page, `index.html`, plus the six Milky Way cube-map faces in `textures/`, with no build step. Node checks live in `checks/`. Its runtime is three.js r170 (ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- The light bending stays physical: rays follow `x'' = -1.5 h² x / r⁵` with rs = 1. The shadow edge must stay at impact parameter 3√3/2 ≈ 2.598 rs, and a ray passing at 30 rs must bend by about 0.0699 rad.
- The disk runs from 3 rs (innermost stable orbit, gas at 0.5c) to 14 rs. Its colour comes from the blackbody function `planckRGB`, not a hand-picked palette.
- Turning Doppler beaming off removes only the Doppler factor; gravitational redshift stays.
- The sky is the three.js "MilkyWay" cube map, loaded by `CubeTextureLoader` from `textures/` by relative path in three.js face order (`SKY_FACES`: px, nx, py, ny, pz, nz → `dark-s_px.jpg` …) as sRGB; keep the files next to `index.html`. Escaping rays sample it through `cubeDir()`, which flips x as three.js's own background shader does for image cube maps, so the sky is not mirrored.
- Drag, arrow keys, wheel, pinch and `+`/`-` all work. Any input pauses the auto-drift for 4 seconds.
- The hamburger button opens and closes the settings with correct `aria-expanded`.
- `prefers-reduced-motion` stops the gas and the auto-drift.
- `state.gasTime` wraps at `GAS_WRAP`, a whole number of turns at the inner edge (216 of them, about 2.8 h). The shader turns the gas with `phi - 0.7071 * pow(r, -1.5) * uTime`, and an ever-growing `uTime` loses its low bits in a float32 uniform. `GAS_K_IN` must stay equal to the shader's `0.7071`; `physics-check.mjs` asserts that, and that the wrap is continuous at `R_IN`.
- `SKY_GAIN` is measured, not guessed, and 2.0 is **correct** — do not raise it on the grounds that the sky looks dark. The faces' mean linear luminance runs 1.4e-4 to 8.8e-3, but that is what a star field is; the brightest star is 4.5e-1, which at this gain reads 204/255 after exposure and ACES and clears the bloom threshold. Raising the gain clips the stars without making empty sky visible. `checks/sky-gain-check.mjs` re-derives all of this from the actual JPEGs; run it if the cube map is ever replaced.
- One ray per pixel is what aliases near the photon ring, because the capture test is a step function. MSAA cannot help: the scene is a single full-screen quad, so there are no geometry edges — `antialias: false` on the renderer is not the cause. The `sharp` quality preset supersamples (at least 1.5×) and is the antialiased option; `balanced` deliberately does not, because the cost is the square of the pixel ratio on a 360-step ray marcher.
- When WebGL is unavailable, the page shows the `#nogl` message instead of a blank screen.
- The owner approved the current look on 2026-11-11. Change it only when asked, one part at a time.

## Verification

Syntax-check the module script before committing:

```sh
awk '/<script type="module">/{f=1;next}/<\/script>/{f=0}f' index.html > /tmp/blackhole-check.mjs && node --check /tmp/blackhole-check.mjs
```

The Node checks live in `checks/`. Run everything below from `checks/`. First fetch the vendor file into `checks/vendor/` (ignored by Git):

```sh
curl --create-dirs -fsSLo vendor/three.module.js https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js
```

Then run each check and its control:

```sh
node physics-check.mjs     # exit 0: shadow edge at b = 2.598, deflection 0.0699 rad at b = 30, ISCO speed 0.5c
node control-wrong.mjs     # exit 1: same integrator with a wrong constant (-1.0 instead of -1.5)
node sky-check.mjs         # exit 0: cubeDir() in ../index.html picks the same face and texel as three.js's background, not mirrored; face order ok
node control-sky.mjs       # exit 1: same check with the x flip removed
node sky-gain-check.mjs    # exit 0: decodes the six faces to linear light and checks SKY_GAIN puts the stars at 204/255 and over the bloom threshold without clipping
node sky-gain-check.mjs --control   # exit 1: gain 32, which drives the stars to 15.8 and clips the star field
```

`physics-check.mjs` still copies the shader's integrator, because GLSL cannot run here — but check 0 reads `index.html` and pins every expression the copy mirrors, so a change to the ray maths fails the check instead of passing unnoticed. If you change the shader, update the copy **and** the pinned strings together. Run the sky check when `cubeDir()` or `SKY_FACES` changes, and `sky-gain-check.mjs` when the cube map is replaced.

`sky-gain-check.mjs` needs macOS `/usr/bin/sips` to turn the JPEGs into BMPs it can parse; there is no JPEG decoder in this repo.

A shader or WebGL error does not show up in these checks. It only appears in the browser console, so serve the folder (`python3 -m http.server`) and ask the owner to confirm the render. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12; nothing has been fixed. Parked until the owner finishes his manual test. Fix only what he confirms on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- Flicker (verified cause, look unconfirmed): `antialias:false`, one ray per pixel and bloom, so sub-pixel detail near the photon ring sparkles as the camera drifts. **Partly addressed 2026-12-04, and one premise corrected:** `antialias: false` is not the cause — the scene is a single full-screen quad, so MSAA has no geometry edges to work on and turning it on would cost memory and change nothing. The cause is one ray per pixel against a step-function capture test. `sharp` now supersamples at a minimum of 1.5× (2.25× the rays) where before it did nothing at all on a 1× display, so there is a working antialiased setting; `balanced` is unchanged on purpose. **Still open for the default view**, and a proper fix is either 4× rays everywhere or jittered temporal accumulation with reprojection — neither of which can be judged without running it on hardware.
- Flicker (low): `textureCube` mip jump gives a crawling grey rim at the shadow edge — **still open**, and it needs the browser: near the shadow edge neighbouring pixels have wildly different ray directions, so `fwidth` is huge and the cube map resolves to a grey average. Fixing it means clamping the LOD, which trades the grey rim for aliasing, and there is no way to judge that trade here. ~~the gas angle grows without limit and can shimmer after long sessions (wrap with `mod`)~~ **Fixed 2026-12-04**: `gasTime` wraps at `GAS_WRAP`, chosen as 216 whole turns at the inner edge so the fastest gas is exactly continuous across the wrap; the angle still resolves to 8.1e-5 rad at that point. Covered by check 4 in `physics-check.mjs`.
- ~~Medium (suspicion): SKY_GAIN 2.0 was set blind; measured face luminance behind the hole is 0.0006-0.0014, so the photo may be near-black and lensing invisible.~~ **Measured 2026-12-04, and the suspicion does not hold; nothing changed.** The faces' means are 1.4e-4 to 8.8e-3 — a 62× spread, not a uniform near-black — and the brightest star is 4.5e-1, which at gain 2.0 with exposure 1.1 and ACES reads 204/255 and clears the bloom threshold. A low mean is what an empty star field is. Raising the gain would clip the stars without making empty sky visible, and lensing of empty sky is invisible at any gain because there is nothing there to bend. `checks/sky-gain-check.mjs` derives it from the JPEGs, with `--control`.
- ~~Low: `physics-check.mjs` is a hand copy of the integrator and never reads `index.html`.~~ **Fixed 2026-12-04.** It is still a copy — GLSL cannot run here — but check 0 now reads the shader and pins all eight expressions the copy mirrors plus both leapfrog kicks, and the step sizes come from the page's own quality presets instead of a list in the check. Proved by running it against a page whose `accel` constant was changed: it now fails there, where before it passed.
