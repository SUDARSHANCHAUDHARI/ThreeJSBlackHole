# ThreeJSBlackHole

**Live demo:** https://blackhole-three.sudarshantechlabs.com

![License: MIT](https://img.shields.io/badge/license-MIT-green) ![three.js r170](https://img.shields.io/badge/three.js-r170-black) ![WebGL](https://img.shields.io/badge/platform-WebGL-blue)

> A ray-traced black hole that bends starlight into rings, with a glowing disk of hot gas, rendered live with three.js.

ThreeJSBlackHole is a single-page WebGL piece. Every pixel traces its light ray backwards through the curved space around a non-spinning black hole, so the stars behind it smear into rings around a black shadow and the far side of the gas disk shows up above and below the hole. It is for anyone who wants to orbit a black hole in a browser.

## Screenshots

![ThreeJSBlackHole screenshot 1](screenshots/screenshot-1.jpg)
![ThreeJSBlackHole screenshot 2](screenshots/screenshot-2.jpg)
![ThreeJSBlackHole screenshot 3](screenshots/screenshot-3.jpg)
![ThreeJSBlackHole screenshot 4](screenshots/screenshot-4.jpg)
![ThreeJSBlackHole screenshot 5](screenshots/screenshot-5.jpg)

## Overview

The look follows the well-known Schwarzschild ray-tracing approach: light rays are stepped through space one small step at a time, pulled toward the hole by a force that reproduces the exact bending of light in general relativity. The whole scene is one fragment shader on a full-screen quad, with three.js providing the renderer, the bloom glow and the tone mapping. The stars behind the hole are the three.js "MilkyWay" cube map, six photos in `textures/`. There is no model, no npm install and no build step.

## Features

- Real light bending: the black shadow, the photon ring and the lensed image of the far side of the disk all come out of the ray tracing, none of them is drawn by hand.
- A thin disk of hot gas from 3 to 14 Schwarzschild radii (rs). Its colour comes from blackbody physics: hottest near the inside, cooler and redder further out.
- Doppler beaming: the side of the disk coming toward you is brighter and bluer, the side moving away is dimmer and redder. Gravitational redshift dims the inner edge.
- The gas turns at Keplerian speed, so the inner rings lap the outer ones.
- A real photograph of the Milky Way behind the hole (six cube-map faces), bent by the lensing like everything else.
- Drag or use the arrow keys to orbit. Scroll, pinch or `+`/`-` to zoom. After 4 seconds without input the view drifts slowly around the hole.
- Antialiased shadow edge and photon ring (Balanced and Sharp): four rays per pixel there, one everywhere else in Balanced.
- A hamburger button opens the settings: **Gas disk** and **Doppler beaming** on/off, **Quality** (Fast, Balanced, Sharp), and sliders for **Distance** (6 to 60 rs), **Gas speed**, **Glow** and **Exposure**.
- Reduced-motion support: with `prefers-reduced-motion`, the gas and the drift stop.
- A plain message instead of a blank screen when WebGL is not available.

## Usage

Open the page through any static file server:

```sh
git clone https://github.com/SUDARSHANCHAUDHARI/ThreeJSBlackHole.git
cd ThreeJSBlackHole
python3 -m http.server -b 127.0.0.1 8080
# open http://127.0.0.1:8080
```

Requirements: a current browser with WebGL 2 and an internet connection. three.js and the fonts load from a CDN. The ray tracing is heavy on the GPU; pick **Quality: Fast** on slower machines and phones.

## How It Works

- **Units.** The Schwarzschild radius rs is 1. The event horizon is at r = 1, the photon sphere at r = 1.5 and the innermost stable orbit at r = 3.
- **Light paths.** Each ray moves under `x'' = -1.5 h² x / r⁵`, where `h = |x × x'|` stays constant along the ray. This reproduces the Schwarzschild photon orbit equation `u'' + u = 1.5 u²`. The shader steps it with a leapfrog integrator and a step size proportional to r, so steps are small near the hole and large far away.
- **Endings.** A ray that drops below r = 1 is captured and stays black. A ray that leaves the scene samples the Milky Way cube map (`textures/dark-s_*.jpg`, loaded with `CubeTextureLoader`) in the direction it is finally travelling. The lookup flips x as three.js's own background shader does for image cube maps, so the sky is not mirrored.
- **Disk.** Each time a ray crosses the disk plane, the crossing point is found by interpolation and the gas there adds its light, front to back. Temperature follows the thin-disk profile `T ∝ r^-3/4 (1 - √(3/r))^1/4`. The orbital speed seen by a static observer is `√(0.5 / (r - 1))`, which is 0.5c at the inner edge. Observed colour and brightness use gravitational redshift times the special-relativistic Doppler factor; brightness scales with its fourth power.
- **Known limit.** The disk shading is an approximation: it ignores frame effects on the Doppler factor and treats the disk as infinitely thin. The light bending itself is exact for a non-spinning hole.

## Tech Stack

- [three.js](https://threejs.org/) r170, loaded as ES modules from jsDelivr through an import map
- `EffectComposer`, `UnrealBloomPass` and `OutputPass` from the three.js add-ons
- WebGL 2 and GLSL
- HTML and CSS, no framework and no build step
- Fonts: Chakra Petch and IBM Plex Mono from Google Fonts
- Sky: the "MilkyWay" cube map (`dark-s_*.jpg`) from the [three.js examples](https://github.com/mrdoob/three.js/tree/r170/examples/textures/cube/MilkyWay) (MIT)
- Node checks: three.js r170 (MIT), fetched into `checks/vendor/` and not committed

## Deployment

Served by the shared **threejs-sites** Cloudflare Worker at
**https://blackhole-three.sudarshantechlabs.com**. A push to `main` does not deploy: after a change, redeploy from the `stl-edge` repo.

The Worker adds the security headers from `_headers`. There is no `_redirects`: it is one page with no routes.

**Visit counter.** The same Worker answers `/api/visits` (GET reads, POST adds one). The page counts one visit per browser per day and shows the total in the top-right corner. The count is stored in the shared D1 database `sudarshantechlabs-visits`, bound to the Worker as `DB`, in the row `blackhole`; the table creates itself. On a local server there is no `/api/visits`, so the counter stays hidden. `functions/api/visits.js` is the older Cloudflare Pages version of this endpoint; it is kept in the repo but not deployed.

## License

MIT © 2026 Sudarshan Kishor Chaudhari (SudarshanTechLabs) — see [LICENSE](LICENSE). The Milky Way cube map in `textures/` comes from the three.js repository and keeps its MIT license.

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
