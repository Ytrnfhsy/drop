; Додає Drop у «Відкрити за допомогою», не перехоплюючи пісень у теперішнього програвача.
!define DROP_KEY "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"

!macro customInstall
  WriteRegStr HKCU "${DROP_KEY}" "FriendlyAppName" "Drop"
  WriteRegStr HKCU "${DROP_KEY}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".mp3" ""
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".flac" ""
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".wav" ""
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".ogg" ""
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".opus" ""
  WriteRegStr HKCU "${DROP_KEY}\SupportedTypes" ".m4a" ""
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "${DROP_KEY}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.ytrnfhsy.drop"
  ${endIf}
!macroend
