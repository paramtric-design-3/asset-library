# Asset Library

Private architectural asset library for Rhino. The shared React frontend in app/ is the primary website and desktop interface, with editorial four-column catalogue, collapsible filters, separate management workspace and horizontal labels.

## Run locally

From app/ run npm install and npm run dev. For a production website run npm run build and serve app/dist. For desktop use npm run desktop:dev after installing Tauri prerequisites. The root index.html is a legacy standalone catalogue with limited functionality, not the primary app.

See app/README.md and rhino/README.md for setup and limitations. Models remain design candidates until validated. The repository is private; no public deployment is configured.

## Development and releases

- Use `develop` for everyday work. For a larger change, branch from `develop` and open a pull request back into `develop`.
- GitHub Actions builds the Windows installer and Rhino plugin on pushes to `develop` and pull requests targeting it. Download the development artifact from the Actions run and test both components before promoting a change.
- Keep `main` as the default stable branch. Promote tested changes through a `develop` → `main` pull request after maintainer approval.
- After separate release approval, manually run **Signed updater release** from `main`. Development builds are Actions artifacts and do not feed the stable updater.

## Tools
The Tools library lists Grasshopper definitions (.gh, .ghx) and Rhino scripts (.py, .rvb) from folders linked to Tools. A JSON file with the same name adds description, inputs and plug-ins; an image with the same name, or the thumbnail Grasshopper stores in the file, is the preview. Starten in Rhino writes a request to `%LOCALAPPDATA%\AssetLibrary\rhino-tools`; the Rhino plugin (now loaded at startup) opens the definition in Grasshopper or runs the script, and the app starts Rhino first when no listening Rhino runs. See toolcollectie/README.md. Rhino runtime tests pending.

Besides the tools from linked folders, the Tools page has tools built into the app. Foto naar lijnen turns a photo into a line drawing in the app itself (no Rhino, no upload): Canny edges on the colour channels, thinning, tracing and joining into polylines, an optional closed outline of the subject, export to SVG and DXF (R12, millimetres, layers Lijnen and Omtrek). Code: app/src/lineTrace.ts, lineExport.ts and LineTool.tsx.

Omgeving importeren, Bodemonderzoek and Schaduwstudie are built in as well (they replace the earlier Rhino scripts). Omgeving fetches buildings, roads and water from OpenStreetMap (Overpass) around an address (PDOK Locatieserver) and exports a plan (DXF, SVG) or closed 3D volumes (DXF 3DFACE, OBJ). Bodemonderzoek searches CPTs and geotechnical boreholes in the BRO (publiek.broservices.nl, registered since 2015), shows cone resistance or soil layers and exports DXF, SVG and CSV. Schaduwstudie computes the sun position (Dutch clock time) and the shadows of the buildings and an own volume on flat ground, with a DXF layer per time step. Coordinates are local metres around the centre or Rijksdriehoek (approximation, about 1 m). Web requests go through the Rust command web_request, limited to these hosts. Code: app/src/geo.ts, bro.ts, sun.ts, cadExport.ts, GeoTool.tsx, SiteTool.tsx, SoilTool.tsx, ShadowTool.tsx. Not yet tested against the live services from the app.

FJBC-sjabloon and Bestanden omzetten replace the last two Rhino scripts (FJBC-standaard, Exporteren). FJBC-sjabloon writes a .3dm with rhino3dm (WebAssembly, loaded on first use; the CSP allows 'wasm-unsafe-eval'): FJBC layers with colour, print colour, print width and linetype, the dimension style FJBC and the model unit. The display mode and tick arrows cannot be stored in a .3dm. Bestanden omzetten renders PDF (pdf.js), SVG and pictures and writes PNG and JPEG with their dpi, uncompressed TIFF and a lossless PDF (app/src/imageEncode.ts) through the Rust command save_file, which never overwrites. toolcollectie/ now holds no bundled scripts.
