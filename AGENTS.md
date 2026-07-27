# 项目协作约定

本文件供开发者、代码审查者和自动化开发工具使用。修改代码前应先阅读 `README.md`，涉及模块边界或测试策略时继续阅读 `docs/architecture.md` 与 `docs/testing.md`。

## 项目定位

NEON VOID 是一个基于 Three.js、Vite 和原生浏览器 API 的单页 3D 游戏。游戏源码使用 TypeScript（`.ts`），导入语句保留 `.js` 扩展名以适配打包器解析。项目不使用前端框架，也没有服务端运行时。

当前实现重视运行时性能，主要手段包括对象池、实例化网格、合并几何体、共享材质和复用临时向量。修改相关代码时需要保留这些约束，避免在每帧更新路径中频繁创建对象。

## 常用命令

```bash
npm install
npm run dev
npm run lint
npm run lint:complexity
npm test
npm run test:watch
npm run test:e2e
npm run build
npm run check
npm run check:all
```

提交前至少运行 `npm run check`。涉及画面、输入、音频、自动测试或玩法节奏的改动还需要运行 `npm run test:e2e`，并完成 `docs/testing.md` 中的手工回归项目。

## 代码组织

- `src/main.ts` 负责渲染初始化、系统装配、顶层事件和主循环
- `src/game-session.ts`、`src/hangar.ts`、`src/upgrade-screen.ts` 和 `src/autotest.ts` 负责入口文件提取出的浏览器流程
- `src/waves.ts`、`src/boss-rules.ts`、`src/drops.ts`、`src/scoring.ts`、`src/collision.ts` 和 `src/homing.ts` 保存可独立测试的规则
- `src/player.ts` 负责玩家状态、移动、武器和技能
- `src/enemies.ts` 负责敌机对象池、运行时行为和协调
- `src/projectiles.ts` 负责子弹、导弹、热诱弹、激光和运行时碰撞
- `src/ships.ts` 负责程序化模型、材质和资源缓存
- `src/environment.ts`、`src/effects.ts`、`src/audio.ts` 和 `src/hud.ts` 分别负责场景、特效、声音和界面
- `src/story.ts` 与 `src/story-data.ts` 负责剧情覆盖层与台词数据，`src/hud.ts` 提供 `comm()` 非阻塞通讯。这些模块面向界面，不进入纯规则层
- `src/input.ts`、`src/upgrades.ts` 和 `src/utils.ts` 应尽量保持小型、明确并便于单元测试

新增功能应放入职责最接近的模块。不要继续把独立功能堆入 `main.js` 或 `EnemyManager`。当一个模块同时承担状态管理、资源创建、规则计算和界面副作用时，应先提取纯逻辑，再拆分运行时对象。

## JavaScript 风格

- 使用 ES 模块和显式的 `.js` 扩展名
- 使用 2 个空格缩进，并保留现有分号风格
- 类名使用 `PascalCase`，变量与函数使用 `camelCase`，模块级常量使用 `UPPER_SNAKE_CASE`
- 面向用户的界面文案使用自然、清楚的中文
- 代码标识符使用英文，注释只解释意图、约束和容易误解的行为
- 避免重复导入、未使用参数、未使用局部变量和无法到达的分支
- 每帧调用的函数中尽量复用向量、四元数、矩阵和数组
- 共享临时对象不能跨函数调用长期保存，也不能作为持久状态引用
- 不要为了套用设计模式增加通用容器、服务定位器或多层转发

PEP 8 和 basedpyright 面向 Python，本项目不适用。TypeScript 侧的质量工具以 Biome 为主（静态检查、风格统一）、类型检查以 `tsc --noEmit` 为主，配合 Vitest 单元测试与 Playwright 浏览器端测试。Biome 的配置文件是 `biome.json`，格式化当前未启用，只做静态检查。

## 文档风格

中文说明文档使用中文标点。括号优先使用全角形式，代码、路径、命令和标识符使用行内代码格式。

文档应直接说明事实、限制和操作步骤。避免翻译腔、中英标点混用、无必要的强调、连续反问和绕行表达。功能名称可以保留必要的英文专有名词，例如 Three.js、Vite、WebGL、Web Audio API、Vitest 和 Cloudflare Pages。

修改功能、命令、目录结构、调试参数或测试范围时，需要同步更新 `README.md` 和对应的 `docs/` 文件。

## 测试要求

- 随机逻辑必须通过固定随机源或模拟返回值进行确定性测试
- 纯规则函数应覆盖正常输入、边界输入和无可用结果的情况
- 状态对象的修改需要验证返回值和副作用
- 输入测试需要覆盖按下、持续按住、单帧触发、失焦重置和解除指针锁定
- 修复缺陷时应先添加能够复现问题的测试
- 测试名称可以使用英文，但应清楚描述行为和预期结果

不要用大量随机循环代替确定性断言。小概率失败仍然会失败，只是通常挑在发布前几分钟出现。

## 变更边界

以下改动需要额外谨慎：

- 修改对象池容量、实例化网格布局或交换删除逻辑
- 修改共享材质、几何体缓存和资源释放逻辑
- 修改主循环顺序、时间步长、碰撞检测或相机更新顺序
- 修改首领阶段、波次预算、敌机进攻名额和掉落概率
- 修改指针锁定、浏览器音频恢复和本地存储键名

大规模重构应拆成可独立验证的步骤。先提取纯函数和测试，再移动职责，最后调整调用关系。一次提交同时改玩法数值、渲染路径和模块结构，会让审查失去有效依据。

## 提交检查

提交前确认以下事项：

- `npm run check` 通过
- 新增或修改的规则有对应测试
- 浏览器中可以进入游戏、暂停、继续和重新开始
- 三种武器、三种技能、升级选择和首领波次仍可运行
- 控制台没有新增异常或持续警告
- 文档与实际命令、功能和限制一致
