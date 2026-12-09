!include "LogicLib.nsh"
!include "nsDialogs.nsh"

; The old one-click installer used the package name as its folder name.
; Keep that folder when switching to the assisted installer so upgrades find it.
!undef APP_FILENAME
!define APP_FILENAME "sgio-desktop"

!ifndef BUILD_UNINSTALLER
Var SGIO_DesktopShortcutChoice
Var SGIO_DesktopShortcutControl

!macro customPageAfterChangeDir
  Page custom SGIO_DesktopShortcutPageCreate SGIO_DesktopShortcutPageLeave

  Function SGIO_DesktopShortcutPageCreate
    ; This macro is inserted after electron-builder has configured NSIS plugins.
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 20u "Дополнительные параметры установки"
    Pop $0
    ${NSD_CreateCheckbox} 0 28u 100% 12u "Создать ярлык на рабочем столе"
    Pop $SGIO_DesktopShortcutControl

    ${If} $SGIO_DesktopShortcutChoice == ""
      StrCpy $SGIO_DesktopShortcutChoice "1"
    ${EndIf}
    ${If} $SGIO_DesktopShortcutChoice == "1"
      ${NSD_Check} $SGIO_DesktopShortcutControl
    ${EndIf}

    nsDialogs::Show
  FunctionEnd

  Function SGIO_DesktopShortcutPageLeave
    ${NSD_GetState} $SGIO_DesktopShortcutControl $SGIO_DesktopShortcutChoice
  FunctionEnd
!macroend

!macro customInstall
  ; Silent updates skip the page and leave this value empty, preserving the shortcut.
  ${If} $SGIO_DesktopShortcutChoice == "0"
    Delete "$newDesktopLink"
  ${ElseIf} $SGIO_DesktopShortcutChoice == "1"
    ${IfNot} ${FileExists} "$newDesktopLink"
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${EndIf}
  ${EndIf}
!macroend
!endif
