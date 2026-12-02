# Shared frontend

Install Node.js 22, then run `npm install` and `npm run dev` in `app/`. Run `npm run build` for a type-checked production bundle in `app/dist`. The existing root HTML remains available during migration. The shared asset manifest lives in `assets/index.json`; paths beginning with `assets/` resolve relative to the bundle. This frontend is intended for both browser hosting and a future Tauri shell. No desktop runtime, authentication, synchronization or 3D viewer yet. Concept previews are retained from v0.1. Dependencies are not locked until npm install has run; build and browser tests are pending.

## Windows desktop (v0.3)
Install Node 22, Rust stable, Microsoft C++ Build Tools and WebView2. In app run npm install, npm run desktop:icon, npm run desktop:dev. For an NSIS installer run npm run desktop:build. The Windows desktop Actions workflow also builds and uploads the installer if successful. The bundled concept catalogue works offline; favourites, collections and preferred library folder persist locally. Folder selection does not yet import or synchronize models. No actual 3DM/OBJ files, signing or Rhino integration yet. Windows runtime testing pending.

## v0.4 Asset engine
Three.js OBJ viewer, Z-up orthographic camera, orbit, zoom, reset and wireframe. The dining table is an original dimensioned five-box prototype, not a finished production asset. No 3DM, texture loading, or Rhino validation yet. Build and interactive tests pending.
