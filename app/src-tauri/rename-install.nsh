; The app was called Object Archive until December 2026. These hooks keep an existing installation
; in its folder and remove what the old name left behind.
!define LEGACY_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Object Archive"
!define LEGACY_BINARY "object-archive.exe"

!macro NSIS_HOOK_PREINSTALL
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
