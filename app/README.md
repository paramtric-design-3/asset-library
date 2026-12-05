# Shared frontend

Install Node.js 22, then run `npm install` and `npm run dev` in `app/`. Run `npm run build` for a type-checked production bundle in `app/dist`. The existing root HTML remains available during migration. The shared asset manifest lives in `assets/index.json`; paths beginning with `assets/` resolve relative to the bundle. This frontend is intended for both browser hosting and a future Tauri shell. No desktop runtime, authentication, synchronization or 3D viewer yet. Concept previews are retained from v0.1. Dependencies are not locked until npm install has run; build and browser tests are pending.

## Windows desktop (v0.3)
Install Node 22, Rust stable, Microsoft C++ Build Tools and WebView2. In app run npm install, npm run desktop:icon, npm run desktop:dev. For an NSIS installer run npm run desktop:build. The Windows desktop Actions workflow also builds and uploads the installer if successful. The bundled concept catalogue works offline; favourites, collections and preferred library folder persist locally. Folder selection does not yet import or synchronize models. No actual 3DM/OBJ files, signing or Rhino integration yet. Windows runtime testing pending.

## v0.4 Asset engine
Three.js OBJ viewer, Z-up orthographic camera, orbit, zoom, reset and wireframe. The dining table is an original dimensioned five-box prototype, not a finished production asset. No 3DM, texture loading, or Rhino validation yet. Build and interactive tests pending.

## v0.5 Local library
Select a folder, import OBJ or 3DM, refresh to index managed asset folders, edit metadata and export files. Imports are copied into SHA-256 named directories; identical bytes are rejected. Metadata revision increments on edit, not full version history. OBJ previews use local bytes (50 MB limit); 3DM preview, automatic thumbnail generation, arbitrary loose-file scanning and remote sync remain pending. Local OBJ units are assumed millimeters and Z-up; validate before use. Windows runtime tests pending.

## v0.6 Rendering and shared folders
OBJ previews generated with Three.js, transparent 1600px PNG, orthographic Z-up camera, neutral material and shadow plane. Local previews saved once to preview.png; remove manually to regenerate. Shared folder refresh every 30 seconds while visible. This is shared filesystem access, not remote website synchronization, offline replication or conflict resolution. No native 3DM rendering. Build/runtime validation pending.

## Volumes (.isz and .iso)
The Sources page lists the .isz and .iso files in the linked folders. A volume is read directly (ISZ blocks with zlib or bzip2, ISO 9660 with Joliet names); no temporary ISO, Python or 7-Zip is needed. Each OBJ becomes a model folder `<destination>\<volume>\<model>\` with the OBJ, its MTL rewritten to local texture names, the textures the MTL names and `preview.jpg`. Other formats (.max, .fbx, .c4d, .blend) stay in the volume. Volumes run one after the other; `.volume-state.json` records finished models, so a paused or interrupted volume continues with the next unfinished model. The default destination is `Archmodels` in the main library. Encrypted ISZ files and UDF-only discs are not supported. Linked models show `preview.*` or an image with the model's name as card image, and the viewer loads the MTL and its textures.
