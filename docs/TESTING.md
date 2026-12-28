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
- 一个**隔离的 userData 副本**（不能指向真实 `%APPDATA%\ODE 多功能助手` 或 `%APPDATA%\ODE Game Center`）；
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

`v19-lightbox-store-e2e.mjs`、`v18-ui-fixes-e2e.mjs` 会最大化窗口到约 2560 宽并访问联网商店/在线详情；不要同时操作这台桌面的同一窗口。`v19-features-e2e.mjs` 会启动假 `DummyGame.exe`（`cmd.exe` 副本）并在结束时 `taskkill /IM DummyGame.exe /F`；运行前确认没有其他同名假进程在跑。

`v110-features-e2e.mjs` 会实际进入 2560×1440 无边框全屏数秒（按显示器自动适配；退出时恢复窗口位置），不会修改游戏库/账号/评价数据；通过 `WM_GETICON` 读取窗口图标并与 exe 图标对比；需要至少 2 个本地游戏与联网访问商城/在线详情图库。它会把截图与提取的窗口图标写入本地忽略的 `screenshots/` 目录。所有测试仅针对隔离的 `ODE_RUNTIME_EXE` / `ODE_TEST_USERDATA`，不要指向真实 profile；测试结束后清理 `verification/` 之外的临时 fixture。

## 运行示例

```powershell
node tests/v19-features-e2e.mjs
node tests/v19-lightbox-store-e2e.mjs
node tests/v18-ui-fixes-e2e.mjs
node tests/gamepad-e2e.mjs
node tests/gamepad-suspend-e2e.mjs
node tests/v110-features-e2e.mjs
```

各脚本如何断言、需要哪些 fixture 见脚本头注释；测试结果写入被 `.gitignore` 忽略的 `verification/`，不要提交真实环境输出。

## v1.9.0 本地验证摘要

2026-12-28 在隔离开发环境与最终 v1.10.0 安装包（临时安装到含空格目录、隔离 profile 副本）上运行：

| 用例 | 结果 |
| --- | --- |
| `tests/v110-features-e2e.mjs` | 23/23（开发环境与最终安装包各一次；含真实无边框全屏、F11/Esc、LT/RT、图片、窗口图标） |
| `tests/v19-lightbox-store-e2e.mjs` | 12/12（v1.10.0 开发环境与最终包各一次） |
| `tests/v18-ui-fixes-e2e.mjs` | 28/28（v1.10.0 开发运行时） |
| `tests/gamepad-e2e.mjs` | 70/70（v1.10.0 开发运行时；注入标准映射 Xbox 手柄，非实体硬件） |
| `tests/v19-features-e2e.mjs` | 29/29（v1.9.0 基线，v1.10.0 未改动其覆盖的数据功能） |

未在真实游戏库上执行修复、清理、导入或卸载；真实账号凭据不属于本仓库测试范围。
