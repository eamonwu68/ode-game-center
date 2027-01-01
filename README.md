<p align="center">
  <img src="assets/ode-game-center.png" width="112" height="112" alt="ODE Game Center icon">
</p>

<h1 align="center">ODE Game Center · ODE 游戏中心</h1>

<p align="center">为 ODE 多功能助手打造的 Epic 风格本地游戏库与商店外壳 — 手柄全流程可操作，支持游玩时间、评分评价、本地数据备份与桌面/外部启动计时。</p>

<p align="center">
  <a href="https://github.com/eamonwu68/ode-game-center/releases/latest"><img alt="最新版本" src="https://img.shields.io/github/v/release/eamonwu68/ode-game-center?label=release"></a>
  <img alt="平台" src="https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6">
  <a href="LICENSE"><img alt="许可证" src="https://img.shields.io/github/license/eamonwu68/ode-game-center?label=license"></a>
  <a href="https://github.com/eamonwu68/ode-game-center/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/eamonwu68/ode-game-center/actions/workflows/ci.yml/badge.svg"></a>
</p>

> **非官方社区项目**：本界面不是 Epic Games 官方客户端，也不是 ODE 多功能助手的官方发布物。ODE 来自 [uy5.net/ode](https://www.uy5.net/ode/)。本仓库不包含 ODE 程序文件、原始 `app.asar`、游戏素材或任何人的账号凭据；使用者需自行从官方渠道获取 ODE。

---

## 最新版本

- **v2.2.0（build 27）** · Windows 10/11 x64 · 安装包约 0.9 MB（不含 ODE 本体）
- **[⬇ 下载安装包](https://github.com/eamonwu68/ode-game-center/releases/latest)**（GitHub Releases，附带 `SHA256SUMS.txt` 与 `latest.json`）
- 也可以直接查看 [`release/RELEASE_NOTES.md`](release/RELEASE_NOTES.md) 和 [`CHANGELOG.md`](CHANGELOG.md)
- 历史版本号、构建号、安装包文件名与 SHA-256 都保存在 [`release/release-history.json`](release/release-history.json)

### 安装

1. 从 [Releases](https://github.com/eamonwu68/ode-game-center/releases/latest) 下载 `ODEGameCenter-Setup-<version>.exe`。安装包本身**不含** ODE 专有程序。
2. 双击运行，按向导安装到当前用户目录（默认 `%LOCALAPPDATA%\Programs\ODEGameCenter`，无需管理员权限，可改路径，支持空格与中文目录）。
3. **首次安装需联网**。安装器会访问 ODE 官网获取官方 `ODE 多功能助手 Setup 1.7.0.exe`，校验固定的 SHA-256，再用自带的 7-Zip 独立解压器把官方运行时解压到程序私有目录，并应用本项目的界面层。它**不会运行 ODE 官方安装器、不写系统级注册表、不移动或删除已有的官方 ODE 安装**。
4. 若官网暂时不可达，可手动下载 `ODE 多功能助手 Setup 1.7.0.exe`，改名为 `ODE-Setup-1.7.0.exe` 放到安装包同一目录后再运行，安装器会优先使用并校验它。当前基线见 [`installer/ode-baseline.json`](installer/ode-baseline.json)。
5. 安装完成后桌面与开始菜单会出现 `ODE Game Center` 快捷方式；再次运行新版安装包即可覆盖升级并保留用户数据。

> 安装包尚未使用商业代码签名，首次运行可能出现 Windows SmartScreen「未知发布者」提示；请用 `SHA256SUMS.txt` 核对安装包哈希后再决定运行。

### 账号、数据与卸载

- **首次启动路径选择**：全新用户首次打开会弹出「选择游戏存放位置」，自动检测可用磁盘（优先空闲空间最大的非系统盘；只有 C 盘时使用 `C:\Users\Public\Games`），可确认或修改后再保存，不再默认写死可能不存在的 `E:\Games`。已有可用路径的老用户不会被打断，之后可在「设置 → 位置」中修改或点「使用推荐」。
- **在应用内登录网盘账号**：首次引导与「设置 → 网盘账号」只提供移动云盘和天翼云盘（这两者才能真正下载 ODE 游戏资源）；点击后由 ODE 直接打开对应登录窗口，登录成功会自动保存并刷新账号列表，不再需要退回原版界面。**本项目的界面层不读取或保存账号密码、Cookie；凭据由 ODE 自己写入用户目录。**
- **在线更新检查**：启动后自动检查，也可在「设置 → 检查更新」手动检查；默认通过 GitHub Releases API（`api.github.com/repos/eamonwu68/ode-game-center/releases/latest`）读取最新版本并下载资产，兼容旧静态 `latest.json` 源并保留其作为备用。**小版本（只有末位版本号变化）自动检查时静默，不弹窗不提示，只有手动点击「检查更新」才提示；中版本或大版本会在启动后主动提示。** 发现新版本会先展示更新说明，只有点击「下载并安装」才会下载、校验 SHA-256 后静默升级并重启，不会自动下载或安装；账号、游戏库与存档保留。可用程序目录的 `runtime\update-config.json` 改用自定义更新源。
- 安装版用户数据位置：`%APPDATA%\ODE Game Center`。本地库、下载记录由 ODE 保存；额外文件包括 `epic-ode-playtime.json`（游玩时间）、`epic-ode-reviews.json`（评分评价）、`epic-ode-game-prefs.json`（启动参数/快捷方式路径）、`epic-ode-ui.json` 等。设置页的「本地数据备份」可以导出/导入这些数据（不包含账号、游戏存档和游戏文件）。
- Windows「设置 → 应用」卸载（或开始菜单卸载）会删除程序目录与快捷方式，但**保留** `%APPDATA%\ODE Game Center` 中的账号、游戏库、游玩时间与偏好；需要彻底清除时手动删除该目录。
- **手动部署进已有 ODE（如 `E:\ODE`）时注意身份**：必须使用 `build.mjs` 生成的保留 `productName: ODE 多功能助手` 的 asar，它沿用原 ODE 的数据目录 `%APPDATA%\ODE 多功能助手`。**不要**把安装包 runtime 里 `productName: ODE Game Center` 的 asar 复制进已有 ODE——那会让应用改用新目录 `%APPDATA%\ODE Game Center`，原游戏库看起来“全没了”（其实仍在原目录，并未删除）。`deploy.ps1` 现在会检查 asar 的 productName 并拒绝这种部署。

---

## 功能

### 界面与导航

- **启动页自适应**：本地库为空时默认进入商城「全部游戏」页，有本地游戏时默认进入 Epic 风格本地游戏库大图轮播与收藏卡片。
- **统一的商城页面层级**：不再有单独的商城主页；**「全部游戏」就是首个页面**，与每个具体类型页面共用同一套浏览页模板（类型卡 → 标题与热度筛选同一行 → 游戏网格）。**页面标题（全部游戏 / 动作冒险等）位于类型卡行的下方，与热度筛选在同一行左侧**，右侧是排序 tabs。旧的 `#/store` 自动进入 `#/browse` 全部游戏；类型之间是平级切换，没有上级首页。
- **手柄肩键 / 扳机导航（v1.13 已对调）**：商城/类型页用 **LB/RB** 切换游戏类型页面（含「全部类型」循环；首次进入的类型页焦点落在新激活的类型卡上并自动水平居中、完整可见）；**每个类型页会记住上次离开时选中的游戏卡片/按钮与滚动位置**，再次切回时恢复该目标，而不是重新回到最上面第一项。本地游戏库用 **LB/RB** 切换封面大图（首尾循环，向下滚动后仍有效）；按住只切换一次。**LT/RT** 切换页面（商城 · 库 · 下载 · 收藏）；安装弹窗内切换版本；虚拟键盘切页；截图灯箱切换图片。在详情、下载、设置等其他页面，按住 **LB/RB** 整页滚动。修复了原类型栏居中公式方向相反导致首个类型焦点被滚出可见区域的问题。
- **手柄上下文按键提示**：激活手柄模式时，切换控件旁边只显示按键图标本身——顶栏「商城/库」页签左侧 `LT`、右侧 `RT`；类型卡行左侧 `LB`、右侧 `RB`；热度筛选旁 `Y`。不加文字标签，直观对应两侧切换；鼠标/键盘模式下这些键帽自动隐藏。
- **Y 键热度筛选**：商城/类型页的 Y 键改为在「最新 → 周热度 → 全部热度」间循环切换，保留当前类型；不再从 Y 打开搜索或虚拟键盘（虚拟键盘内 Y 仍用于切换字符页）。鼠标/键盘仍可点击顶栏放大镜或按 Ctrl+K 搜索。
- **返回只在所属页面内进行（v2.2.0 修复）**：在商城的游戏详情页按 **B**、Esc 或左上角「返回」按钮，只回到**商城自己的列表页**，并恢复原来选中的商城类型/搜索/热度页面、**当时聚焦的游戏卡片与列表纵向滚动位置**；不会再错误地回到此前用 RT/LT 切到的库、下载或收藏页。本地游戏详情按 B 回到「库」；从收藏打开的游戏详情按 B 回到「收藏」页。顶栏页面切换与 RT/LT 属于硬切换，不会成为 B 的返回目标。
- **商城页面记忆**：从商城进入某个游戏的详情页后，用 **RT/LT** 切换到其他大页面（库/下载/收藏）再回到商城（或从其他大页面点顶栏「商城」），会**直接回到刚才那个游戏的详情页**，并恢复详情页的纵向滚动位置；在详情页点顶栏「商城」则回到该游戏在列表中的位置。从收藏进入的游戏详情也会被收藏页记住：切到其他大页面后再回收藏，会回到刚才那个收藏游戏的详情页并恢复滚动；按 B 则回到收藏列表。
- **收藏（v2.2.0 新增）**：在线游戏详情页的操作区最右侧（「安装游戏」/「查看 N 个安装包」或已安装时的操作按钮右侧）有 **收藏** 按钮，点击即收藏、再点取消；顶栏下载图标旁新增星形 **收藏** 图标与数量角标。点开进入「收藏」页，采用与下载页相同的布局（左侧「我收藏的游戏」列表、右侧信息与操作栏）；列表按最近收藏优先，显示封面、标题、类型、收藏时间与安装状态，可「查看详情」或取消收藏。支持手柄 **LT/RT** 在 商城 · 库 · 下载 · 收藏 之间循环切换；在收藏页聚焦某个收藏时按 **X** 可取消收藏。收藏保存在用户目录的 `epic-ode-favorites.json`（只存 id、标题、封面、类型与收藏时间快照），升级/卸载保留，并纳入本地数据备份的导出与导入。
- **真正的无边框全屏**：标题栏全屏按钮、F11 或手柄 **View（⧉）** 切换全屏/窗口模式。覆盖整个显示器（包括任务栏区域）的置顶无边框全屏，并更新全屏 UI；退出时恢复原窗口位置、大小与最大化状态。**全屏窗口只在 ODE 自己持有焦点时保持置顶**：启动本地游戏或失去焦点（例如游戏启动器、游戏主窗口取得焦点）会立即取消置顶，避免在 Moonlight/Sunshine 串流或本机全屏下把游戏启动器/游戏窗口盖在下面；切回 ODE 时恢复全屏置顶。**全屏时按手柄返回键 B 或 Esc 只执行正常的返回/关闭弹层，不会退出全屏**。View 不再打开手柄说明——说明位于设置页的「手柄按键说明」按钮，可随时点开查看。
- **加载图标 / 品牌 logo**：ODE 主进程创建加载小窗口时在首帧前就把窗口/任务栏/Alt-Tab 图标设为项目绿色手柄（不再显示官方 exe 的盾牌）；保留原绿色手柄 logo，按键位置整体略微上移，使布局更接近真实手柄。
- **游戏商店**：在线目录页、横向彩色类型卡片、最新/周热度/全部热度排序、增量加载与大窗口自适应；无「查看全部」等冗余标题层级。
- **详情页**：在线与本地详情左上角返回按钮悬浮在顶栏下方，下滑不消失；在线游戏详情左侧把预告片（HLS）与全部截图集成到一个**带缩略图条的媒体框**——上方主画面显示当前视频/图片，下方缩略图点击切换、左右箭头前后循环；图片可点开灯箱查看大图；游戏介绍文字移到媒体框下方。**全屏/大窗口下媒体框随窗口宽度按 16:9 等比放大并占满主栏，右侧不再出现大块空白，边框、缩略图与切换箭头同步放大。** 顶部标题区与右侧栏布局不变，**「安装包」栏仍位于右侧栏顶部**。**手柄：详情页用 LB/RB 翻页媒体；翻到视频时默认聚焦播放按钮但不自动播放，按 A 才开始播放；翻到图片时默认聚焦查看大图，按 A 打开灯箱。**
- **截图灯箱**：左右按钮、键盘 ←/→、手柄 LT/RT 循环切换；底部缩略图条点击直达；鼠标滚轮与触屏左右滑动切换；计数与 Esc/B 关闭。

### 本地游戏库

- **健康体检与库管理**：自动检测安装目录/启动文件缺失，卡片与 hero 标记「路径失效」，工具栏「库管理」显示失效数量。弹窗列出全部记录，失效项优先。
- **修复路径 / 重新定位**：可编辑或选择安装目录/exe；选择文件夹会按原相对路径和旧 exe 文件名智能查找。保存时更新 ODE `localStore`，同步迁移该游戏的游玩时间、评分评价与启动参数，并自动重建已有桌面快捷方式。**不移动或删除任何文件。**
- **安全清理失效记录**：可清理单条或全部失效记录；只删除 ODE 本地库中的记录，不删磁盘文件、下载任务/历史、游玩时间、评分评价与启动参数。
- **实际占用空间**：递归统计游戏自身目录的文件数和字节数，本地详情与库管理均可查看/刷新。
- **游戏选项**：每个游戏可保存独立启动参数（含双引号参数）；「重建桌面快捷方式」写入真实 `.lnk`（目标、工作目录、参数、描述）；可快速打开文档、My Games、Saved Games、Roaming/Local AppData 与游戏安装目录。
- **本地数据备份**：设置 → 本地数据备份，导出/导入带版本号与格式标记的 JSON；导入预览数量、二次确认、大小/格式校验与失败保护；覆盖游玩时间、评分评价、收藏、启动参数、搜索历史与偏好设置（旧备份没有收藏段时保留本机现有收藏）。

### 游玩记录与下载

- 自动统计游玩时长、次数、最近游玩；支持识别**从桌面快捷方式或资源管理器外部启动**的已知本地游戏（`source=external`），统一计入时长。游戏运行期间手柄输入自动暂停，退出后恢复。
- 下载管理页展示进行中/历史任务；支持删除下载记录或未完成任务（不卸载游戏、不删时长与评价）。完成的游戏可一键安装到本地库。
- 本地详情可在确认后卸载游戏，保留下载历史、游玩时间与评分评价。
- 下载历史与本地库支撑 5 星评分和文字评价，摘要显示在任务列表中，可随时编辑。

### 手柄与输入

- Xbox 布局手柄完整导航：A 确认、B 返回、X 快捷操作、Y 切换热度筛选、View 切换全屏/窗口、**LT/RT 切换页面**（商城 · 库 · 下载 · 收藏；安装弹窗切版本、虚拟键盘切页、灯箱切图）、**LB/RB 切换类型、封面或详情页媒体**（游戏详情页媒体翻页；其他页面按住整页滚动）、方向键/左摇杆移动焦点、右摇杆滚动等；屏幕底部有提示条并随全屏状态动态显示「全屏 / 窗口」。在收藏页聚焦某个收藏时 X 取消收藏。
- 手柄按键说明位于**设置 → 手柄按键说明**（Start 打开设置）；虚拟键盘内 Y / LT / RT 仍可切换字符页。
- 内置虚拟键盘可用手柄操作；连接/断开手柄自动切换指针/焦点模式。
- 窗口失焦、最小化或游戏运行期间暂停手柄输入；游戏结束且窗口重新聚焦后自动恢复。
- 窗口失焦/不可见时降低手柄循环与空闲进程轮询频率，回到前台恢复；活动会话计时仍保持准确。

### 性能

- **商城长列表窗口化**：离视口较远的卡片替换为轻量占位并释放图片与 DOM，滑回时从内存数据即时恢复；可见卡片图片保持加载。该机制不是磁盘图片缓存。
- 保留 v1.8 的大窗口卡片插画即时加载（不使用原生 `loading="lazy"`），并移除**本地库封面与在线详情截图**上残留的 `loading="lazy"`；在 2560×1440 真无边框全屏下，11 张本地库封面、17 张在线详情截图与所有可见商城卡图全部加载完成（无可见缺图）。

---

## 截图

公共仓库不包含本地截图目录（避免提交个人游戏库与真实环境画面）。安装后即可查看完整界面；`screenshots/` 是本地开发产物，已列入 `.gitignore`。

---

## 从源码构建

环境要求：Windows 10/11 x64、Node.js ≥ 18（CI 使用 Node 20）、Git；构建安装包还需要 [NSIS 3](https://nsis.sourceforge.io/)（`makensis.exe` 在 PATH 中，或用 `MAKENSIS` 环境变量指定）。

```powershell
git clone https://github.com/eamonwu68/ode-game-center.git
cd ode-game-center
npm install
npm run check
```

### 构建界面层（`app.asar`）

`build.mjs` 会以一份**合法获取的 ODE 原始 `app.asar`** 为源，把 `web/` 界面覆盖为新入口、保留原入口为 `legacy.html`，然后生成可部署的 `app.asar` 与 `build-manifest.json`。仓库**不提供**原始 ASAR，也不会自动下载它：

```powershell
# 使用自己的 ODE 安装中的原始 app.asar（或先备份一份）
node build.mjs --source-asar "C:\path\to\original\app.asar" --out dist
# 也可以设置环境变量 ODE_SOURCE_ASAR 后直接运行 node build.mjs
```

- 依赖：`@electron/asar`（`npm install` 已包含）。`build.mjs` 也兼容从环境变量 `ODE_ASAR_MODULE` 指定该模块。
- 产物：`dist/app.asar`、`dist/build-manifest.json`；两者都被 `.gitignore` 忽略。
- 原始 ODE `app.asar` 属第三方程序，请勿将其提交到本仓库或公开分发。

### 构建安装包

```powershell
node release.mjs --bump patch --notes "本次更新内容"
# 或沿用当前版本构建：node release.mjs
```

- `npm install` 会安装 `7zip-bin`，`release.mjs` 从中读取 `7za.exe` 与许可证并打包进安装包；也支持 `ODE_GC_7ZA` 指定解压器路径。
- 生成物：`release/ODEGameCenter-Setup-<version>.exe`、`latest.json`、`SHA256SUMS.txt`、`RELEASE_NOTES.md`、`release-history.json`。安装包 `.exe` 不提交进 Git，而是上传到 GitHub Releases；元数据和校验清单纳入版本管理。
- 发布流程、标签规范与 GitHub Release 命令见 [`docs/RELEASING.md`](docs/RELEASING.md)。

### 可选：部署到本机已有 ODE

`deploy.ps1` 是维护者在本机把自己的界面层应用到已有 ODE 安装的脚本，默认目录 `E:\ODE`，会备份原 `app.asar`、关闭并重启 ODE：

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1 -CloseRunning -Restart -AsarPath dist\app.asar
# 恢复：powershell -ExecutionPolicy Bypass -File deploy.ps1 -Restore -CloseRunning -Restart
```

`-AsarPath` **只能**使用 `build.mjs` 生成的 drop-in `app.asar`（`productName: ODE 多功能助手`），不要使用安装包 runtime 里的 `app.asar`（`productName: ODE Game Center`）——否则数据目录会从 `%APPDATA%\ODE 多功能助手` 变成 `%APPDATA%\ODE Game Center`，原游戏库会看起来为空。`deploy.ps1` 会读取 asar 的 productName 并拒绝这种部署。

普通用户建议直接使用 GitHub Release 的安装包；脚本默认值可按需修改，未使用参数请先阅读 `deploy.ps1`。

---

## 测试

```powershell
npm run check          # 语法 + JSON 版本/发布元数据一致性，无需 ODE
```

`tests/` 里的 E2E 用例是 Windows 本机回归，**不会在 GitHub Actions 上运行**：它们需要一份从 ODE 运行时复制的隔离程序目录（`ODE_RUNTIME_EXE`）、隔离的 userData（`ODE_TEST_USERDATA`，脚本会拒绝真实用户目录）以及部分用例所需的假游戏 fixture/联网。完整说明见 [`docs/TESTING.md`](docs/TESTING.md)。

当前 v2.2.0 的本地回归结果（2027-01-02，隔离开发环境与最终 2.2.0 安装包）：

| 用例 | 结果 |
| --- | --- |
| `tests/v220-features-e2e.mjs`（详情页最右侧收藏按钮、顶栏收藏图标与角标、收藏页同下载布局、重载后收藏保留、本地备份导出/导入收藏、RT/LT 四页循环、B 返回同域不跨硬切换、收藏页取消收藏） | **17 / 17 通过** |
| `tests/v210-features-e2e.mjs`（全屏媒体框按 16:9 占满主栏、缩略图/箭头放大；全屏启动游戏释放 ODE 置顶、失焦释放、回焦恢复） | **11 / 11 通过** |
| `tests/v204-features-e2e.mjs`（类型/热度页进入详情并滚动详情页后，RT→LT 与库→顶栏商城都回到同一游戏详情页并恢复详情滚动；详情页点商城回列表并保留卡片/列表滚动） | **6 / 6 通过** |
| `tests/v203-features-e2e.mjs`（类型/热度页选中具体游戏卡片并滚动后进入详情，按 B 返回列表时恢复同一游戏卡片焦点和纵向滚动位置） | **3 / 3 通过** |
| `tests/v202-features-e2e.mjs`（更新推送策略：小版本自动检查静默/手动提示、中版本自动提示；商城类型与排序页经 RT→LT/顶栏返回记忆；详情页 LB/RB 媒体翻页、视频聚焦不自动播放且 A 播放、图片聚焦且 A 查看大图） | **11 / 11 通过** |
| `tests/v200-features-e2e.mjs`（首启路径与引导及跨重启持久化、网盘登录窗口接管、默认 GitHub API 检查与更新只提示/校验失败阻止/确认安装、详情页媒体框与介绍顺序） | **24 / 24 通过** |
| `tests/v111-features-e2e.mjs`（统一商城层级、标题下移同排、LB/RB 类型页切换与焦点、LT/RT 页面切换、LB/RB 库内封面切换与详情媒体翻页、虚拟键盘 LT/RT 切页、类型页目标/滚动记忆、全屏返回不退出、Y 热度筛选、View 全屏、手柄上下文纯键帽提示、设置内说明、详情右栏安装） | **33 / 33 通过** |
| `tests/v110-features-e2e.mjs`（无边框全屏、LB/RB 类型/封面切换、全屏图片加载、窗口图标；已适配媒体框缩略图与统一商城） | **23 / 23 通过** |
| `tests/v114-launch-fullscreen-e2e.mjs`（`--fullscreen` 冷启动、二次实例全屏激活、F11 恢复） | **7 / 7 通过** |
| `tests/v19-lightbox-store-e2e.mjs`（灯箱缩略图/滚轮/触屏、商城窗口化；已适配全部游戏页） | **12 / 12 通过（v1.11.0 开发环境）** |
| `tests/v19-features-e2e.mjs`（v1.9.0 基线：本地库体检/修复/清理/占用/选项/备份/外部计时/后台降频） | **29 / 29 通过（v1.9.0）** |

> v1.8/v1.10 的旧 `v18-ui-fixes-e2e.mjs` / `gamepad-e2e.mjs` 断言的是旧“商城主页 + Y 搜索 + View 开说明 + LB/RB 切换页面”的交互，保留作历史参考；v1.11.0 起的新交互与 v1.13.0 的肩键/扳机对调由 `v111-features-e2e.mjs` 覆盖。v2.0 的更新测试会真实检查 GitHub API，其余安装流程只使用本地 `file://` 清单与假安装程序，不会真正升级本机；未登录或修改真实网盘账号。

> 真实环境验收记录、截图与本地开发日志含个人路径/游玩数据，因此不进入公共仓库；`verification/`、`screenshots/`、`.local-notes/` 已在 `.gitignore` 中忽略。测试仅使用隔离 profile；**禁止**把 `ODE_TEST_USERDATA` 指向真实用户目录，也不要让 fixture 指向真实游戏文件。

---

## 仓库结构

```text
.
├─ web/                    渲染层 UI（无框架，纯 HTML/CSS/JS）
│  ├─ index.html / app.css / app.js / views.js
│  ├─ api.js / playtime.js / reviews.js / favorites.js / gamepad.js / update.js / legacy-bridge.js
│  └─ hls.min.js + hls-LICENSE.txt（hls.js 1.6.14，Apache-2.0）
├─ tools/
│  ├─ asar-archive.js      无依赖 ASAR 读写（安装时使用）
│  ├─ patcher.js           安装时写入界面层、保留 legacy.html、隔离 productName
│  ├─ patch-ode-main.js   共享主进程补丁：在 BrowserWindow 首帧前注入项目窗口图标
│  ├─ bootstrap.ps1        安装核心：下载/校验官方 ODE → 7-Zip 解压 → 应用补丁
│  ├─ ui-files.mjs         共享界面文件清单与版本脚本生成
│  └─ check.mjs            仓库语法与版本一致性校验（npm run check）
├─ installer/
│  ├─ ODEGameCenter.nsi    NSIS 安装器
│  ├─ README-install.txt   随安装包交付的说明
│  └─ ode-baseline.json    官方 ODE 基线版本、SHA-256 与官方入口
├─ tests/                  本地 Windows 端到端回归用例
│  ├─ v110-features-e2e.mjs 全屏 / LB-RB 类型与封面切换 / 图片加载 / 窗口图标回归
│  ├─ v111-features-e2e.mjs 统一商城层级 / LB-RB 类型 / LT-RT 页面 / 键帽提示 / Y 热度 / View 全屏 / 右栏安装
│  ├─ v114-launch-fullscreen-e2e.mjs --fullscreen 冷启动与单实例全屏激活
│  ├─ v200-features-e2e.mjs 首启路径 / 网盘登录接管 / GitHub 更新检查 / 详情页媒体框
│  ├─ v202-features-e2e.mjs 更新推送策略 / 商城页记忆 / 详情媒体手柄翻页
│  ├─ v203-features-e2e.mjs 商城列表选中游戏卡片与纵向滚动位置恢复（B 返回）
│  ├─ v204-features-e2e.mjs 切页返回游戏详情页与详情滚动恢复
│  ├─ v210-features-e2e.mjs 全屏媒体框自适应 / 全屏启动游戏置顶交接
│  └─ v220-features-e2e.mjs 收藏按钮 / 收藏页 / 备份 / B 返回同域
├─ docs/                   测试与发布维护文档
├─ assets/                 项目图标（PNG 512 + 多尺寸 ICO；原绿色手柄 logo，按键上移）
├─ release/                版本元数据（latest.json / history / notes / SHA256SUMS）；安装包只放 GitHub Releases
├─ build.mjs               构建 app.asar
├─ release.mjs             版本递增、校验与安装包构建
├─ deploy.ps1              维护者部署到本机已有 ODE（可选）
├─ version.json            版本号与构建号唯一来源
├─ CHANGELOG.md / THIRD_PARTY_NOTICES.md / LICENSE
└─ .github/workflows/ci.yml
```

### 数据文件

- `version.json`：`version`（SemVer）、`build`（每次发布递增）、`odeBaseline`、`releaseNotes`、`updateFeedUrl`。
- `release/latest.json`：最近一次发布的应用名、版本、构建号、说明、Setup 文件名、SHA-256、大小；用于手动检查/在线更新清单。
- `release/release-history.json`：所有历史版本、构建号、安装包文件名、大小、SHA-256 与发布说明。

---

## 版本管理与发布

- 采用 **[Semantic Versioning](https://semver.org/lang/zh-CN/)**：修复 → `patch`，向后兼容的新功能 → `minor`，不兼容或重大改版 → `major`；`build` 每次发布加一。
- 每个发布版本对应一个带注释的 Git 标签 **`vX.Y.Z`** 和一个 GitHub Release，Release 资产包含 `ODEGameCenter-Setup-X.Y.Z.exe`、`SHA256SUMS.txt`、`latest.json`。
- 变更记录见 [`CHANGELOG.md`](CHANGELOG.md)；维护者流程见 [`docs/RELEASING.md`](docs/RELEASING.md)。CI 会对每次 push / pull request 执行 `npm run check`（语法、版本一致性、发布元数据）。
- Git 中只保存源代码、测试、工具、文档和发布元数据。原始 ODE 文件、构建产物、安装包、截图、真实验证记录不提交。

---

## 已知限制

- 安装包未做商业代码签名；SmartScreen 可能提示未知发布者。
- 在线更新默认通过 GitHub Releases API 检测并下载资产；API 限额、网络不可达或资产缺失时只会在设置页/弹窗显示错误（会自动尝试 `latest.json` 备用源），不影响使用。可用 `runtime\update-config.json` 改用自定义更新源。手动下载新版安装包覆盖安装始终可用。
- 商店、详情媒体、外部启动识别依赖 ODE 自身运行时/接口与网络；不同 ODE 版本行为可能变化，本项目固定的官方基线为 1.7.0。
- 本项目的界面层不会读取或上传账号密码、Cookie、游玩记录；评分评价、游玩时间、启动参数与偏好都只保存在本机用户目录（除非用户主动导出备份）。
- 手柄验证使用标准映射的 Xbox 手柄注入测试；未覆盖所有实体手柄/驱动差异。

---

## 第三方与许可证

- 本项目代码采用 [MIT License](LICENSE)。
- 第三方组件及商标说明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)：hls.js（Apache-2.0）、7-Zip（LGPL，随安装包附带许可证）、@electron/asar、playwright-core、7zip-bin。
- ODE 多功能助手、其原始运行时与界面、游戏截图/封面/名称等归各自权利人所有；本仓库不包含也不授权再分发这些内容。使用本项目即表示你理解它是非官方社区外壳。
