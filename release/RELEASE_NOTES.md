# ODE Game Center v2.0.0 (build 21)

- Released: 2026-12-29T10:49:14.789Z
- ODE baseline: 1.7.0
- Installer: `ODEGameCenter-Setup-2.0.0.exe` (892444 bytes)
- SHA-256: `26c3fe7e27dda3cb87526a69113dee343eaf13fd97bc8cb464829634a884bbb0`
- Update feed URL: https://github.com/eamonwu68/ode-game-center/releases/latest/download/latest.json

## 更新内容

v2.0.0 大版本更新：
1. 首次启动不再写死 E:\Games：自动检测可用磁盘并给出推荐位置（优先空闲空间最大的非系统盘，只有 C 盘时使用 C:\Users\Public\Games），弹出「选择游戏存放位置」供确认或修改；之后可在「设置 → 位置」调整。
2. 网盘账号登录接管：在「设置 → 网盘账号」或首次引导中直接选择移动云盘、天翼云盘、夸克、百度等网盘，ODE 直接弹出登录窗口并保存凭证，登录成功自动刷新账号列表，无需退回原版界面。
3. 检查更新实装：从 GitHub Releases 的 latest.json 检测新版本；发现更新后先展示更新说明，只有点击「下载并安装」才会下载、校验 SHA-256 并静默升级，不再自动下载安装，账号、游戏库与存档保留。
4. 详情页左侧重排：预告片与截图合并为一个带缩略图条的媒体框，缩略图切换主画面、图片可打开大图；介绍文字移到媒体框下方，顶部与右侧布局不变。
5. 包含 --fullscreen 启动参数支持与界面打磨。
