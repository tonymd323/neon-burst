# 霓虹爆裂 · 开发与交付

日常入口见 [README](../README.md)。项目按 [Lauren Tan 的反金字塔](https://poteto.fyi/en/prompts/the-inverse-pyramid-of-trusting-agents/) 分配检查工作。入口和类型限定能力，测试与构建验证结果，文档只记录操作和取舍，手感与发布由人判断。

## 接到改动

先明确玩家能观察到的变化和不应改变的行为。用 `npm run factory:plan -- 文件路径` 查影响范围，先复现或补回归测试，再改实现。涉及共享规则时，分别判断旧存档、每周挑战和练习回放是否应随之改变。

| 改动 | 从这里看 | 验证重点 |
| --- | --- | --- |
| 碰撞、弹道、伤害 | `src/game/engine.ts`、`board.ts`、`physics.ts` | 前排遮挡、局部伤害、主球方向、超载随真实命中生效 |
| 逆火、破阵、周挑战 | `src/game/protocol.ts`、`protocolSiege.ts`、`src/minigame/wxWeekly.ts` | 危机 V 通关门槛、同种子同结果、每周成绩与辅助局隔离 |
| 存档与奖励 | `wxCheckpoint.ts`、`wxShim.ts`、`cohesionPolicy.ts`、`wxRank.ts` | 冷启动、拒绝写入、已结算回执、跨版本恢复 |
| 练习与复盘 | `wxPracticeDeck.ts`、`src/practice/p2/`、`src/game/lastVolley.ts` | 历史规则独立，练习不覆盖正式进度或排名 |
| 教学与表现 | `src/game/mechanics.ts`、`wxHud.ts`、`wxInspect.ts`、`src/render/` | 图鉴与机制一致，长按不误发，显示与音效不消耗战斗随机数 |
| [大厅与动效](WECHAT-VISUAL-POLISH.md) | `wxHub.ts`、`wxChrome.ts`、`wxSkyline.ts`、`wxPause.ts` | 微信胶囊避让、触摸取消、低特效与窄屏、登录和断线重试 |
| [分层配乐](../soundtrack/README.md) | `wxScore.ts`、`wxPulse.ts`、`wxAudio.ts` | 连击与超载、场景切换、内存警告、静音和后台恢复 |
| 微信能力 | `wxAudio.ts`、`wxSocial.ts`、`openDataFriends.ts`、`wxAd.ts`、`wxPassiveAds.ts` | 首触与中断恢复、拒绝授权、好友榜、真实广告默认关闭 |

微信模块都在 `src/minigame/`。两个入口共用 `bootstrap.ts`。私测入口注入练习引擎、先导瞄准和可选社交组件。构建读取 esbuild 的实际依赖图，阻止正式包引入练习实现、渲染反向依赖微信层，以及教学或界面直接推进逆火随机数。

## 选择构建

[构建矩阵](../scripts/minigame-build.mjs) 统一开关。把名称传给 `npm run factory:review -- 名称`，导入命令最后输出的目录。

| 名称 | 能力 | 本机进度 |
| --- | --- | --- |
| release | 正式规则，危机 V 通关解锁逆火 | 正式存档 |
| trial | 本机试玩、性能统计、未解锁时可试打逆火 | 独立 `nb_trial_v1:`，不读取正式档 |
| preview | 私测大厅、六波练习、本周一杆 | 私测存档 |
| siege | 私测加破阵 | 私测存档 |
| social | 私测加好友榜开放数据域 | 私测存档 |
| siege-social | 私测加破阵和好友榜 | 私测存档 |

四个私测构建共用 `nb_cohesion_preview_v1:`，可读取允许的历史游戏键，写入只在私测范围内。真实好友能力还需要微信绑定和用户授权。模拟测试不产生线上成绩。

微信开发者工具不接受小游戏的游客占位配置。验收副本会移除占位 AppID，并在工程名中注明构建类型。导入时选用自己的小游戏 AppID 或测试号，或执行 `npm run factory:review -- trial --project /path/to/minigame` 复用本地绑定。副本只变更 `project.config.json`，不复制源工程的其他设置和文件。相同 AppID 可能共用本机存储，测试新手流程时优先用独立试玩包。

单包调试用 `npm run build:minigame:trial` 等同名后缀命令，输出到 `.factory/dev/名称/`。无后缀的 `npm run build:minigame` 会改写旧工程 `minigame/` 的脚本和 game.json，保留已有项目配置，适用于维护已绑定的本地工程。只有显式添加 `-- --force-assets` 才会重制基础素材，需要 macOS、Chrome 或 Chromium、afconvert。素材重制后检查差异并重新跑工厂。

## 验证与恢复

- 微信 CLI 报 `invalid ip` 且服务器看到 IPv6 时，检查本机是否将 `servicewechat.com` 解析为 `198.18.0.0/15` 的代理虚拟地址。可在单次命令前设置 `WX_CI_IPV4` 为该域名刚查到并通过 TLS 验证的公网 A 记录。这里填微信服务器地址，不填本机出口或白名单地址。该选项只影响微信 CI 域名，不改系统网络和白名单。仍须按 [发布流程](../AGENTS.md) 核对后台版本及回执，不要重复上传。
- `npm run check` 会执行 Vitest、构建工具测试、13 组各 3 局固定种子模拟，并在模拟微信环境运行六个真实包及开放数据域。旧版周挑战回归使用 `tests/fixtures/d484d8d-weekly.json`，由该提交的引擎创建，未使用玩家数据。
- 调整战斗时用下面两组命令比较相同样本的通关数、伤害和波次。模拟反映固定策略，不能推算真实玩家胜率。需要对比版本时在独立检出分别运行。
- `npm run factory` 只在所有检查和逐字节复编比对成功后更新 `.factory/latest.json`。失败时先看首个报错，旧批次仍在 `.factory/runs/<id>/`。工具测试可单跑 `node --test scripts/check-minigame.mjs`。
- 复核会列出发生变化的输入文件，最多显示前 8 个。检查差异后重建，保留异常批次用于排查。不要手改清单、指针或原包。需要复现旧版时使用匹配的源码和锁文件。报告标明含未提交改动时，仅靠提交号不足以复原。
- 微信开发者工具或真机检查窄屏与全面屏、首发瞄准、遮挡、教学、音频中断和后台恢复。社交包另测拒绝授权与双账号好友榜。记录批次、设备、复现步骤和结果。真实广告、上传、提审与发布须另获授权。

```sh
mkdir -p .factory/qa
npm run --silent audit:balance > .factory/qa/balance.json
AUDIT_SEED=8001 LADDER_ONLY=1 npm run --silent audit:balance > .factory/qa/balance-8001.json
```

完整模拟默认从 101 开始，每次递增 37，每组 30 个种子、3 个核心。`AUDIT_SEED_COUNT` 接受 1 至 30，调试时可缩小样本。旧分析见 [平衡审计](BALANCE_ARCHITECTURE_AUDIT.md)，版本与上传信息以对应时期为限。
