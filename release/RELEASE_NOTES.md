# ODE Game Center v2.2.0 (build 27)

- Released: 2027-01-01T18:01:30.453Z
- ODE baseline: 1.7.0
- Installer: `ODEGameCenter-Setup-2.2.0.exe` (898980 bytes)
- SHA-256: `b7aa91b84f204f8e20ceed59f04ceb02596d9f973808ba18d32f36cb155252ed`
- Update feed URL: https://api.github.com/repos/eamonwu68/ode-game-center/releases/latest

## 更新内容

v2.2.0 中版本更新：
新增收藏功能：在线游戏详情页「安装游戏 / 查看安装包」按钮右侧新增「收藏」按钮，点击收藏、再点取消；顶栏下载图标旁新增星形收藏图标与数量角标，点开是「收藏」页（与下载页相同布局：左侧收藏列表、右侧说明与操作栏，按最近收藏优先）。收藏页支持手柄 RT/LT 页面切换（商城 · 库 · 下载 · 收藏 四页循环），聚焦收藏时按 X 可取消收藏。收藏保存在本机 epic-ode-favorites.json，升级/卸载保留，本地数据备份也会一并导出/导入。
修复在商城游戏详情页按 B 返回时可能回到游戏库、下载或收藏页的问题：现在 B/Esc/返回按钮只在详情所属页面内返回（商城详情回商城列表并恢复选中的卡片与列表滚动，收藏详情回收藏页，本地游戏详情回游戏库）；顶栏与 RT/LT 页面切换属于硬切换，不会再成为返回目标。
本版为中版本更新，启动后自动检查更新会主动提示。
