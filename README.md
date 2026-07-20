
# NEON VOID · 霓虹虚空

NEON VOID 是一款运行在浏览器中的 3D 霓虹科幻太空狗斗游戏。玩家驾驶战机在封闭空域中迎战逐波增强的敌机，并通过武器、技能、掉落物和升级卡片延长生存时间。

项目使用 Three.js 和 Vite。飞船、敌机、首领、掉落物与主要场景元素均由程序生成，音效和背景音乐通过 Web Audio API 实时合成，因此无需额外下载美术或音频资源。

## 主要功能

- 3 款可选机体与 6 种霓虹涂装，选择结果保存在浏览器本地存储中
- 波次生存玩法，每 5 波出现一次首领战
- 5 类普通敌机，包括侦察机、自爆蜂、炮艇、重型舰和精英导弹艇
- 3 类轮换首领，分别使用螺旋弹幕、散射攻击、追踪导弹、球形脉冲和无人机孵化等机制
- 脉冲炮、导弹和激光三种武器
- 闪避冲刺、热诱弹和新星爆弹三种主动技能
- 12 种可叠加升级，每 2 波及击破首领后提供一次三选一强化
- 结构修复、护盾充能、火力升级和导弹补给四类掉落物
- 锁定提示、提前量指示、辅助瞄准、雷达、方向提示和导弹预警
- 基于对象池、合并几何体和实例化网格的性能优化

## 运行要求

项目使用 Vite 8 和 Playwright 1.61，要求 Node.js 22.12 或更高版本。

首次安装依赖时运行：

```bash
npm install
```

日常开发和检查命令如下：

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动本地开发服务器 |
| `npm run lint` | 运行 ESLint 错误检查 |
| `npm run lint:complexity` | 输出复杂度、嵌套深度和长函数报告 |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run test:watch` | 监听文件变化并重复运行单元测试 |
| `npm run test:e2e` | 运行 Playwright 浏览器烟雾测试 |
| `npm run test:e2e:ui` | 使用 Playwright 界面调试浏览器测试 |
| `npm run test:e2e:soak` | 运行 30 秒浏览器稳定性测试 |
| `npm run build` | 构建生产版本，输出到 `dist/` |
| `npm run preview` | 本地预览生产构建 |
| `npm run check` | 运行 ESLint、单元测试和生产构建 |
| `npm run check:all` | 运行基础检查和浏览器烟雾测试 |
| `npm run deploy` | 构建并部署到 Cloudflare Pages |

Wrangler 已作为开发依赖固定在锁文件中。执行 `npm run deploy` 前仍需完成 Cloudflare 登录和项目授权。

## 操作方式

进入战场后，浏览器会请求锁定鼠标指针。按 `Esc` 可解除指针锁定并暂停游戏。

| 按键 | 功能 |
| --- | --- |
| 鼠标 | 控制机头方向 |
| 鼠标左键 | 使用当前武器开火 |
| 鼠标右键 | 快速发射导弹 |
| `W` / `S` | 加速或减速 |
| `A` / `D` | 向左或向右横滚 |
| `Shift` | 启动引擎过载推进并消耗能量 |
| `Space` | 闪避冲刺。按住 `A`、`D` 或 `S` 可改变冲刺方向 |
| `C` | 释放热诱弹，干扰来袭的追踪导弹 |
| `R` | 释放新星爆弹，伤害附近目标并清除范围内的敌方子弹 |
| `E`、滚轮、`1` 至 `3` | 切换武器 |
| `M` | 静音或恢复声音 |
| `Esc` | 暂停游戏 |
| `Enter` | 在主菜单或结算界面开始新一局 |

## 玩法说明

普通波次会按照预算生成敌机编队。新敌机类型会随着波次推进逐步解锁，精英导弹艇从第 11 波开始固定出现。普通敌机采用进攻名额机制，同一时间只有少量敌机会主动压迫玩家，其余敌机会保持距离并重新占位。

首领每 5 波出现一次。首领拥有三个阶段，生命值下降后会改变攻击节奏，并在阶段转换时掉落结构修复或护盾充能。击破首领后会提供升级选择和四类固定掉落物。

连续击坠敌机会提高得分倍率。连击中断后，倍率会重置。

## 调试参数

| 参数 | 示例 | 说明 |
| --- | --- | --- |
| `autotest` | `/?autotest` | 自动开始游戏、追踪目标并持续开火 |
| `wave` | `/?autotest&wave=10` | 从指定波次前开始自动测试 |
| `metrics` | `/?autotest&metrics` | 暴露帧时间、对象池和编队分离统计 |
| `ship` | `/?ship=phantom` | 临时指定机体 |
| `skin` | `/?ship=phantom&skin=violet` | 临时指定机体和涂装 |

自动测试模式会在 `window.__NEON_VOID_TEST__` 暴露只读快照接口。Playwright 使用该接口判断启动成功、记录运行指标并保存测试截图。

## 项目结构

```text
.
├── index.html
├── src/
│   ├── main.js              # 渲染初始化、系统装配和主循环
│   ├── game-session.js      # 游戏状态、得分、连击和结算
│   ├── hangar.js            # 机体、涂装、查询参数和本地存储
│   ├── upgrade-screen.js    # 升级界面和选择流程
│   ├── autotest.js          # 自动驾驶和浏览器测试钩子
│   ├── metrics.js           # 帧时间、对象池和分离检查统计
│   ├── waves.js             # 波次预算、解锁和进攻名额规则
│   ├── boss-rules.js        # 首领数值和模式切换规则
│   ├── drops.js             # 掉落概率和类型规则
│   ├── collision.js         # 线段与射线碰撞数学
│   ├── homing.js            # 导弹转向规则
│   ├── scoring.js           # 得分和连击倍率
│   ├── player.js            # 玩家移动、武器、技能和受伤逻辑
│   ├── enemies.js           # 敌机对象池、运行时行为和协调
│   ├── projectiles.js       # 子弹、导弹、热诱弹、激光和运行时碰撞
│   ├── environment.js       # 星空、行星、尘埃、竞技场边界和陨石
│   ├── effects.js           # 粒子、闪光、冲击波和屏幕震动
│   ├── audio.js             # Web Audio 音效与背景音乐
│   ├── hud.js               # HUD、雷达、提示和界面状态
│   ├── input.js             # 键盘、鼠标和指针锁定输入
│   ├── ships.js             # 程序化模型、材质和资源缓存
│   ├── upgrades.js          # 升级定义、抽取和应用逻辑
│   └── utils.js             # 数学、纹理和共享临时对象
├── tests/e2e/               # Playwright 浏览器测试
├── docs/                    # 架构、测试和维护说明
├── eslint.config.js
├── playwright.config.js
└── AGENTS.md
```

## 测试现状

Vitest 覆盖数学工具、输入、升级、得分、波次、首领规则、掉落、碰撞、导弹转向、运行参数、游戏状态和性能统计。Playwright 会启动真实 Chromium，验证自动测试入口、控制台异常、对象池容量和测试截图。

30 秒稳定性测试通过 `npm run test:e2e:soak` 单独运行，默认 CI 只运行较短的浏览器烟雾测试。

## 进一步阅读

- `docs/architecture.md`
- `docs/maintenance.md`
- `docs/testing.md`
- `AGENTS.md`
