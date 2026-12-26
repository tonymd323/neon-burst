# 霓虹爆裂 · 微信界面与动效

开发验收使用 `siege-social`。主入口为 [preview.ts](../src/minigame/preview.ts)，好友榜由 [openDataFriends.ts](../src/minigame/openDataFriends.ts) 在开放数据域绘制。普通包 [main.ts](../src/minigame/main.ts) 保持自己的功能范围。

## 视觉与交互

- **大厅**　远景城市、双轨灯带和两层微粒构成纵深。左上身份与右上好友榜避开微信胶囊。角色、装备和货币同排，排行榜、潮玩工坊、收藏、设置固定在底部。老玩家有未结束的对局时，新开局仍需确认。
- **模式**　洋红墨怪、青色锦鲤和橙色机甲分别对应肉鸽、禅意和逆火。卡面展示状态，点开再看玩法、限制和开局操作。未解锁的逆火可直接体验不计榜的试玩，沿用原解锁和奖励条件。
- **身份**　游客可直接游玩。社交版点击「微信登录」后显示连接进度，验证成功显示「微信已连接」，失败可重试。登录不索要昵称头像。返回前台仅复核本次已验证的会话，失效时由玩家决定是否重新登录。点「好友榜」直达微信分页，由用户单独触发好友授权。拒绝、无记录、读取失败分开显示。个人战绩保留独立入口。
- **战斗**　血量和护盾靠左，波次与分数居中，暂停与音量靠右。弹道、命中点与目标数字保持在视觉前景。下方展示方向角度、弹数和超载进度，超载按蓄力、待发、等待命中与生效反馈。角度仅读取已有瞄准方向并取整显示。
- **选择与结算**　流派卡片用图解表达穿透、重击或电弧，详情展开具体能力。结算保留得分、波次、连击与发射次数，试玩明确标记奖励及排名状态。

[wxChrome.ts](../src/minigame/wxChrome.ts) 统一面板、描边与 27 枚 24 单位网格图标。深蓝底上使用浅色文字和青色交互标记，黄绿强调主操作。图标轮廓、进度和短文案共同表达状态，颜色只承担辅助区分。

## 动效与性能

[wxSkyline.ts](../src/minigame/wxSkyline.ts) 以独立时钟驱动 225 毫秒入场、触控视差与 36 个环境微粒。触摸反馈跟随手指，热区与按钮由同一布局生成。无需传感器权限。低特效和减弱闪烁均可静止大厅动效。

[renderer.ts](../src/render/renderer.ts) 在微信路径限制同时绘制的粒子、碎片、电弧与光圈。瞄准时收敛背景和残留特效。减弱闪烁会关闭强光，精简特效进一步收紧数量。收到微信内存告警后，本次运行临时转入精简模式并释放附加声部，保留玩家偏好。配乐切换、循环点和播放降级见[原声说明](../soundtrack/README.md)。

## 从源码验收

```sh
npm run check
npm run factory
npm run factory:verify
npm run factory:review -- siege-social --project minigame
```

导入最后一条命令输出的独立目录。没有本地绑定时省略 `--project minigame`。需要独立检查开放数据域时，用 `node scripts/verify-wx-social-open-data.mjs <导入目录>` 运行合成数据用例。构建报告中的目录字节数是本地原始文件总量，微信上传体积以平台为准。

| 复核场景 | 观察点 |
| --- | --- |
| 小屏、全面屏、系统胶囊 | 顶部操作可点，主按钮在安全区内，标题不压卡片 |
| 游客与回访 | 登录中避免重复请求，退出授权能继续游玩，断线可重试，返回未完对局无损 |
| 好友实测 | 双账号互为好友，分别拒绝和允许读取，旧成绩与正式新高分正常，试玩不计榜 |
| 逆火试玩 | 选流派、查看详情、拖动首发、换路线、超载首次命中、主动结算，教学和数字不遮挡目标 |
| 低端机和音频中断 | 长连击、收球、应用隐藏与恢复、静音、内存告警、循环点、扬声器和耳机 |

## 美术源文件

三项新插画与字标由内置 ImageGen 生成。下表列出包内文件。完整画面按宽度等比缩放，三张模式图使用同一张纵向图集，运行时分区裁切。微信包只携带压缩版本。

| 资源 | 像素 | 导出 |
| --- | --- | --- |
| [城市与双轨](../minigame/assets/art/skyline.jpg) | 864 × 576 | MozJPEG，质量 78 |
| [模式图集](../minigame/assets/art/districts.jpg) | 864 × 576 | MozJPEG，质量 84 |
| [透明字标](../minigame/assets/art/wordmark.png) | 650 × 210 | 调色板 PNG，192 色，抖动 0.24 |

<details>
<summary>城市与双轨 · ImageGen 原始提示词</summary>

```text
Create one brand-new illustrated background plate for the header of an original Chinese arcade pinball game. Wide landscape 3:2 image, edge to edge, NO typography, NO text, NO logo, NO numbers, NO characters or UI. A spectacular electric indigo science fiction rooftop metropolis at blue hour, looking straight down a futuristic luminous pinball raceway high above rooftops at a symmetrical vanishing point, strong graphic, joyful, premium East Asian anime arcade concept art, vibrant glowing edges, cel painted with precise confident inks and crisp control of detail, exquisite composition, full of depth. A few tall chunky sharply designed cyber towers with cyan outlines and magenta abstract vertical neon strips frame the left and rightmost edges only. Many progressively hazier layers of smaller city silhouettes in the distance, a warm thin coral sunset at the low horizon around 68% down the image. Deepest midnight blue to ultramarine, quiet, mostly empty open central night sky in the top 62%, just a few delicate stars and faint contrails. An uninterrupted area of simple low contrast deep blue negative space centered at x50% y42% for a huge game title we add later. The action is concentrated on the sides and at the bottom: two undulating elevated metallic rails with neon cyan light traces sweeping out towards the lower left and hot magenta streaks toward the lower right, sharp white specular reflections on navy glass in the foreground. No cars, no people, no sun disc, no planet, no busy details in middle, no symbols, no writing. This is painted background scenery for a shippable colorful stylized action game, not a screenshot.
```

</details>

<details>
<summary>模式图集 · ImageGen 原始提示词</summary>

```text
A single production 2D game art sprite sheet for an original colorful arcade pinball game. Landscape aspect ratio 3:2. Exactly THREE equally high horizontal panoramic strips, stacked vertically, each a separate scene covering 100% of width and exactly one third of the entire height. Edges touch, NO gaps, NO white, NO dividers, NO borders, NO text, no letters, absolutely NO UI. Each strip is its own ultra-wide illustration at 4.5:1. Designed to be legible at tiny size. The left 45% of each strip is dark smooth tinted navy negative space with a few sparse light trails to receive UI text added later. Place one single visually bold, large, exquisitely rendered iconic subject in each strip centered at 68% across from the left (well RIGHT of center, not at the extreme right), filling most of its strip height. All three illustrations have a consistent polished 2.5D Japanese arcade action game art direction with strong graphic silhouetting, dynamic diagonals, chunky graphic ink outlines, cel painted dimension, rounded sharp glossy highlights, vivid candy neon colors over dark night tones, expressive faces. First strip: electric pink and hot magenta. A mischievous round raspberry-colored paint slime monster bounding towards the viewer, glossy bright pink ink crown splashing from the top of its head, angry black eye mask with large electric yellow eyes, tiny white fang grin. Exciting graphic motion slash and dynamic liquid splashes in magenta and lemon yellow on dark indigo, hint of tilted game blocks. Second strip: cool turquoise. One gorgeous fluid luminous koi fish made of turquoise and mint liquid paint with large flowing white-tipped fin and golden eye sweeping through an elegant aqua ink wave on a dark midnight teal ground, luminous tiny golden droplets, serene and playful. Third strip: fiery orange and vermilion. One formidable stylized faceted obsidian mechanical demonic helmet boss with two curved sharp upward flaming orange horns, intimidating angular glowing amber eyes, huge closed armored jaw. Amber triangular shards and a bright orange looping chain from one side behind him, blazing orange embers against dark midnight violet. Each of the 3 separate strips has its own one subject at 68% x, centered vertically inside its own band. Keep scenes strictly separate and the same height. No typography, no labels, no buttons or interface, no frames, no mockup.
```

</details>

<details>
<summary>透明字标 · ImageGen 原始提示词</summary>

```text
Design ONE horizontal game-title wordmark on a completely transparent background with real alpha. This is a cutout logo asset for an original colorful mobile pinball game. The ONLY text must be EXACTLY these four simplified Chinese characters, correctly spelled in this exact order on ONE line, very large and legible: “霓虹爆裂”. No quote marks. No other letters or text. Use custom drawn, very heavy, tightly kerned dynamic angular CJK display lettering, slanted forward and slightly rising toward the right, sharp cuts in the strokes, arcade motion strokes. The left two characters 霓虹 are frosty white at the top fading to electric cyan at the lower faces with a gleaming cyan edge. The right two characters 爆裂 are lemon yellow faces with warm tangerine lower edges. All four have a unified thick inky dark ultramarine keyline, short chunky deep purple extrusion with vivid fuchsia edge highlights like an enamel sticker. Behind the text, just a small number of magenta splash shards and one elegant thin aqua swooping comet streak below the lettering curling up the right side ending in ONE tiny glossy silver pinball catching a bright four-point glint. Tight to the shape of the type, not too many details, keep silhouette clear at phone size. NO backdrop panel, no badge or shield behind it, no rectangle, no other language, no extra text, no subtitle. Aspect ratio of whole mark about 3.1 to 1, centered within a very wide landscape transparent canvas, no clipping, crisp premium vector-like 2.5D cel shading, full-bleed transparency outside the logo.
```

</details>
