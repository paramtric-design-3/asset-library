# Release candidate checklist
- [ ] Collection generation: ten valid native Rhino mesh files, OBJ and metadata.
- [ ] Render generation: ten transparent PNGs and browser smoke test.
- [ ] Windows installer: download artifact, install, launch, import/export, reopen offline.
- [ ] Rhino 9: install RHP, verify commands, scale and block insertion; test undo.
- [ ] Design review: inspect silhouettes, mesh quality, materials and Make2D.
- [ ] Website: download Object-Archive-Web artifact and deploy to a private authenticated host selected by owner. No public deployment authorized by default.
- [ ] Tag release only after checks pass.
Generated models are mesh design candidates, not editable NURBS production models. Shared-folder sync is not remote sync. Rhino materials and nested blocks remain unsupported.
