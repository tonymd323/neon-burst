# 霓虹爆裂

## 开发基线

以 GitHub 最新 `origin/main` 为唯一基线。C34 逆火协议已于 `85df350` 合入，原 C34 分支仅供历史参考。不要固定检出该提交或从 v1.1.9 恢复开发。开始前执行 `git fetch origin main` 和 `git status -sb`，确认 `git merge-base --is-ancestor origin/main HEAD` 成功。落后时先保护本地改动，能快进时执行 `git merge --ff-only origin/main`，分叉时先核对差异，禁止强推覆盖。

微信开发版默认构建 `siege-social`，保留逆火协议、微信登录和微信好友排行榜。入口为 `src/minigame/preview.ts` 和 `src/minigame/openDataFriends.ts`。普通 release 入口为 `src/minigame/main.ts`。修改共享规则时，先确认变更是否应影响旧存档、每周挑战和练习回放。

运行 `npm run check`。涉及瞄准手感、遮挡或教学提示时，用微信开发者工具或真机复核。界面优先靠布局表达，避免重复标签和说明。

## 微信开发版发布

仅在用户明确要求上传微信开发版时运行 `npm run release:wechat`。不自动提审或上线。只做演练时运行 `npm run release:wechat -- --dry-run`，仍会检查 Git 远端、项目绑定、密钥路径、构建和 CLI，跳过微信后台查询和上传。

- 使用 Node 24、已安装的项目依赖和全局 `@weadmin/minigame-helper`。微信助手须登录，当前小游戏选择主工作区的 `minigame/`。脚本从主工作区读取本地项目配置和匹配的密钥，可用 `WX_KEY_PATH` 指定密钥绝对路径。密钥不得提交或打印。
- 先把代码同步到 GitHub main。脚本要求工作树干净、HEAD 与最新 origin/main 一致且包含 C34。运行 `npm run check` 后从源码重新构建独立的 `siege-social` 包，只上传本次产物。
- 从微信开发版列表、本地成功记录和历史版本 1.2.34 取最高值，默认补丁号加一。可用 `npm run release:wechat -- --version X.Y.Z --desc "更新说明"` 指定更高版本和说明，也支持 WX_VERSION、WX_DESC。无法确认后台版本、AppID 不符或检查失败时停止。
- 上传必须通过脚本加载 `scripts/wechat-ipv4.cjs`，禁止回退到 IPv6 或绕过检查。核对 IPv4 连接、上传回执和后台列表。回执不明时先查后台，禁止盲目重试。白名单错误时核对 IPv4 出口，不擅改网络或白名单。真机登录和好友榜另行验证。
