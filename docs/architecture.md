
# 架构说明

## 立绘资源与 submodule

活跃头像位于主仓库 `public/avatars/`，随源码构建并由 Cloudflare Pages 同源托管。调试旧版与未启用立绘归档在私有仓库 `guan-neon-void-assets`，通过 submodule 挂到 `public/story`，主仓库不追踪这些二进制。新增或替换活跃头像请直接改 `public/avatars/` 并提交主仓库。

## 总体结构

项目是一个由 Vite 构建的浏览器端单页游戏。`src/main.ts` 创建 Three.js 渲染器、场景、相机和后处理管线，实例化运行时系统，并驱动主循环。

游戏规则已逐步从浏览器副作用中分离。纯规则模块不访问 DOM、WebGL、音频或本地存储，可以在 Node.js 中直接测试。运行时模块负责把规则结果应用到 Three.js 对象和界面。

## 组合入口

`src/main.ts` 当前保留以下职责：

- 创建渲染器、场景、相机和后处理
- 创建共享 `ctx` 和运行时系统
- 绑定顶层按钮与暂停行为
- 根据游戏状态安排每帧更新顺序
- 执行渲染和运行指标采样

以下职责已移出入口文件：

| 模块 | 职责 |
| --- | --- |
| `game-session.js` | 游戏状态、得分、连击、开始、结算和菜单切换 |
| `hangar.js` | 机体、涂装、解锁锁定态、查询参数和本地存储 |
| `upgrade-screen.js` | 升级卡片渲染和选择流程 |
| `autotest.js` | 自动驾驶、成功条件和浏览器测试快照 |
| `runtime-options.js` | 调试查询参数解析 |
| `metrics.js` | 帧时间、对象池和编队分离统计 |
| `touch-controls.js` | 触屏摇杆、技能按钮簇、自动开火与各触屏子模块装配 |
| `touch-preferences.js` | 左右手布局、按钮尺寸与控件透明度到 CSS 变量的即时同步 |
| `touch-companion-selector.js` | AI 化身轻触轮换、长按扇形选择、冷却环与临时战斗降速 |
| `touch-missile-chip.js` | 导弹武器条的短按切换、长按快速发射与取消释放 |
| `companion-repair-aura.js` | 修复模式的双层能量环、环绕加号与脉冲亮度动画 |

## 规则层

| 模块 | 规则 |
| --- | --- |
| `scoring.js` | 连击倍率和击坠得分 |
| `waves.js` | 波次预算、敌机解锁、首领波次和进攻名额 |
| `boss-rules.js` | 首领生命系数、移动参数和模式切换 |
| `drops.js` | 掉落概率和掉落类型 |
| `collision.js` | 线段与球体、射线与球体命中计算 |
| `homing.js` | 导弹每帧最大转向量 |
| `control-mode.js` | 操作模式检测、持久化和摇杆转向速率 |
| `settings.js` | 设置项校验、持久化、触控布局参数和画质档位参数 |
| `companion-modes.js` | AI 战术化身的名称、配色、编队位置、射击参数和设置顺序 |
| `companion-identity.js` | 原三化身与同一 XINGYU 三预设两套表现配置；只管理称呼、头像和界面文案，不改变玩法 |
| `progression.js` | 累计得分、机体与涂装解锁门槛 |
| `leaderboard.js` | 排行榜昵称与分数校验、响应清洗和 API 封装 |
| `feedback.js` | 许愿池反馈文本校验与同源 `/api/feedback` 提交封装（fail-soft） |

`functions/api/feedback.js` 是同源 Cloudflare Pages Function：`POST` 写入绑定的 `FEEDBACK_KV` 命名空间，`GET`（需 `FEEDBACK_VIEW_TOKEN` 口令）列出历史反馈供 `/feedback-admin.html` 查看。排行榜的后端 `guan-arcade-api` 是独立外部 Worker，二者互不依赖。

`EnemyManager` 和 `Projectiles` 仍保存对象池与运行时更新，但数值决策和碰撞数学由规则层提供。`Companion` 首屏只创建当前低面数机体，其他载荷在首次切换时创建并缓存；切换动画只缩放和切换已缓存机体，不在每帧路径创建或销毁几何体。修复光环在 `Companion` 初始化时一次创建，运行时只更新可见性、变换和材质透明度。

同一 XINGYU 的三预设是默认表现层；`?version=old` 切换到原星羽、月澜、露可三化身表现。`assault`、`repair`、`salvage` 模式标识、数值、存档值与运行时状态保持不变；`story-data.js` 根据表现概念选择通讯名牌、头像和身份连续台词。

## 运行时依赖

各系统继续通过 `ctx` 连接。这个设计避免了大规模接线重写，也保留现有运行时性能。新规则模块通过普通参数接收数据，不直接访问 `ctx`。

后续缩小依赖时，应优先为 `HUD`、`Player` 和运行时协调器提供更窄的接口。无需引入通用服务容器或事件总线。

## 性能设计

项目继续保留以下优化：

- 普通敌机、子弹、导弹、热诱弹、粒子和临时精灵使用固定容量或对象池
- 子弹和粒子使用 TypedArray 保存连续数据
- 子弹通过 `InstancedMesh` 合并绘制
- 飞船使用合并几何体和共享资源
- 模块级临时向量、四元数和矩阵减少每帧分配
- 高速子弹使用线段扫掠碰撞

`metrics.js` 记录对象池缺口、实体峰值、帧时间和编队分离检查量。`?metrics` 和自动测试模式会启用这些统计。

## 当前剩余风险

### `EnemyManager` 仍然较大

波次、首领参数和掉落规则已经提取，普通敌机和首领的 Three.js 更新仍集中在 `EnemyManager`。下一步可以将普通敌机行为和首领攻击执行器移动到独立模块，同时让协调器保留对象池和公共查询。

### `Projectiles` 仍管理多种运行时对象

碰撞和转向数学已经提取。子弹、导弹、热诱弹、激光和新星仍共享一个运行时类。继续拆分前应先确认对象池和数据布局不会因模块边界增加每帧分配。

### `ctx` 仍允许宽访问

共享上下文适合当前规模，但模块可以读取超出自身需要的系统。新代码应优先传入具体函数或数据，避免继续扩大 `ctx`。

## 演进原则

1. 玩法数值调整与结构重构分开提交
2. 先提取纯函数和测试，再移动运行时对象
3. 保留对象池、连续数据和共享资源
4. 使用 Playwright 验证浏览器行为
5. 根据 `metrics.js` 和浏览器性能分析决定是否增加空间索引
