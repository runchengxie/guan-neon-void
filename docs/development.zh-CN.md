# 开发指南

[English](development.md) · [本地启动](../README.zh-CN.md)

游戏在浏览器里运行。Vite 编译 TypeScript，Three.js 渲染战场。飞船由 `src/ships.ts` 中的代码生成，WebP 头像放在 `public/avatars/`。私有子模块 `public/story` 只存放归档美术，正常构建不用初始化。

## 验证改动

运行 `npm run check`，依次执行 Biome、Vitest、TypeScript 检查和生产构建。另跑 `npm run lint:complexity` 检查复杂度。构建后用 `npm run check:size` 核对压缩后的 JS 和 CSS 大小，统计不含字体和图片。

用 `npx playwright install chromium` 安装浏览器。运行 `npm run test:e2e` 做浏览器回归，或用 `npm run test:e2e:smoke` 跑 CI 选取的用例。另跑 `npm run test:e2e:soak` 采样 30 秒战斗。Playwright 使用 SwiftShader 软件渲染，结果不能代表显卡速度。

在本地服务打开 `/?autotest&metrics&wave=10`，在控制台查看 `window.__NEON_VOID_TEST__.snapshot()`。快照记录帧时间、对象池缺口和敌机分离检查峰值。只加 `?metrics` 就能自己驾驶并收集统计。

## 发布

推送到 main 后，CI 通过会触发两个站点分别构建同一个提交。

| 站点 | 构建命令 | 服务范围 |
| --- | --- | --- |
| [GitHub Pages](https://runchengxie.github.io/guan-neon-void/) | `npm run build:pages` | 静态游戏、本地进度和离线资源，不提供成绩上传和许愿池。 |
| Cloudflare Pages | `npm run build` | 排行榜使用独立 Worker，许愿池通过 Pages Function 写入绑定的 KV。 |

静态版构建完成后，运行 `node scripts/check-pages.mjs` 验证项目子路径下的离线启动。两种构建都写入 `dist/`，预览前按目标站点重新构建。日常开发无需 Cloudflare 凭据。

[架构](architecture.md) · [测试清单](testing.md) · [运维](maintenance.md)
