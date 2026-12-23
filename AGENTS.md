# ThreeJSBlackHole Repository Instructions

## Scope

ThreeJSBlackHole is a single static page, `index.html`, plus the six Milky Way cube-map faces in `textures/`, with no build step. Node checks live in `checks/`. Its runtime is three.js r170 (ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- The light bending stays physical: rays follow `x'' = -1.5 h² x / r⁵` with rs = 1. The shadow edge must stay at impact parameter 3√3/2 ≈ 2.598 rs, and a ray passing at 30 rs must bend by about 0.0699 rad.
- The disk runs from 3 rs (innermost stable orbit, gas at 0.5c) to 14 rs. Its colour comes from the blackbody function `planckRGB`, not a hand-picked palette.
- Turning Doppler beaming off removes only the Doppler factor; gravitational redshift stays.
- The sky is the three.js "MilkyWay" cube map, loaded by `CubeTextureLoader` from `textures/` by relative path in three.js face order (`SKY_FACES`: px, nx, py, ny, pz, nz → `dark-s_px.jpg` …) as sRGB; keep the files next to `index.html`. Escaping rays sample it through `cubeDir()`, which flips x as three.js's own background shader does for image cube maps, so the sky is not mirrored.
- The sky's mip level is chosen per pixel in the `sharp` preset, not per 2×2 quad: `uProbe` turns on two extra rays, one device pixel right and one up, whose escape-direction differences go to `textureCubeGradEXT` as an explicit gradient. `uRes` must stay the drawing buffer in **device** pixels (CSS pixels would offset the probes by the wrong amount), and `uProbe` must stay a uniform, because the `else` branch's plain `textureCube` needs an intact 2×2 quad for its own derivatives. A captured probe contributes `vec3(2.0)`, which asks for the top mip; that is the geometry of a unit sphere, not a tunable.
- Drag, arrow keys, wheel, pinch and `+`/`-` all work. Any input pauses the auto-drift for 4 seconds.
- The hamburger button opens and closes the settings with correct `aria-expanded`.
- `prefers-reduced-motion` stops the gas and the auto-drift.
- `state.gasTime` wraps at `GAS_WRAP`, a whole number of turns at the inner edge (216 of them, about 2.8 h). The shader turns the gas with `phi - 0.7071 * pow(r, -1.5) * uTime`, and an ever-growing `uTime` loses its low bits in a float32 uniform. `GAS_K_IN` must stay equal to the shader's `0.7071`; `physics-check.mjs` asserts that, and that the wrap is continuous at `R_IN`.
- `SKY_GAIN` is measured, not guessed, and 2.0 is **correct** — do not raise it on the grounds that the sky looks dark. The faces' mean linear luminance runs 1.4e-4 to 8.8e-3, but that is what a star field is; the brightest star is 4.5e-1, which at this gain reads 204/255 after exposure and ACES and clears the bloom threshold. Raising the gain clips the stars without making empty sky visible. `checks/sky-gain-check.mjs` re-derives all of this from the actual JPEGs; run it if the cube map is ever replaced.
- One ray per pixel is what aliases near the photon ring, because the capture test is a step function. MSAA cannot help: the scene is a single full-screen quad, so there are no geometry edges — `antialias: false` on the renderer is not the cause. `balanced` (the default) and `sharp` take four sub-pixel rays along the shadow edge and ring only (`edgeAA: 1`); `fast` stays at one ray. The edge is found without tracing, from the impact parameter: `b = 1 / √(4/27 + 1/d³)` for a camera at distance `d`, and the band runs from 1.5 device pixels inside it to 6 outside. If the ray equation or the camera model changes, that formula changes with it (`physics-check.mjs` check 5). Only `sharp` also supersamples the whole frame (at least 1.5×), because that cost is the square of the pixel ratio on a 360-step ray marcher.
- When WebGL is unavailable, the page shows the `#nogl` message instead of a blank screen.
- The owner approved the look on 2026-11-11. The edge antialiasing of 2026-12-23 changes the page after that date and its approval is pending. Change the look only when asked, one part at a time.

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
node physics-check.mjs     # exit 0: shadow edge at b = 2.598, deflection 0.0699 rad at b = 30, ISCO speed 0.5c, and the antialiased band sits on the edge the integrator really has
node physics-check.mjs --control    # exit 1: locates the edge at the far-field 2.598 for a near camera, which is off
node control-wrong.mjs     # exit 1: same integrator with a wrong constant (-1.0 instead of -1.5)
node sky-check.mjs         # exit 0: cubeDir() in ../index.html picks the same face and texel as three.js's background, not mirrored; face order ok
node control-sky.mjs       # exit 1: same check with the x flip removed
node sky-gain-check.mjs    # exit 0: decodes the six faces to linear light and checks SKY_GAIN puts the stars at 204/255 and over the bloom threshold without clipping
node sky-gain-check.mjs --control   # exit 1: gain 32, which drives the stars to 15.8 and clips the star field
node shader-check.mjs      # exit 0: both shader stages compile as GLSL ES 3.00, with r170's real prefix
node shader-check.mjs --control    # exit 1: a typo injected into the fragment source
node shader-check.mjs --control-essl1  # exit 1: compiled as GLSL ES 1.00, which rejects textureCubeGradEXT
```

`shader-check.mjs` compiles the page's GLSL with `glslangValidator` (`brew install glslang`). The shaders are a plain `ShaderMaterial` with no `#include <chunk>` lines, so they compile as they stand once three.js's own prefix is in front of them; the check refuses to run if an `#include` ever appears, since it cannot expand one. Without `glslangValidator` installed it **skips and exits 0**, saying so — so a missing tool cannot read as a pass.

**The GLSL version matters and the first version of this check had it wrong.** r170 does *not* compile a `ShaderMaterial` as the GLSL ES 1.00 that `varying`, `textureCube` and `gl_FragColor` suggest. `WebGLProgram` rewrites every material that is not a `RawShaderMaterial` to `#version 300 es` plus a block of defines mapping the old names onto the new ones — including `#define textureCubeGradEXT textureGrad`, which the page's per-pixel sky gradient relies on. Compiled as ESSL 1.00 that line is rejected as needing `GL_EXT_shader_texture_lod`, which is exactly what `--control-essl1` pins. The check reproduces r170's prefix and asserts every line of it is still present in the vendored `three.module.js`, so a three.js upgrade that changes the prefix fails here instead of compiling something the browser never sees. A `RawShaderMaterial` in the page also fails the check, because three.js would not rewrite it.

A backtick anywhere inside the `vert`/`frag` template literals — a comment included — ends the template string. Do not use one; write `"sharp"` rather than the backticked form. This has happened once: it was caught by `shader-check.mjs`, not by `node --check`, which still parses the truncated file.

It proves the GLSL is valid and links. It does not prove the page draws correctly: a shader can compile and still be wrong.

`physics-check.mjs` still copies the shader's integrator, because GLSL cannot run here — but check 0 reads `index.html` and pins every expression the copy mirrors, so a change to the ray maths fails the check instead of passing unnoticed. If you change the shader, update the copy **and** the pinned strings together. Run the sky check when `cubeDir()` or `SKY_FACES` changes, and `sky-gain-check.mjs` when the cube map is replaced.

`sky-gain-check.mjs` needs macOS `/usr/bin/sips` to turn the JPEGs into BMPs it can parse; there is no JPEG decoder in this repo.

A shader **compile** error now does show up, in `shader-check.mjs`. A WebGL error, a wrong uniform, or a shader that compiles and draws the wrong thing still does not: those only appear in the browser, so serve the folder (`python3 -m http.server -b 127.0.0.1`) and ask the owner to confirm the render. The bind address is not optional: `http.server` listens on every interface by default and serves dot-directories, so without it anyone on the same network can read the whole repository folder, generated local state and caches included. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12. "Fixed" means the change is in the code (and passes its check where one exists); it does not mean the owner has seen or approved it on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- Flicker (verified cause, look unconfirmed): `antialias:false`, one ray per pixel and bloom, so sub-pixel detail near the photon ring sparkles as the camera drifts. **Partly addressed 2026-12-04, and one premise corrected:** `antialias: false` is not the cause — the scene is a single full-screen quad, so MSAA has no geometry edges to work on and turning it on would cost memory and change nothing. The cause is one ray per pixel against a step-function capture test. `sharp` now supersamples at a minimum of 1.5× (2.25× the rays) where before it did nothing at all on a 1× display, so there is a working antialiased setting; `balanced` is unchanged on purpose. **Default view fixed in code 2026-12-23, not yet seen on screen.** The earlier note that only 4× rays everywhere or temporal accumulation could fix it was wrong: the capture boundary is known analytically, so the extra rays go only along it (`balanced` and `sharp`; see the behavior contracts). In a CPU model of the shader at the default distance, RMS error in that band fell from 16–18 to 8–11 levels out of 255, for 4–6% more integrator steps; at the closest zoom (6 rs) it is 17–23% more, and up to about twice those figures if the GPU makes a whole 8×8 block pay for its band pixels. These are model numbers, not device measurements. The same model showed little frame-to-frame jumping at the default drift speed, so how much visible sparkle this removes is for the screen to show. Aliasing of the disk away from the shadow is untouched.
- ~~Flicker (low): `textureCube` mip jump gives a crawling grey rim at the shadow edge.~~ **Fixed 2026-12-04 in the `sharp` preset, and the earlier verdict here was wrong.** This entry used to say *"do not attempt a continuous-LOD fix: there isn't one"* and price the parameter-free option as needing an extension whose availability could not be verified. The second half of that was simply false — see the verification section: r170 compiles the page as GLSL ES 3.00 and defines `textureCubeGradEXT` itself, so no extension and no migration were needed.
  The mechanism, which still stands: the sky used to be sampled outside the `if (!captured)` branch on purpose, so screen derivatives were defined for the whole quad. But a captured ray leaves the loop at `r < 1.0` carrying its *plunging* direction, which is meaningless as a sky direction. A quad straddling the shadow edge therefore mixed real escape directions with that garbage, `fwidth` exploded, and the cube map resolved to the top mip — grey. The decision is per 2×2 quad, so as the camera drifted the grey snapped on and off in blocks: the crawling rim.
  **There is still no continuous fix**, and that part of the old entry was right. The escape-direction field has an essential singularity at the shadow edge — rays there wind arbitrarily many times before escaping — so it has no continuous extension, and no derivative-based LOD can be continuous across it. The grey is *honest*: a pixel there really does average a wide swathe of sky. Only the per-quad quantisation was the artifact, so that is what was removed.
  What shipped: the trace loop became `bool trace(vec3 v, bool wantDisk, out vec3 vOut, inout vec3 col, inout float A)`, and `main` traces two extra rays, one device pixel right and one up (`uRes` carries the drawing buffer in device pixels), with `wantDisk` false so they skip the fbm and blackbody work. Their differences in `cubeDir` space go to `textureCubeGradEXT` as an explicit per-pixel gradient. An explicit gradient needs no derivatives, which is why the sample now sits inside `if (!captured)` where it could not before. **`vec3(2.0)` for an axis whose probe was itself captured is not a tuned constant**: directions are unit vectors, so a 2-unit step spans the whole cube and asks for the top mip — the honest answer when the neighbouring ray fell in. Nothing here is calibrated by eye.
  Cost: roughly 3× the integrator, so it rides `sharp` only (`probe: 1`; `fast` and `balanced` are 0), the same place and for the same reason as the supersampling. `uProbe` is a uniform, so the branch is uniform across the quad and the `textureCube` fallback keeps an intact quad for its own derivatives. **Nothing was rendered**: the fix is mechanism and arithmetic. Whether the rim reads better on screen is unconfirmed, and `sharp` is the only preset where it can be judged.
- ~~Low: the gas angle grows without limit and can shimmer after long sessions (wrap with `mod`).~~ **Fixed 2026-12-04**: `gasTime` wraps at `GAS_WRAP`, chosen as 216 whole turns at the inner edge so the fastest gas is exactly continuous across the wrap; the angle still resolves to 8.1e-5 rad at that point. Covered by check 4 in `physics-check.mjs`.
- ~~Medium (suspicion): SKY_GAIN 2.0 was set blind; measured face luminance behind the hole is 0.0006-0.0014, so the photo may be near-black and lensing invisible.~~ **Measured 2026-12-04, and the suspicion does not hold; nothing changed.** The faces' means are 1.4e-4 to 8.8e-3 — a 62× spread, not a uniform near-black — and the brightest star is 4.5e-1, which at gain 2.0 with exposure 1.1 and ACES reads 204/255 and clears the bloom threshold. A low mean is what an empty star field is. Raising the gain would clip the stars without making empty sky visible, and lensing of empty sky is invisible at any gain because there is nothing there to bend. `checks/sky-gain-check.mjs` derives it from the JPEGs, with `--control`.
- ~~Low: `physics-check.mjs` is a hand copy of the integrator and never reads `index.html`.~~ **Fixed 2026-12-04.** It is still a copy — GLSL cannot run here — but check 0 now reads the shader and pins all eight expressions the copy mirrors plus both leapfrog kicks, and the step sizes come from the page's own quality presets instead of a list in the check. Proved by running it against a page whose `accel` constant was changed: it now fails there, where before it passed.
