; Takes away what SuperDock itself adds to Windows. The person's data stays, unless they tick the box that deletes it.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SuperDock"
    DeleteRegKey HKCU "Software\Classes\superdock"
    Delete "$DESKTOP\SuperDock.lnk"
    Delete "$INSTDIR\superdock.exe.old"
    Delete "$INSTDIR\superdock.exe.bad"
    Delete "$INSTDIR\superdock.update-pending"
  ${EndIf}
!macroend
