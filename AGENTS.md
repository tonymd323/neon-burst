# 霓虹爆裂

## 开发基线

以 GitHub 最新 `origin/main` 为唯一基线。C34 逆火协议已于 `85df350` 合入，原 C34 分支仅供历史参考。不要固定检出该提交或从 v1.1.9 恢复开发。开始前执行 `git fetch origin main` 和 `git status -sb`，确认 `git merge-base --is-ancestor origin/main HEAD` 成功。落后时先保护本地改动，能快进时执行 `git merge --ff-only origin/main`，分叉时先核对差异，禁止强推覆盖。

微信开发版默认构建 `siege-social`，保留逆火协议、微信登录和微信好友排行榜。入口为 `src/minigame/preview.ts` 和 `src/minigame/openDataFriends.ts`。普通 release 入口为 `src/minigame/main.ts`。修改共享规则时，先确认变更是否应影响旧存档、每周挑战和练习回放。

运行 `npm run check`。涉及瞄准手感、遮挡或教学提示时，用微信开发者工具或真机复核。界面优先靠布局表达，避免重复标签和说明。

## 微信开发版发布

仅在用户要求上传时执行。发布前再次获取远端，确认工作树干净、HEAD 与最新 origin/main 一致且包含 C34。核对微信后台最新开发版和本次版本号，递增且不复用。1.2.34 是 C34 首次上传记录，不是固定版本号。

1. 在仓库根目录执行 `npm run check && npm run build:minigame:siege-social`。任何检查失败都停止。只上传 `.factory/dev/siege-social`，禁止使用旧的 `minigame/`、其他变体或历史缓存包。
2. 核对 `game.js`、`game.json`、`openDataContext/index.js` 和资源，确认登录、好友授权、好友云成绩读写均已打包。将产物 `project.config.json` 的 `appid` 设为已核实的本地项目 AppID，拒绝 `touristappid`。签名密钥留在上传目录之外，不提交、不打印。
3. 使用微信 `miniprogram-ci` CLI。设置 `WX_APPID`、`WX_KEY_PATH`（本地密钥绝对路径）、`WX_VERSION`、`WX_DESC` 后执行以下命令。上传进程必须加载仓库内的 IPv4 限制脚本，仅设置 DNS 优先级不够。

```sh
(
  set -eu
  project="$PWD/.factory/dev/siege-social"
  ci="$(npm root -g)/@weadmin/minigame-helper/node_modules/.bin/miniprogram-ci"
  test -x "$ci" && test -r "${WX_KEY_PATH:?}" || exit 1
  test -z "$(git status --porcelain)"
  git fetch origin main
  test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
  git merge-base --is-ancestor 85df350 HEAD
  test "$(node -p "require('$project/project.config.json').appid")" = "${WX_APPID:?}"
  printf '%s\n' "$WX_APPID" | grep -Eq '^wx[0-9a-fA-F]{16}$'
  NODE_OPTIONS="--require=\"$PWD/scripts/wechat-ipv4.cjs\" --dns-result-order=ipv4first" \
    "$ci" upload --appid "$WX_APPID" --pp "$project" --pkp "$WX_KEY_PATH" \
    --pt miniGame --uv "${WX_VERSION:?}" --ud "${WX_DESC:?}" --robot 1 --threads 2 --verbose=false
)
```

4. 核对连接日志 `CLI connection: IPv4`、目标 AppID、版本、退出码 0 和上传完成回执。遇到白名单错误立即停止，核对实际 IPv4 出口，不切换 IPv6、不擅改网络或白名单。回执不明确时先查询后台再决定是否重试。上传、真机登录与好友榜验证、提审和正式发布分别报告，不自动提审或上线。
