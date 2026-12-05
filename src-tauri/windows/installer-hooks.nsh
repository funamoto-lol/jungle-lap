; Included at the top of Tauri's installer.nsi (bundle > windows > nsis >
; installerHooks), after MUI2, LogicLib and Tauri's utils.nsh and before the
; pages.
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

; Up to 0.2.0 the identifier was dev.kumewata.junglelap, and the shortcuts
; carry it as their AppUserModelID. Installing over 0.2.0 without
; uninstalling it first, Tauri only points the existing shortcut at the new
; exe and leaves the old ID on it. Set the current one (BUNDLEID) on our own
; shortcuts. Macros expand here, inside Section Install, where Tauri's defines
; and utils.nsh macros exist.
!macro JungleLapStampShortcut shortcut
  ${If} ${FileExists} "${shortcut}"
    !insertmacro IsShortcutTarget "${shortcut}" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro SetLnkAppUserModelId "${shortcut}"
    ${EndIf}
  ${EndIf}
!macroend

; The taskbar pin is a shortcut of its own, which Tauri never touches: with
; the old ID left on it, the running app would show as a second icon.
!macro NSIS_HOOK_POSTINSTALL
  !insertmacro JungleLapStampShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !insertmacro JungleLapStampShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
  !insertmacro JungleLapStampShortcut "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${PRODUCTNAME}.lnk"
!macroend

; "Delete the application data" removes $APPDATA\${BUNDLEID} and
; $LOCALAPPDATA\${BUNDLEID} (the WebView2 data). The app keeps its data in
; $APPDATA\Jungle Lap (src/migrate.rs), and 0.2.0 kept it, with its WebView2
; data, under dev.kumewata.junglelap, which the app copies from and leaves.
; Remove those and the old install-folder key too. Jungle Clear's folder
; (dev.kumewata.jungleclear) belongs to that app and stays.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$APPDATA\Jungle Lap"
    RmDir /r "$APPDATA\dev.kumewata.junglelap"
    RmDir /r "$LOCALAPPDATA\dev.kumewata.junglelap"
    DeleteRegKey HKCU "Software\kumewata\Jungle Lap"
    DeleteRegKey /ifempty HKCU "Software\kumewata"
  ${EndIf}
!macroend
