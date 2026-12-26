# Third-party notices

ODE Game Center is an **unofficial community UI shell** for ODE 多功能助手. It is not affiliated with, endorsed by, or published by Epic Games or the ODE project.

## Not redistributed in this repository

- **ODE 多功能助手 / ODE installer runtime** — copyright and all rights belong to its respective authors. The repository contains no ODE binary or original ODE `app.asar`. The installer downloads the official baseline from the vendor page and verifies its pinned SHA-256; building a drop-in `app.asar` requires a legally obtained original ODE installation. See `installer/ode-baseline.json`.
- **Game artwork, screenshots, names and store metadata** — loaded at runtime from ODE / upstream catalog services. The repository does not redistribute them; local screenshots and real-profile verification records are intentionally ignored by Git.
- **Epic Games** — Epic Games and related marks are trademarks of their owners. This project only takes visual/layout inspiration for a personal library shell.

## Bundled or fetched open-source components

- **hls.js 1.6.14** — Copyright its contributors, Apache License 2.0. Vendored at `web/hls.min.js` with the license text in `web/hls-LICENSE.txt`; used to play HLS trailers exposed by ODE. Source: <https://github.com/video-dev/hls.js>.
- **7-Zip standalone extractor (`7za.exe`)** — LGPL / unRAR restriction notices apply to the extractor. It is not stored in the Git source tree. During installer builds it is copied from the `7zip-bin` npm package into the release payload together with its license notice; the built Setup also carries the notice. Source: <https://www.7-zip.org/>.
- **@electron/asar** — MIT, development dependency used by `build.mjs` to pack the renderer overlay into `app.asar`.
- **playwright-core** — Apache-2.0, development dependency used by the optional local Windows E2E tests.
- **7zip-bin** — MIT packaging of the 7-Zip binaries, development dependency used by `release.mjs`.

Dependency packages remain under their own licenses. Their full license texts are installed under `node_modules/` after `npm install`.
