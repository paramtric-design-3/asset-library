; The app was called Object Archive until December 2026. These hooks keep an existing installation
; in its folder and remove what the old name left behind.
!define LEGACY_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Object Archive"
!define LEGACY_BINARY "object-archive.exe"

; Ends every running copy of the given executable and waits until none is left, at most about ten seconds.
; tasklist prints a CSV line starting with a quote for each match, and an INFO line when there is none.
; No /T for taskkill: the in-app updater starts this installer, so the installer can be a child of the app.
!macro AL_END_APP EXE ID
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${EXE}"'
  Pop $R6
  StrCpy $R8 0
  al_check_${ID}:
    nsExec::ExecToStack '"$SYSDIR\tasklist.exe" /NH /FO CSV /FI "IMAGENAME eq ${EXE}"'
    Pop $R6
    Pop $R7
    StrCpy $R7 $R7 1
    StrCmp $R7 '"' 0 al_done_${ID}
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${EXE}"'
    Pop $R6
    Sleep 500
    IntOp $R8 $R8 + 1
    IntCmp $R8 20 0 al_check_${ID} 0
    ; Still running after ten seconds: this copy runs as administrator (or for another Windows account),
    ; which a per-user installer may not end. Ask Windows once for permission to end it, instead of stopping.
    ExecShellWait "runas" "$SYSDIR\taskkill.exe" '/F /IM "${EXE}"' SW_HIDE
    Sleep 1000
  al_done_${ID}:
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; The in-app updater starts this installer and then closes the app, so the app can still be shutting down
  ; here. Windows then reports it as a process the installer may not close, and the installer stops with
  ; "Insufficient permissions to close Asset Library". Wait until every copy is gone, under the new and the
  ; old executable name, before the installer checks.
  !insertmacro AL_END_APP "${MAINBINARYNAME}.exe" main
  !insertmacro AL_END_APP "${LEGACY_BINARY}" legacy
  ReadRegStr $0 SHCTX "${UNINSTKEY}" "InstallLocation"
  ${If} $0 == ""
  ${AndIf} $INSTDIR == "$LOCALAPPDATA\${PRODUCTNAME}"
    ReadRegStr $0 SHCTX "${LEGACY_UNINSTALL_KEY}" "InstallLocation"
    ${If} $0 != ""
      ${If} ${FileExists} "$0\${MAINBINARYNAME}.exe"
      ${OrIf} ${FileExists} "$0\${LEGACY_BINARY}"
        StrCpy $INSTDIR $0
        SetOutPath "$INSTDIR"
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ; Even with no copy of the app left, Windows Restart Manager can still report the exe as in use by a process
  ; the installer may not close, and the installer then stops with "Insufficient permissions". Move the old exe
  ; aside first: Windows allows renaming an exe that is in use, the check right after this hook then finds no
  ; process, and the installer writes the new exe in its place. The old file is removed after the install.
  Delete "$INSTDIR\${MAINBINARYNAME}.exe.old"
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Rename "$INSTDIR\${MAINBINARYNAME}.exe" "$INSTDIR\${MAINBINARYNAME}.exe.old"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\${MAINBINARYNAME}.exe.old"
  ReadRegStr $0 SHCTX "${LEGACY_UNINSTALL_KEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "InstallLocation"
    ${If} $0 == $INSTDIR
      DeleteRegKey SHCTX "${LEGACY_UNINSTALL_KEY}"
    ${EndIf}
  ${EndIf}
  ; The executable was called object-archive.exe before the rename; shortcuts now point to the new one.
  ${If} "${MAINBINARYNAME}.exe" != "${LEGACY_BINARY}"
    Delete "$INSTDIR\${LEGACY_BINARY}"
  ${EndIf}
!macroend
