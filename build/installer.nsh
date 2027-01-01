; What the app has asked Windows to start with the computer (src/main/autostart.js) goes with it. Not when a new version takes
; the place of the old one.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.meowcursor.app"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.meowcursor.app"
  ${endIf}
!macroend
