# 发布与版本管理

本文给维护者使用。普通用户只需从 [GitHub Releases](https://github.com/eamonwu68/ode-game-center/releases) 下载安装包。

## 版本规则

- `version.json` 是唯一版本来源：`version` 遵循 SemVer（`major.minor.patch`），`build` 是每次发布递增的整数。
- `patch`：修复缺陷；`minor`：向后兼容的新功能；`major`：重大或不兼容变更。
- 每个发布版本 = 一个 Git 提交（或合并提交） + 一个带注释标签 `vX.Y.Z` + 一个 GitHub Release。
- `CHANGELOG.md` 记录每个版本的变化；`release/release-history.json` 记录历史版本、构建号、安装包文件名、大小与 SHA-256。
- 安装包、构建产物、原始 ODE 文件和本地截图**不进 Git 历史**；安装包作为 GitHub Release 资产发布，`release/latest.json`、`release/SHA256SUMS.txt`、`release/RELEASE_NOTES.md` 与 `release/release-history.json` 进入版本管理。

## 发布前检查

环境：Windows x64、Node.js ≥ 18（推荐 20/22）、Git、[GitHub CLI](https://cli.github.com/) 已登录（`gh auth status`）、构建安装包需要 NSIS 3（`makensis.exe`）。

```powershell
npm install
npm run check
```

- `npm run check` 会校验全部 JS/MJS 语法、JSON 可解析、`version.json` / `package.json` / `release/latest.json` / `release/release-history.json` / `installer/ode-baseline.json` 的一致性。
- 如本机有 ODE 运行时与隔离测试环境，按 [TESTING.md](TESTING.md) 运行相关 E2E；不要对真实用户目录执行破坏性测试。
- 确认 `git status` 干净，未暂存任何 `backup/`、`dist*/`、`node_modules/`、`screenshots/`、`verification/`、`.local-notes/` 或原始 ODE 文件。

## 发布一个新版本

```powershell
# 1) 递增版本并构建安装包（会同步 package.json、latest.json、RELEASE_NOTES.md、SHA256SUMS.txt、release-history.json）
node release.mjs --bump minor --notes "本次更新的用户可读说明"

# 2) 构建校验（安装包已生成在 release/，但 .exe 被 .gitignore 忽略，只提交元数据）
npm run check

# 3) 提交与推送源码/元数据
git add .
git status --short
git commit -m "release: v1.10.0"
git push origin main
```

> 构建前请确认 `version.json` 的 `odeBaseline` 与 `installer/ode-baseline.json` 一致。更新官方基线时同时更新两份文件及官方安装包 SHA-256/大小。

### 可选：在线更新源

`release.mjs` 默认不绑定更新源（`updateFeedUrl` 为空），手动下载新版安装包覆盖安装即可。若要启用应用内自动更新：

1. 把 `release/latest.json` 与对应 `ODEGameCenter-Setup-X.Y.Z.exe` 放到一个可直链访问的 HTTPS 位置（对象存储、静态站点、GitHub Pages 等）；`latest.json` 的 `setupUrl` 指向安装包（相对 `latest.json` 地址的路径或完整 URL 均可）。
2. 构建时写入更新源：`node release.mjs --bump patch --feed-url "https://你的域名/ode-game-center/latest.json" --notes "..."`；或者在已安装目录的 `runtime\update-config.json` 写入 `{ "feedUrl": "...", "autoCheck": true }`。
3. 应用约在启动 6 秒后检查更新：比较版本 → 下载 Setup → 校验大小和 SHA-256 → 安装器 `/S` 静默覆盖 → 自动重启。校验失败会中止。
4. GitHub Releases 的资产下载地址带版本号，不适合直接作为相对 `latest.json` 的 `setupUrl`；启用自动更新时请使用固定的 HTTPS 静态托管或把 `setupUrl` 写成具体版本的完整 URL。

### 创建标签与 GitHub Release

确保 GitHub CLI 已登录，且当前仓库远端为 `origin`（`git remote -v`）：

```powershell
$ver = (Get-Content version.json -Raw | ConvertFrom-Json).version   # 例如 1.10.0
git tag -a "v$ver" -m "ODE Game Center v$ver"
git push origin "v$ver"

# 用生成的发布说明作为 Release 正文；资产包含 Setup、校验和与更新清单
gh release create "v$ver" `
  "release/ODEGameCenter-Setup-$ver.exe" `
  "release/SHA256SUMS.txt" `
  "release/latest.json" `
  --title "ODE Game Center v$ver" `
  --notes-file release/RELEASE_NOTES.md `
  --latest
```

- Release 资产中的 `SHA256SUMS.txt` 与 `latest.json` 应与本地 `release/` 中一致。
- 发布后在 GitHub 页面核对：源码/tag 正确、Release 为 Latest、3 个资产齐全、`README.md` 的「最新版本」链接指向 Releases。
- 可在本地克隆一份验证：`git clone <url> <tmp>`，`npm install`，`npm run check`。

### 标签补丁（仅发布后需要时）

```powershell
$ver = "1.10.0"
git tag -f -a "v$ver" -m "ODE Game Center v$ver"       # 重写本地标签
git push origin "refs/tags/v$ver" --force                # 仅确认远程标签确实需要修正时
gh release edit "v$ver" --notes-file release/RELEASE_NOTES.md
```

不要在有其他人依赖该标签后随意重写已发布版本；更推荐递增 `patch` 发布新版本。

## 安全与隐私检查清单

提交前确认：

- [ ] `git status --ignored` 中 `backup/`、`dist*/`、`node_modules/`、`screenshots/`、`verification/`、`.local-notes/` 为 ignored，且没有被 `git add -f` 强制加入。
- [ ] 仓库不含 ODE 原始 `app.asar`/安装包、账号 Cookie/Token、密码、个人用户数据目录路径截图或真实游玩记录。
- [ ] `npm run check` 通过；如有源码改动，相关本地 E2E 通过。
- [ ] `release/latest.json`、`SHA256SUMS.txt`、GitHub Release 资产三者哈希/大小一致。
- [ ] 安装包未做商业签名时，Release 正文提醒 SmartScreen 并给出校验方法。

## 回滚

- 源码回滚：`git revert <commit>` 或发布新的修复版本；不要强制推送公共主分支。
- 已发布安装包不覆盖：保留旧版 Release 资产，新增更高版本；用户可用对应版本 Setup 重新安装。
- 若误提交了敏感信息：立即从工作树移除并撤销凭据；仅删除文件不足以清理 Git 历史，需要重写历史并通知 GitHub 支持/重新发布仓库。
