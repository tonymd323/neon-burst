# 霓虹爆裂

微信小游戏。正式入口在 [main.ts](src/minigame/main.ts)，私测入口在 [preview.ts](src/minigame/preview.ts)。网页版停更。

## 从检出到验收

在项目根目录使用 Node.js 24 和 npm。首次检出或依赖锁变更后执行 `npm ci --ignore-scripts`，与 CI 保持一致。

| 要做的事 | 命令 | 结果 |
| --- | --- | --- |
| 判断改动影响 | `npm run factory:plan` | 列出关联构建、测试和人工检查点 |
| 开发中自检 | `npm run check` | 类型、回归、固定种子模拟、六种构建和启动测试，不留包 |
| 生成候选包 | `npm run factory` | 包含完整自检，复编比对后保留候选包和报告 |
| 核对上一批 | `npm run factory:verify` | 重新编译，对照当前输入、每个文件和报告，再跑启动测试 |
| 导入微信开发者工具 | `npm run factory:review -- siege-social --project minigame` | 输出含逆火协议、微信登录和好友榜的独立工程 |

可以先指定计划改动的文件，例如 `npm run factory:plan -- src/minigame/wxAudio.ts`。按提示运行相关测试。静态依赖可能漏掉类型引用和运行时约定，交付时仍检查全量。

**验收请使用独立工程。** 仓库中的 `minigame/game.js` 是历史打包结果，可能包含私测功能。工厂从源码构建，仅复用版本库里的素材。`--project minigame` 只从已绑定的本地工程读取 AppID。没有绑定时省略该参数，在导入时选择小游戏 AppID 或测试号。普通正式包单独使用 `npm run factory:review -- release`。

每批的 `report.md` 供人查看，`report.json` 保存构建输入摘要、测试结果、模拟样本和逐文件 SHA-256。`.factory/latest.json` 指向最新成功批次。留存包使用占位配置，不含本地绑定或密钥。上述命令不上传或发布游戏。

[界面与动效](docs/WECHAT-VISUAL-POLISH.md) · [原声与混音](soundtrack/README.md) · [模块、构建变体与故障处理](docs/HANDOVER.md) · [历史版本记录](docs/DEVELOPMENT_STATUS.md)
