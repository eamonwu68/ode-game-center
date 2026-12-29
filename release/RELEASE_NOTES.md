# ODE Game Center v2.0.1 (build 22)

- Released: 2026-12-29T11:01:36.134Z
- ODE baseline: 1.7.0
- Installer: `ODEGameCenter-Setup-2.0.1.exe` (893446 bytes)
- SHA-256: `890654f90042568208e7290c34cce65b9cfb4a105a550c6af4c279049746a44d`
- Update feed URL: https://api.github.com/repos/eamonwu68/ode-game-center/releases/latest

## 更新内容

v2.0.1 更新：
1. 修复在线更新检查：默认改用 GitHub Releases API 与资产接口（api.github.com + release-assets），在无法直连 github.com 的网络下也能检测新版本并下载安装包；仍保留 latest.json 静态清单作为备用。
2. 包含 v2.0.0 全部内容：首次启动自动检测并让用户确认游戏下载/安装位置；在应用内选择网盘并直接弹出 ODE 登录窗口保存账号；先提示再确认的 GitHub 更新流程；游戏详情页左侧媒体框（视频/图片 + 缩略图条）与介绍文字重排；以及 --fullscreen 启动支持。
3. 更新界面显示下载进度，SHA-256 校验失败会中止并保留应用；确认安装后会先退出应用再运行安装器。
