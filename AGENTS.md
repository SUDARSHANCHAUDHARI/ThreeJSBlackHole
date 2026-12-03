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
```

`physics-check.mjs` copies the shader's integrator; if the ray maths changes, update it to match and re-run both. Run the sky check when `cubeDir()` or `SKY_FACES` changes.

A shader or WebGL error does not show up in these checks. It only appears in the browser console, so serve the folder (`python3 -m http.server`) and ask the owner to confirm the render. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12; nothing has been fixed. Parked until the owner finishes his manual test. Fix only what he confirms on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- Flicker (verified cause, look unconfirmed): `antialias:false`, one ray per pixel and bloom, so sub-pixel detail near the photon ring sparkles as the camera drifts.
- Flicker (low): `textureCube` mip jump gives a crawling grey rim at the shadow edge; the gas angle grows without limit and can shimmer after long sessions (wrap with `mod`).
- Medium (suspicion): SKY_GAIN 2.0 was set blind; measured face luminance behind the hole is 0.0006-0.0014, so the photo may be near-black and lensing invisible.
- Low: `physics-check.mjs` is a hand copy of the integrator and never reads `index.html`.
