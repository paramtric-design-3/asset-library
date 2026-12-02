# Object Archive

Private architectural asset catalogue for Rhino 9. Editorial Japanese-inspired layout, frameless axonometric previews and diagonal labels.

## Run locally

Run `python -m http.server 8000` from the repository root and open http://localhost:8000. No dependencies.

## Assets

The initial nine entries are concepts, not finished 3D models. Edit `assets/index.json` to add assets. Each entry has id, name, category, material, and optional dimensions, preview, rhino and obj paths relative to the website root. Only provide download paths for actual files.

Store production models in `assets/<id>/` with `.3dm`, `.obj`, `.png` and `.json`; MTL and textures optional. Keep generation scripts separately. Use millimeters, Z up, ground-level insertion point, and orthographic previews with consistent camera and lighting. Validate Rhino geometry and Make2D before marking assets complete.

## Status

Static catalogue with search, category filter and detail dialog. Concept illustrations are SVG, not renders of actual geometry. Interactive 3D viewer, automatic manifest generation and production models remain to be implemented. Browser testing and deployment have not been performed. Keep the repository private unless publication is explicitly desired.
