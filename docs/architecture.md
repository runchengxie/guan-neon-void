
# 架构说明

## 规则和渲染的边界

规则直接接收数值和普通对象。例如 `src/combat/carrier-support.ts` 用相机投影敌舰，`carrier-rules.ts` 根据投影结果和舰间距离决定优先级及武器。回收补给的数值限制只依赖 `src/core/clamp.ts`。新增纯规则时把入口加入 `src/core/rule-boundaries.test.ts`，测试会沿导入路径检查非本地运行时依赖和常见浏览器全局变量。它无法覆盖所有间接访问。玩家和敌机运行时仍持有 Three.js 对象。

美术从程序化机体单向导出 GLB。游戏沿用实时机身着色器。WebGPU 粒子实验独立于游戏构建，见[开发说明](development.zh-CN.md)。

## 航母模式

`src/fleet/sim.ts` 以母舰为原点计算三维相对位置，同时记录母舰的世界坐标和速度。镜头切换保留战斗状态。首次选择航母时加载指挥界面。左键集火和右键开炮相互独立。`bridge.ts` 处理输入与暂停，按最长 1/60 秒分步推进。`view.ts` 复用主渲染器，离场时释放舰队场景。战机模式的进度和排行榜保持独立。

构建时 `configs/vite.config.js` 压缩静态 GLSL，把 Three.js 内嵌着色器单独写入带内容哈希的 JSON。启动时 `src/start.ts` 并行加载语言包与着色器，数据就绪后再导入主模块。离线缓存仍包含航母模块。升级 Three.js 后需复查生产包体积，在预览版检查材质和着色器编译。

航母背景在 `src/fleet/backdrop.ts` 中绘制，每五波进入下一片空域。波次决定噪声偏移、色调和星环角度，模拟层不消耗随机数。极高档仅在行星边缘沿视线穿过大气的区间取八个样本，光线碰到球面就停止。其他档位保留基础辉光。结果写入屏幕空间纹理，长边上限 1920 像素。切换空域、改变绘制尺寸、切换大气效果或恢复图形上下文时重绘。转动镜头不会重新生成背景。

## 立绘资源与 submodule

活跃头像位于主仓库 `public/avatars/`，随源码构建，在两个站点都按游戏页面所在目录加载。调试旧版与未启用立绘归档在私有仓库 `guan-neon-void-assets`，通过 submodule 挂到 `public/story`，主仓库不追踪这些二进制。新增或替换活跃头像请直接改 `public/avatars/` 并提交主仓库。

## 总体结构

项目是一个由 Vite 构建的浏览器端单页游戏。`src/main.ts` 创建 Three.js 渲染器、场景、相机和后处理管线，实例化运行时系统，并驱动主循环。

游戏规则已逐步从浏览器副作用中分离。纯规则模块不访问 DOM、WebGL、音频或本地存储，可以在 Node.js 中直接测试。运行时模块负责把规则结果应用到 Three.js 对象和界面。

## 语言与启动

`src/start.ts` 按网址参数、本地偏好和已有存档选择语言，安装词典后才导入 `src/main.ts`。剧情和机体表在模块初始化时读取文案。菜单切换语言会重新载入页面，让所有表使用同一套文案。`src/i18n.ts` 用英文补齐缺失的中文条目。网址和存档规则见[开发指南](development.zh-CN.md#语言与本地存档)。

`src/services/pilot-storage.ts` 在浏览器禁止访问本地存储时提供页内存储。游戏只把翻译结果交给界面，机体和章节仍用原有标识读写。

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
| `src/core/game-session.ts` | 游戏状态、得分、连击、开始、结算和菜单切换 |
| `src/ui/chapter-map.ts` | 章节入口与留言记录。写入浏览器存储失败时，本页仍能看见新留言 |
| `src/world/beacon-flight.ts` | 检查休整时间与航线净空，投影两道航标，用战机移动线段判断是否穿过圆面 |
| `src/ui/hangar.ts` | 机体、涂装、解锁锁定态、查询参数和本地存储 |
| `src/ui/upgrade-screen.ts` | 升级卡片渲染和选择流程 |
| `src/core/autotest.ts` | 自动驾驶、成功条件和浏览器测试快照 |
| `src/core/runtime-options.ts` | 调试查询参数解析 |
| `src/core/metrics.ts` | 帧时间、对象池和编队分离统计 |
| `src/input/touch-controls.ts` | 触屏摇杆、技能按钮簇、自动开火与各触屏子模块装配 |
| `src/input/touch-preferences.ts` | 左右手布局、按钮尺寸与控件透明度到 CSS 变量的即时同步 |
| `src/input/touch-companion-selector.ts` | AI 预设轻触轮换、长按扇形选择、冷却环与临时战斗降速 |
| `src/input/touch-missile-chip.ts` | 导弹武器条的短按切换、长按快速发射与取消释放 |
| `src/companions/companion-repair-aura.ts` | 修复模式的双层能量环、环绕加号与脉冲亮度动画 |

## 规则层

| 模块 | 规则 |
| --- | --- |
| `src/combat/scoring.ts` | 连击倍率和击坠得分 |
| `src/enemies/waves.ts` | 波次预算、敌机解锁、首领波次和进攻名额 |
| `src/enemies/boss-rules.ts` | 首领生命系数、移动参数和模式切换 |
| `src/combat/drops.ts` | 掉落概率和掉落类型 |
| `src/combat/collision.ts` | 线段与球体、射线与球体命中计算 |
| `src/combat/homing.ts` | 导弹每帧最大转向量 |
| `src/input/control-mode.ts` | 操作模式检测、持久化和摇杆转向速率 |
| `src/types/settings.ts` | 设置项校验、持久化、触控布局参数和画质档位参数 |
| `src/companions/companion-modes.ts` | AI 预设的名称、配色、编队位置、射击参数和设置顺序 |
| `src/companions/companion-identity.ts` | 同一 XINGYU 三预设的称呼、头像和界面文案配置。只管理表现层，不改变玩法 |
| `src/player/progression.ts` | 累计得分、机体与涂装解锁门槛 |
| `src/services/leaderboard.ts` | 排行榜昵称与分数校验、响应清洗和 API 封装 |
| `feedback.js` | 许愿池反馈文本校验与同源 `/api/feedback` 提交封装（fail-soft） |

`functions/api/feedback.js` 是同源 Cloudflare Pages Function：`POST` 写入绑定的 `FEEDBACK_KV` 命名空间，`GET`（需 `FEEDBACK_VIEW_TOKEN` 口令）列出历史反馈供 `/feedback-admin.html` 查看。排行榜的后端 `guan-arcade-api` 是独立外部 Worker，二者互不依赖。

`EnemyManager` 和 `Projectiles` 仍保存对象池与运行时更新，但数值决策和碰撞数学由规则层提供。`Companion` 首屏只创建当前低面数机体，其他载荷在首次切换时创建并缓存。切换动画只缩放和切换已缓存机体，不在每帧路径创建或销毁几何体。修复光环在 `Companion` 初始化时一次创建，运行时只更新可见性、变换和材质透明度。

同一 XINGYU 的三预设是唯一的僚机表现层。`assault`、`repair`、`salvage` 模式标识、数值、存档值与运行时状态保持不变。`src/story/story-data.ts` 提供通讯名牌、头像和身份连续台词。

`src/ui/crew-quarters.ts` 在机库里显示值班室。进入时读取当前僚机预设，浏览期间只更新本页的通话对象和话题。切回战机整备时恢复 3D 预览。预览隐藏期间不调整画布，避免高分屏反复把绘制缓冲区尺寸当成 CSS 像素。

`src/ui/hangar-framing.ts` 根据机身顶点的旋转范围和相机视锥取景。换机或改变画幅时重算尺度。菜单和机库通过 `setShipPreview` 显示预先算好的明暗，着色顶点由同机型共享。起飞时恢复原来的战斗材质。

`src/models/airframes.ts` 用多边形截面构成三款战机的机身与机翼。每款主机身合成一组填充面和一组轮廓线。引擎和升级模块另外绘制。游戏用 `paint` 顶点色配合 `src/models/hull-finish.ts` 实时布光。`src/world/carrier.ts` 构建母舰，`src/ui/departure.ts` 在出发倒计时显示起飞架。`src/models/ships.ts` 保留碰撞半径、武器挂点和引擎位置。改变机翼外形不会自动改变碰撞判定。

## 运行时依赖

各系统继续通过 `ctx` 连接。这个设计避免了大规模接线重写，也保留现有运行时性能。新规则模块通过普通参数接收数据，不直接访问 `ctx`。

后续缩小依赖时，应优先为 `HUD`、`Player` 和运行时协调器提供更窄的接口。无需引入通用服务容器或事件总线。

## 章节场景

`src/world/environment.ts` 按波次切换天空和地标。第一次到达一章时，`src/world/chapter-scenery.ts` 按形状合批创建实例网格，再次进入时复用。每次只显示当前章。`src/world/planet.ts` 让行星和光环共用光照方向，换章时更新着色器参数和倾角。详见[关卡设计](level-design.md)。

## 性能设计

项目继续保留以下优化：

- 普通敌机、子弹、导弹、热诱弹、粒子和临时精灵使用固定容量或对象池
- 子弹和粒子使用 TypedArray 保存连续数据
- 子弹通过 `InstancedMesh` 合并绘制
- 飞船使用合并几何体和共享资源
- 模块级临时向量、四元数和矩阵减少每帧分配
- 高速子弹使用线段扫掠碰撞

`src/rendering/render-pipeline.ts` 只为纯白主题和硬件加速的极高档启用后处理。场景颜色和深度各采样一次，不再给超采样画面叠加多重采样抗锯齿。泛光从宽高各为场景四分之一的纹理提取亮部，使用不同层级的缩略纹理生成光晕。最后一次绘制完成透镜和色调映射，纯白主题在同一次绘制中转为墨色。

`src/core/metrics.ts` 在前台战斗中检测卡顿，无需调试开关。极高档或纯白主题预热半秒后，每 0.75 秒检查一次。平均帧率低于 50 或至少两成的帧耗时达到 1/30 秒，算作一次卡顿。连续两次卡顿会触发[分辨率调整](development.zh-CN.md)，暂停或切换显示模式会重置采样。连续六个窗口都卡顿时，游戏提示玩家暂停后选择是否降档。深空高画质则预热 6 秒，连续两个 5 秒窗口低于 42 帧或慢帧占比达到两成时提示。低画质不再提示。

`?metrics` 和自动测试模式会额外记录对象池缺口、实体峰值、帧时间和编队分离检查量。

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
5. 根据 `src/core/metrics.ts` 和浏览器性能分析决定是否增加空间索引
