# 本地测试说明

GitHub Actions 只运行不依赖 ODE 的快速检查：

```powershell
npm install
npm run check
```

`npm run check` 校验全部 JS/MJS 语法和 `version.json` / `package.json` / `release/` / `installer/` 元数据的一致性。

## 为什么 E2E 不在 CI 运行

`tests/*.mjs` 是基于 Windows 桌面、真实 ODE 运行时副本、隔离用户目录、联网商店接口和注入式 Xbox 手柄的端到端回归。它们需要：

- Windows 10/11 x64 与一个**从 ODE 官方运行时复制出来的隔离目录**（不能直接用日常使用的安装目录）；
- 一个**隔离的 userData 副本**（不能指向真实 `%APPDATA%\ODE 多功能助手` 或 `%APPDATA%\ODE Game Center`；前者是手动部署进已有 ODE 的目录，后者是安装版目录）；
- `npm install` 获取 `playwright-core`；
- 部分用例需要到 ODE 商店/图片/视频接口的联网访问；
- 部分用例需要按脚本头注释预置的假游戏 fixture（`DummyGame.exe` 是 `cmd.exe` 副本、临时假文件夹/快捷方式、种子 JSON 记录）；
- 一些用例会启动/结束假游戏进程、删除隔离库记录、写入隔离目录中的评价/时长/启动参数与临时备份文件。

**任何情况下都不要把 `ODE_TEST_USERDATA` 指向真实用户目录，也不要把 fixture 指向真实游戏路径。** 各脚本默认使用 `E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe` 与 `E:/GameTools/epic-ode-dev/userdata`，并会对真实 userData 路径做拒绝检查；请自己建立一次性隔离副本，事后再删除。

## 环境变量

```powershell
$env:ODE_RUNTIME_EXE   = 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe'
$env:ODE_TEST_USERDATA = 'E:/GameTools/epic-ode-dev/userdata'
```

`v19-features-e2e.mjs` 需要按脚本顶部的 fixture 说明准备：

- 本地库 id 5 → `E:/GameTools/v19-fixture/DummyGame/DummyGame.exe`（假游戏；周围有可统计的文件），并预置一条游玩时间、4 星评价、`--seed` 启动参数；
- 本地库 id 20 → 指向不存在的安装文件夹，并预先在旧 exe key 下写入 300 秒/3 次游玩、5 星「迁移前评价」、`--old-arg` 参数；修复目标为 `E:/GameTools/v19-relocate/RelocateMe/RelocateGame.exe`；
- 另外若干条指向不存在安装目录的本地库记录用于单条/全部失效清理；
- 临时快捷方式文件只放在 `E:/GameTools/` 下，不能修改真实桌面快捷方式。

`v19-lightbox-store-e2e.mjs` 会最大化窗口到约 2560 宽并访问联网「全部游戏」/在线详情；不要同时操作这台桌面的同一窗口。`v19-features-e2e.mjs` 会启动假 `DummyGame.exe`（`cmd.exe` 副本）并在结束时 `taskkill /IM DummyGame.exe /F`；运行前确认没有其他同名假进程在跑。

`v110-features-e2e.mjs` 会实际进入 2560×1440 无边框全屏数秒（按显示器自动适配；退出时恢复窗口位置），不会修改游戏库/账号/评价数据；通过 `WM_GETICON` 读取窗口图标并与 exe 图标对比；需要至少 2 个本地游戏与联网访问商城/在线详情图库。它会把截图与提取的窗口图标写入本地忽略的 `screenshots/` 目录。所有测试仅针对隔离的 `ODE_RUNTIME_EXE` / `ODE_TEST_USERDATA`，不要指向真实 profile；测试结束后清理 `verification/` 之外的临时 fixture。

`v111-features-e2e.mjs` 覆盖 v1.11–v1.13 的统一商城/全部游戏首页、**页面标题位于类型卡下方并与热度筛选同一行**、**v1.13 肩键/扳机对调后的完整导航**、**类型页选中目标/滚动位置记忆**、全屏下 B 返回不退出、Y 热度筛选、View 全屏切换、手柄上下文按键提示与设置中的手柄按键说明，以及在线详情右栏安装包；需要至少 2 个本地游戏、联网访问全部游戏/在线详情，并使用脚本内置的注入式标准 Xbox 手柄。v1.13 起：LB/RB 切换类型页与本地库封面、在其他非详情页面按住整页滚动；v2.0.2 起游戏详情页 LB/RB 改为翻页媒体；LT/RT 切换页面（商城 · 库 · 下载 · 收藏，v2.2.0 加入收藏）、安装弹窗版本、灯箱图片与虚拟键盘字符页；测试还校验上下文键帽位置（顶栏 LT/RT、类型行 LB/RB、热度旁 Y）及帮助浮层文案。全屏退出只使用 View/F11/标题栏按钮（Esc/B 是正常返回）。v110/v19-lightbox-store 已适配统一商城路由（`/browse`）；`v18-ui-fixes-e2e.mjs` 和完整版 `gamepad-e2e.mjs` 仍断言 v1.10 及之前的旧交互（商城主页、Y 搜索、View 打开说明、LB/RB 切页），仅保留作历史参考。

`v114-launch-fullscreen-e2e.mjs` 覆盖 `--fullscreen` 冷启动/已运行二次实例进入无边框全屏、F11 退出与重复启动只聚焦；只使用隔离运行时与隔离 profile。

`v200-features-e2e.mjs` 覆盖 v2.0.x 基础功能：在线详情媒体框（主舞台、缩略图切换、灯箱、左右箭头、介绍位于媒体框下方，顶部/右栏不变）；设置的「网盘账号」列表与**仅移动云盘、天翼云盘两个登录入口**，点击「移动云盘」后确认 ODE 主进程真实弹出登录窗口并关闭（不输入任何凭据）；默认 GitHub Releases API 源（会实际联网检查当前 Release）、仅检查不下载、SHA-256 错误阻止安装、确认安装后下载校验并退出应用；全新 profile 首启路径弹窗（不硬编码 `E:\Games`）、保存自定义路径（同步写入 `epic-ode-ui.json`）、引导进入网盘账号管理及第二次启动不再提示。该用例会在隔离运行时目录临时写 `update-config.json`、使用 `file://` 本地更新源与假安装程序，并在结束时清理；请先确保 `E:/GameTools/` 下不存在同名临时文件。测试不会登录真实网盘账号、不会改动真实 profile，也不会真正运行系统安装器。

`v202-features-e2e.mjs` 覆盖 v2.0.2：自动检查发现小版本（patch）时静默（无弹窗/无 toast），手动「检查更新」才显示；自动检查发现中版本时主动弹窗；从商城具体类型/排序页打开详情，按 RT→LT 或顶栏「商城」返回时恢复原页面（hash/cat/rank）；详情页 LB/RB 翻页媒体，视频项聚焦播放按钮但不自动播放、按 A 才调用 `play()`，图片项聚焦查看大图、按 A 打开灯箱。该用例使用注入式 Xbox 手柄、`file://` 本地更新源和假安装程序，结束时清理临时 `update-config.json`/feed。

`v203-features-e2e.mjs` 覆盖 v2.0.3 的列表记忆：在类型+热度排序页把列表滚到中下部并聚焦某个具体游戏卡片，按 A 打开详情后按 B 返回列表，验证同一游戏卡片重新聚焦且 `#main` 滚动位置保持一致（v2.0.4 起 RT/LT 从详情返回商城会回到详情页，改由 v204 覆盖）。使用注入式 Xbox 手柄，不改动真实数据。

`v204-features-e2e.mjs` 覆盖 v2.0.4：商城类型/排序页选中卡片并滚动 → A 进入详情 → 把详情页滚动 520px → RT→库→LT 回商城，必须回到同一游戏详情页且滚动为 520px；再验证从库点顶栏「商城」也回到该详情页；在详情页点「商城」则回到列表并保留原卡片与列表滚动。使用注入式 Xbox 手柄，不改动真实数据。

`v210-features-e2e.mjs` 覆盖 v2.1.0：在 2560×1440 全屏下验证在线详情媒体框的舞台严格保持 16:9、占满媒体框内宽且右侧无大块空白，媒体框边框/缩略图/切换箭头随宽屏规则放大，16:9 截图铺满舞台；验证全屏窗口在持有焦点时置顶、启动本地游戏进程后主动取消置顶且仍保持全屏、失焦时取消置顶、回焦后恢复置顶。该用例把隔离 profile 的数据库与少量本地 JSON 复制到一次性目录 `E:/GameTools/v210-userdata`，在其中注入一条指向临时 `E:/GameTools/v210-fixture/V210Probe.exe`（`cmd.exe` 副本）的 `localStore` 记录；不会触碰真实 profile 或真实游戏，结束时结束假游戏进程并删除临时目录。

`v220-features-e2e.mjs` 覆盖 v2.2.0：在线详情页操作区最右侧的收藏按钮（在安装游戏/查看安装包右侧、同一行）点击后星标填充且顶栏角标为 1；收藏写入隔离 profile 的 `epic-ode-favorites.json`（标题/封面/类型快照），重载后仍保留；顶栏下载图标旁的收藏图标相邻并打开 `/favorites` 页（与下载页相同的 `downloads-page`/`downloads-layout`/`downloads-main`/`downloads-side` 结构、收藏行、活动状态）；本地备份 `exportLocalBackupTo` 导出收藏，`stageImportBackupFrom` 预览含「收藏 1 款」，确认恢复后收藏与列表行恢复；RT 循环 收藏→商城(详情)→库→下载→收藏；B 在商城详情（RT→库→LT 回详情）与完整 RT 循环后都回到原商城列表页并恢复卡片/滚动，绝不回到库/下载/收藏；收藏详情按 B 回 `/favorites`，本地详情按 B 回库；收藏行的取消收藏按钮移除条目、隐藏角标并显示空状态。测试前后会保存/恢复隔离 profile 的收藏文件，不改动真实数据。注意：如果宿主正在运行一个已记录在本地游戏库中的真实游戏，PlaytimeTracker 的外部游戏识别会按设计暂停手柄输入；此时应使用一个不包含正在运行游戏记录的隔离 profile 副本运行注入式手柄用例。

## 运行示例

```powershell
node tests/v19-features-e2e.mjs
node tests/v19-lightbox-store-e2e.mjs
node tests/v18-ui-fixes-e2e.mjs
node tests/gamepad-e2e.mjs
node tests/gamepad-suspend-e2e.mjs
node tests/v110-features-e2e.mjs
node tests/v111-features-e2e.mjs
node tests/v114-launch-fullscreen-e2e.mjs
node tests/v200-features-e2e.mjs
node tests/v202-features-e2e.mjs
node tests/v203-features-e2e.mjs
node tests/v204-features-e2e.mjs
node tests/v210-features-e2e.mjs
node tests/v220-features-e2e.mjs
```

各脚本如何断言、需要哪些 fixture 见脚本头注释；测试结果写入被 `.gitignore` 忽略的 `verification/`，不要提交真实环境输出。

## v2.2.0 本地验证摘要

2027-01-02 在隔离开发环境与最终 v2.2.0 安装包（临时安装到含空格目录 `E:\GameTools\ODE GC v220 Test`、隔离 profile 副本）上运行：

| 用例 | 结果 |
| --- | --- |
| `tests/v220-features-e2e.mjs` | 17/17（收藏按钮/角标/文件持久化/收藏页/备份/RT-LT 循环/B 同域返回/取消收藏） |
| `tests/v210-features-e2e.mjs` | 11/11（全屏媒体框自适应与置顶交接） |
| `tests/v204-features-e2e.mjs` | 6/6 |
| `tests/v203-features-e2e.mjs` | 3/3 |
| `tests/v202-features-e2e.mjs` | 11/11 |
| `tests/v200-features-e2e.mjs` | 24/24 |
| `tests/v111-features-e2e.mjs` | 33/33（帮助浮层文案已加入收藏） |
| `tests/v110-features-e2e.mjs` | 23/23 |
| `tests/v114-launch-fullscreen-e2e.mjs` | 7/7 |

未在真实游戏库上执行修复、清理、导入或卸载；未登录或修改真实网盘账号；更新测试使用假安装程序与 `file://` 本地更新源，不会运行系统安装器。历史基线 v19-lightbox-store 12/12、v19 29/29 保留作参考。

## v2.1.0 本地验证摘要

2026-12-29 在隔离开发环境与最终 v2.1.0 安装包（临时安装到含空格目录 `E:\GameTools\ODE GC v210 Test`、隔离 profile 副本）上运行：

| 用例 | 结果 |
| --- | --- |
| `tests/v210-features-e2e.mjs` | 10/10（最终安装包；全屏媒体舞台 2001×1125.56 严格 16:9 占满主栏、16:9 截图无右侧留白、缩略图 136→220 宽、箭头 38→50 宽；全屏启动假游戏后 ODE 置顶取消、游戏进程启动、失焦释放、回焦恢复） |
| `tests/v204-features-e2e.mjs` | 6/6（最终安装包） |
| `tests/v203-features-e2e.mjs` | 3/3（最终安装包） |
| `tests/v202-features-e2e.mjs` | 11/11（最终安装包） |
| `tests/v200-features-e2e.mjs` | 24/24（最终安装包；含默认 GitHub API 真实联网检查） |
| `tests/v111-features-e2e.mjs` | 33/33（最终安装包） |
| `tests/v110-features-e2e.mjs` | 23/23（最终安装包） |
| `tests/v114-launch-fullscreen-e2e.mjs` | 7/7（最终安装包） |

未在真实游戏库上执行修复、清理、导入或卸载；未登录或修改真实网盘账号；更新测试使用假安装程序与 `file://` 本地更新源，不会运行系统安装器。v2.1.0 未改动鼠标/触屏与本地数据维护功能，历史基线（v19-lightbox-store 12/12、v19 29/29）保留作参考。

## v2.0.4 本地验证摘要

2026-12-29 在隔离开发环境与最终 v2.0.4 安装包（临时安装到含空格目录 `E:\GameTools\ODE GC v204 Test`、隔离 profile 副本）上运行：

| 用例 | 结果 |
| --- | --- |
| `tests/v204-features-e2e.mjs` | 6/6（最终安装包；RT→LT 与库→顶栏商城回到同一详情页并恢复详情滚动；详情页点商城回列表并保留卡片/列表滚动） |
| `tests/v203-features-e2e.mjs` | 3/3（最终安装包；列表选中游戏卡片与纵向滚动位置在 B 返回时恢复） |
| `tests/v202-features-e2e.mjs` | 11/11（最终安装包；小版本自动静默/手动提示、中版本自动主动提示、商城页 RT→LT/顶栏返回记忆、详情 LB/RB 媒体翻页、视频聚焦不自动播放且 A 播放、图片聚焦且 A 打开灯箱） |
| `tests/v200-features-e2e.mjs` | 24/24（最终安装包；含默认 GitHub API 真实联网检查、本地 feed 只提示不下载、SHA-256 失败阻止、确认安装后退出、首启路径跨重启持久化） |
| `tests/v111-features-e2e.mjs` | 33/33（最终安装包；已适配主栏顺序「预告与画面 → 关于这款游戏」以及详情页 LB/RB 媒体翻页） |
| `tests/v110-features-e2e.mjs` | 23/23（最终安装包；已适配媒体框缩略图加载检查） |
| `tests/v114-launch-fullscreen-e2e.mjs` | 7/7（最终安装包） |
| `tests/v19-lightbox-store-e2e.mjs` | 12/12（v1.11.0 开发环境；v2.0 未改动其覆盖的鼠标/触屏交互） |
| `tests/v19-features-e2e.mjs` | 29/29（v1.9.0 基线，保留作历史参考；v2.0 未改动其覆盖的数据功能） |

未在真实游戏库上执行修复、清理、导入或卸载；未登录或修改真实网盘账号；更新测试使用假安装程序与 `file://` 本地更新源，不会运行系统安装器。
