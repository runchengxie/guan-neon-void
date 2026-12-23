# 技术栈

本文档汇总 NEON VOID 使用的技术栈与各自职责。版本以 `package.json` 与锁文件为准。

## 运行时与构建

- TypeScript：全部游戏源码使用 TypeScript，导入语句保留 `.js` 扩展名以适配打包器解析
- Vite 8：开发服务器与生产构建，要求 Node.js 22.12 或更高
- Three.js：3D 渲染、程序化模型、后处理与实例化网格
- vite-plugin-pwa：Service Worker 与离线缓存，支持手机添加到主屏幕并离线游玩

## 质量工具

- Biome：静态检查与风格统一，配置文件为 `biome.json`。对 `configs/` 启用格式检查，源码按需格式化。覆盖 `src/**/*.ts` 与工具 `.js`/`.mjs`
- oxlint：函数级复杂度检查（`npm run lint:complexity`），补足 Biome 不提供圈复杂度指标的缺口
- tsc：`tsc --noEmit` 做类型检查
- Vitest：单元测试，覆盖纯规则、状态变更与输入生命周期
- Playwright：浏览器端流程测试（冒烟、稳定性、界面调试）
- husky：pre-push 钩子，推送前运行 `check` 与 `lint:complexity`。Playwright 冒烟测试由 CI 运行，已从本地钩子移出

## 部署与后端

- Wrangler：Cloudflare Pages 部署，已固定为开发依赖
- Cloudflare Pages Functions：许愿池反馈函数 `functions/api/feedback.js`，写入绑定的 KV 命名空间
- 外部 Worker `guan-arcade-api`：独立的共享排行榜后端，与许愿池互不依赖
- sharp：由内置 SVG 重新生成 PWA 图标 PNG

## 性能相关

- 对象池、TypedArray 连续数据、实例化网格（`InstancedMesh`）、合并几何体与共享材质：运行时性能的基础手段
- rollup-plugin-visualizer：构建产物体积分析（`npm run analyze`）

## 不使用的技术

- 不使用前端框架（React、Vue 等），界面由原生 DOM 与 Canvas 叠加层实现
- 没有服务端运行时，后端只通过 Cloudflare Pages Functions 与外部 Worker 提供
- basedpyright、PEP 8 等 Python 工具不适用于本项目
