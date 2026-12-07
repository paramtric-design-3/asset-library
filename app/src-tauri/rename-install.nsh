; The app was called Object Archive until December 2026. These hooks keep an existing installation
; in its folder and remove what the old name left behind.
!define LEGACY_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Object Archive"
!define LEGACY_BINARY "object-archive.exe"

!macro NSIS_HOOK_PREINSTALL
  ; The in-app updater starts this installer and then closes the app, so the app can still be shutting
  ; down here. Windows can then report it as a process the installer may not close, and the installer stops
  ; with "Insufficient permissions to close Asset Library". Wait a moment, then end any copy that is
  ; still running, under the new and the old executable name, before the installer checks.
  Sleep 1500
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM "${MAINBINARYNAME}.exe"'
  Pop $1
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM "${LEGACY_BINARY}"'
  Pop $1
  Sleep 500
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
!macroend

!macro NSIS_HOOK_POSTINSTALL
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
