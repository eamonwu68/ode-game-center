; ODE Game Center versioned installer (NSIS 3 / Unicode)
; Compile-time defines supplied by release.mjs:
;   APP_VERSION APP_BUILD FILE_VERSION OUT_FILE PAYLOAD_DIR ICON_FILE ODE_BASELINE ODE_HOMEPAGE
!ifndef APP_VERSION
  !define APP_VERSION "0.0.0"
!endif
!ifndef APP_BUILD
  !define APP_BUILD "1"
!endif
!ifndef FILE_VERSION
  !define FILE_VERSION "0.0.0.0"
!endif
!ifndef ODE_BASELINE
  !define ODE_BASELINE "1.7.0"
!endif
!ifndef ODE_HOMEPAGE
  !define ODE_HOMEPAGE "https://www.uy5.net/ode/"
!endif
!ifndef PAYLOAD_DIR
  !error "PAYLOAD_DIR must be defined"
!endif
!ifndef OUT_FILE
  !error "OUT_FILE must be defined"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\assets\ode-game-center.ico"
!endif

Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 32
Name "ODE Game Center"
Caption "安装 ODE Game Center ${APP_VERSION}"
BrandingText "ODE Game Center ${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\ODEGameCenter"
InstallDirRegKey HKCU "Software\ODEGameCenter" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUnInstDetails show

VIProductVersion "${FILE_VERSION}"
VIAddVersionKey /LANG=2052 "ProductName" "ODE Game Center"
VIAddVersionKey /LANG=2052 "CompanyName" "ODE Game Center"
VIAddVersionKey /LANG=2052 "FileDescription" "ODE Game Center 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "ODE Game Center 界面外壳；ODE 组件由官方安装器获取"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装 ODE Game Center ${APP_VERSION}"
!define MUI_WELCOMEPAGE_TEXT "ODE Game Center 是为 ODE 多功能助手打造的 Epic 风格本地游戏中心。$\r$\n$\r$\n全新安装：安装器会从 ODE 官方网站（${ODE_HOMEPAGE}）下载并校验官方 ODE ${ODE_BASELINE} 安装包，再将其中的官方组件解压到本程序私有目录并写入界面层；不会运行官方安装器，也不会修改系统里已有的 ODE 安装或注册表。安装包本身不包含 ODE 专有程序文件，也不包含任何人的网盘账号或登录凭据。$\r$\n$\r$\n覆盖升级：如果已经安装旧版 ODE Game Center，安装器会自动检测版本并覆盖界面层，保留你的网盘登录、游戏库和游玩时间记录。$\r$\n$\r$\n点击「下一步」继续。"
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择 ODE Game Center 的安装位置。每个 Windows 用户都会安装在自己的目录中，不需要管理员权限。"
!define MUI_FINISHPAGE_TITLE "ODE Game Center ${APP_VERSION} 已安装"
!define MUI_FINISHPAGE_TEXT "现在可以启动 ODE Game Center。$\r$\n$\r$\n主界面默认进入本地游戏库，焦点在最近游玩的游戏上；商城对应 ODE 的 PC 游戏专区。$\r$\n$\r$\n首次使用请按引导登录你自己的移动云盘或天翼云盘账号。网盘登录信息只保存在本机 %APPDATA%\\ODE Game Center 中，升级或覆盖安装不会清除。"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchAppAtFinish
!define MUI_FINISHPAGE_RUN_TEXT "启动 ODE Game Center"
!define MUI_FINISHPAGE_LINK "ODE 官方网站（获取官方组件与更新说明）"
!define MUI_FINISHPAGE_LINK_LOCATION "${ODE_HOMEPAGE}"
!define MUI_UNCONFIRMPAGE_TEXT_TOP "卸载 ODE Game Center 会移除程序文件与快捷方式。不会删除 %APPDATA%\\ODE Game Center 中的网盘登录、游戏库记录与游玩时间。"
!define MUI_UNCONFIRMPAGE_TEXT_LOCATION "卸载 ODE Game Center ${APP_VERSION}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Var PreviousVersion
Var RestartApp
Var BootstrapCmd
Var LocalOdeArg
Var BootResult
Var BootOutput
Var OdeLauncher

Function .onInit
  ReadRegStr $PreviousVersion HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "DisplayVersion"
  ReadEnvStr $RestartApp "ODE_GC_RESTART"
FunctionEnd

Function un.onInit
  ReadEnvStr $RestartApp "ODE_GC_RESTART"
FunctionEnd

Function LaunchAppAtFinish
  StrCpy $OdeLauncher "$INSTDIR\runtime\ODE 多功能助手.exe"
  IfFileExists "$OdeLauncher" 0 +2
    Exec '"$OdeLauncher"'
FunctionEnd

Section "ODE Game Center" SecMain
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  DetailPrint "ODE Game Center ${APP_VERSION}（构建 ${APP_BUILD}）"

  ${If} $PreviousVersion != ""
    DetailPrint "检测到已安装版本 v$PreviousVersion：将自动覆盖升级，保留账号、游戏库与游玩时间。"
  ${Else}
    DetailPrint "未检测到旧版本：执行全新安装。"
  ${EndIf}

  ; Extract only our own payload (renderer UI, patcher tooling, metadata, docs).
  SetOutPath "$INSTDIR\payload-temp"
  File /r "${PAYLOAD_DIR}\*"

  StrCpy $LocalOdeArg ""
  IfFileExists "$EXEDIR\ODE-Setup-${ODE_BASELINE}.exe" 0 no_local_ode
    StrCpy $LocalOdeArg ' -LocalOdeSetup "$EXEDIR\ODE-Setup-${ODE_BASELINE}.exe"'
  no_local_ode:

  DetailPrint "正在准备 ODE 运行时与界面层。首次安装需要联网下载官方组件，可能需要 1-3 分钟，请勿关闭窗口..."
  StrCpy $BootstrapCmd '"powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\payload-temp\tools\bootstrap.ps1" -InstallDir "$INSTDIR" -PayloadDir "$INSTDIR\payload-temp" -Version "${APP_VERSION}" -PreviousVersion "$PreviousVersion"$LocalOdeArg'
  nsExec::ExecToStack $BootstrapCmd
  Pop $BootResult
  Pop $BootOutput

  ${If} $BootResult != "0"
    DetailPrint "安装失败（bootstrap exit code $BootResult）。"
    IfSilent silent_fail
    MessageBox MB_ICONSTOP "安装未完成，ODE Game Center 没有写入可用界面。$\r$\n$\r$\n可能原因：$\r$\n• 无法访问 ODE 官方网站下载官方组件；$\r$\n• 下载到的官方安装包 SHA-256 校验失败；$\r$\n• 旧版本程序仍在运行，或磁盘空间不足。$\r$\n$\r$\n可以重试。也可以从 ${ODE_HOMEPAGE} 手动下载「ODE 多功能助手 Setup ${ODE_BASELINE}.exe」，放到本安装包同一目录后再运行本安装器。$\r$\n$\r$\n详细日志：$INSTDIR\install-bootstrap.log$\r$\n错误记录：$INSTDIR\install-error.txt"
    Abort
  silent_fail:
    SetErrorLevel 2
    Abort
  ${EndIf}

  ; Remove the temporary extraction; bootstrap already copied persistent tools/metadata.
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\payload-temp"

  ; Uninstaller and registry entries (per-user, no admin required).
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\ODEGameCenter" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\ODEGameCenter" "Version" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "DisplayName" "ODE Game Center"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "Publisher" "ODE Game Center"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "DisplayIcon" "$INSTDIR\ode-game-center.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter" "NoRepair" 1

  ; Shortcuts (start menu + desktop).
  StrCpy $OdeLauncher "$INSTDIR\runtime\ODE 多功能助手.exe"
  IfFileExists "$OdeLauncher" 0 no_shortcuts
    CreateShortCut "$DESKTOP\ODE Game Center.lnk" "$OdeLauncher" "" "$INSTDIR\ode-game-center.ico" 0 SW_SHOWNORMAL "" "ODE Game Center — 本地游戏库与 ODE 商城"
    CreateDirectory "$SMPROGRAMS\ODEGameCenter"
    CreateShortCut "$SMPROGRAMS\ODEGameCenter\ODE Game Center.lnk" "$OdeLauncher" "" "$INSTDIR\ode-game-center.ico" 0 SW_SHOWNORMAL "" "ODE Game Center — 本地游戏库与 ODE 商城"
    CreateShortCut "$SMPROGRAMS\ODEGameCenter\卸载 ODE Game Center.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\ode-game-center.ico" 0 SW_SHOWNORMAL "" "卸载 ODE Game Center（保留账号与游玩记录）"
  no_shortcuts:

  DetailPrint "ODE Game Center ${APP_VERSION} 安装完成。"
  ${If} $RestartApp == "1"
    IfFileExists "$OdeLauncher" 0 no_restart
      DetailPrint "正在重新启动 ODE Game Center..."
      Exec '"$OdeLauncher"'
    no_restart:
  ${EndIf}
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; Stop only processes from this installation's private runtime copy.
  nsExec::ExecToStack '"powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\tools\bootstrap.ps1" -InstallDir "$INSTDIR" -PayloadDir "$INSTDIR" -Action stop'
  Pop $BootResult
  Pop $BootOutput
  Delete "$DESKTOP\ODE Game Center.lnk"
  Delete "$SMPROGRAMS\ODE Game Center.lnk"
  Delete "$SMPROGRAMS\ODEGameCenter\ODE Game Center.lnk"
  Delete "$SMPROGRAMS\ODEGameCenter\卸载 ODE Game Center.lnk"
  RMDir "$SMPROGRAMS\ODEGameCenter"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ODEGameCenter"
  DeleteRegKey HKCU "Software\ODEGameCenter"
  RMDir /r "$INSTDIR"
  ; %APPDATA%\ODE Game Center (accounts, game library, playtime) is intentionally preserved.
SectionEnd
