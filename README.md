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

## App (Atelier, from 0.9.0)

The frontend in app/src was rebuilt from scratch on the Atelier design system and the "Atelier app template" canvas. The previous frontend, including its built-in tools (Foto naar lijnen, Omgeving importeren, Bodemonderzoek, Schaduwstudie, FJBC-sjabloon, Bestanden omzetten), the 3D viewer and the local library, is removed; it remains in the git history on `develop` before this change. app/src-tauri, rhino/, tools/ and assets/ are unchanged.

The app has seven screens with hash routes (app/src/router.ts): Objecten (`#/objecten`), object detail, project settings (`#/projecten/…`), Instellingen, Tools, Lezen (EPUB/PDF reader with pen, highlighter in five colours, underline and eraser) and Bewerken (.docx editor). The sidebar collapses and remembers that choice in localStorage. The screens use example data from app/src/data and the pages themselves; they do not yet read the asset manifest, linked folders or real documents, and saving in Lezen and Bewerken only updates the on-screen state. On the Tools page, websites open in the browser; starting a program needs the desktop shell and is not yet wired to Tauri.

Site-analyse (`#/tools/site-analyse`) finds an address, street, postcode or parcel through the PDOK Locatieserver, or takes a plan boundary from a GeoJSON or DXF file (RD, WGS84 or local metres; DXF in millimetres is detected). Around the plan boundary and a chosen margin it loads BAG panden (year, use, units), 3D BAG heights and LoD 2.2 models, Kadastrale percelen, BGT surfaces and CBS Wijken en Buurten 2023, all in RD, plus a year of hourly wind from Open-Meteo (ERA5). Sun path and shadows are computed in the app. The map shows themes for use, year, height and figure-ground; exports are SVG and PNG of the current view, DXF of the whole area with layers, OBJ of the 3D BAG models within the margin (blocks where no model is available, ground plane, plan boundary) and a CSV of the buildings. Requests go through the Rust command web_request; archive-api.open-meteo.com was added to its hosts. Code: app/src/site and app/src/pages/SiteAnalysis.tsx. Parsing and exports are tested against sample answers in the documented formats; the live services have not yet been called from the app.

Code layout: app/src/design holds components.css (Atelier components), atelier.css (tokens, type, grid) and app.css (shell and screens), loaded in that order from main.tsx. React versions of the Atelier components are in app/src/components/atelier.tsx, the shell in Shell.tsx, and the shared search and page thumbnails for Lezen and Bewerken in doc.tsx.
