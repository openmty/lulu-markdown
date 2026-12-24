; Advertise Lulu MD in Open With. Leave the existing default and UserChoice alone.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\LuluMD.Markdown" "" "Markdown Document"
  WriteRegStr SHELL_CONTEXT "Software\Classes\LuluMD.Markdown\DefaultIcon" "" '"$appExe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\LuluMD.Markdown\shell\open\command" "" '"$appExe" -- "%1"'
  WriteRegNone SHELL_CONTEXT "Software\Classes\.md\OpenWithProgids" "LuluMD.Markdown"
  WriteRegNone SHELL_CONTEXT "Software\Classes\.mdx\OpenWithProgids" "LuluMD.Markdown"
  WriteRegNone SHELL_CONTEXT "Software\Classes\.markdown\OpenWithProgids" "LuluMD.Markdown"
!macroend

!macro customUnInstall
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.md\OpenWithProgids" "LuluMD.Markdown"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.mdx\OpenWithProgids" "LuluMD.Markdown"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.markdown\OpenWithProgids" "LuluMD.Markdown"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\LuluMD.Markdown"
!macroend
