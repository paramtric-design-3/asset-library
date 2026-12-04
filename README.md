# Object Archive

Private architectural asset library for Rhino. The shared React frontend in app/ is the primary website and desktop interface, with editorial four-column catalogue, collapsible filters, separate management workspace and horizontal labels.

## Run locally

From app/ run npm install and npm run dev. For a production website run npm run build and serve app/dist. For desktop use npm run desktop:dev after installing Tauri prerequisites. The root index.html is a legacy standalone catalogue with limited functionality, not the primary app.

See app/README.md and rhino/README.md for setup and limitations. Models remain design candidates until validated. The repository is private; no public deployment is configured.

## Development and releases

- Use `develop` for everyday work. For a larger change, branch from `develop` and open a pull request back into `develop`.
- GitHub Actions builds the Windows installer and Rhino plugin on pushes to `develop` and pull requests targeting it. Download the development artifact from the Actions run and test both components before promoting a change.
- Keep `main` as the default stable branch. Promote tested changes through a `develop` → `main` pull request after maintainer approval.
- After separate release approval, manually run **Signed updater release** from `main`. Development builds are Actions artifacts and do not feed the stable updater.
