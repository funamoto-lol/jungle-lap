; Included at the top of Tauri's installer.nsi (bundle > windows > nsis >
; installerHooks), after MUI2 and LogicLib and before the pages.
;
; Up to 0.2.0 the bundle had no publisher, so Tauri used the identifier's
; second part, kumewata, and kept the install folder in
; HKCU\Software\kumewata\Jungle Lap. With the publisher funamoto the installer
; reads HKCU\Software\funamoto\Jungle Lap instead: it would open on the default
; folder, and "uninstall before installing" would run the old uninstaller with
; an empty folder and fail. Before the first page, copy the old folder to the
; new key and start from it, as the old installer would have.
;
; Tauri's defines (PRODUCTNAME, MANUPRODUCTKEY) are set after this file, so the
; keys are written out. Silent installs (/S) have no GUI and skip this; they
; also skip the reinstall page, so they only fall back to the default folder.

!define MUI_CUSTOMFUNCTION_GUIINIT JungleLapCarryInstallFolder

Function JungleLapCarryInstallFolder
  Push $0
  ReadRegStr $0 HKCU "Software\funamoto\Jungle Lap" ""
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\kumewata\Jungle Lap" ""
    ${If} $0 != ""
      WriteRegStr HKCU "Software\funamoto\Jungle Lap" "" $0
      ; Only where .onInit left the default folder (no /D= given).
      ${If} $INSTDIR == "$LOCALAPPDATA\Jungle Lap"
        StrCpy $INSTDIR $0
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $0
FunctionEnd
