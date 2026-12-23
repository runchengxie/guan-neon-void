# 开发指南

[English](development.md) · [本地启动](../README.zh-CN.md) · [多代理开发复盘](swarm-experiment.zh-CN.md)

游戏在浏览器里运行。Vite 编译 TypeScript，Three.js 渲染战场。`src/models/airframes.ts` 生成玩家的三款战机机身，`src/models/ships.ts` 设置武器挂点和引擎特效。开发和游玩都不需要安装 Blender。

从机尾看，疾风有两片向外倾斜的尾翼。重锤的宽肩装甲下方有四台引擎，幻影的翼尖分叉后向内折回。每架战机的机身和轮廓各绘制一次。`src/models/airframes.test.ts` 会比较三款战机从后方投影得到的轮廓。

WebP 头像放在 `public/avatars/`。私有子模块 `public/story` 只存放归档美术，正常构建不用初始化。

## 源码与工具

从 `src/start.ts` 和 `src/main.ts` 看启动流程。战斗规则在 `src/combat/`，场景在 `src/world/`，界面和样式在 `src/ui/`。单元测试与对应模块放在一起。浏览器测试留在 `tests/e2e/`，Cloudflare 接口在 `functions/`。

在项目根目录使用 npm 脚本。脚本已指定 `configs/` 下的 Vite、Vitest 和 Playwright 配置。直接运行工具时需要指定路径，例如 `npx playwright test --config configs/playwright.config.js`。

`npm run format` 用 Biome 格式化工具配置。需要时可加源码路径，例如 `npm run format -- src/core/settings.ts`。`npm run lint` 检查代码和导入顺序，格式检查只覆盖工具配置。编辑器仍可通过 `.editorconfig` 统一文档缩进和换行。

## 可选的粒子实验

安装 Playwright 的 Chromium 后运行 `node scripts/webgpu-particles.mjs`。脚本离线计算 6000 个粒子运动 60 步后的位置，与 CPU 结果比较。跳过表示浏览器没有可用的适配器。通过只说明位置误差在容许范围内。实验不测速度，游戏仍使用 WebGL。在 Windows 上，脚本只为本次浏览器进程关闭 DXC。

## 导出到 Blender

运行 `npm ci` 后，在项目根目录执行以下命令。建议把文件放到仓库外。

```sh
npm run export:airframes -- ../neon-airframes
```

命令会按需创建目录。如果 `interceptor.glb`、`striker.glb` 或 `phantom.glb` 已存在，命令会停止，保留原文件。在 Blender 里选择「文件 → 导入 → glTF 2.0」，打开其中一个文件。切到材质预览即可查看原始线性顶点色，涂装里没有烘入机库灯光。导出的机身沿用 Blender 编队的合金参数（金属度 0.38，粗糙度 0.37）。

每款机身保留游戏原点，游戏里的一个单位按一米导出。导入 Blender 后，机头朝 +Y，上方为 +Z。轮廓是独立网格，只含边。要渲染线条，可将其转成曲线并设置倒角深度。导出内容不含武器和引擎特效。这里只支持单向导出，修改 GLB 不会改变游戏。

导出三份 GLB 后，在项目根目录运行以下命令，生成可编辑的编队工程。脚本已用 Blender 4.5.18 LTS 验证。如果 PATH 中没有 Blender，请用程序的实际路径替换命令中的 `blender`。

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/build-fleet.py -- ../neon-airframes --render
```

脚本会在 GLB 旁生成 `Neon-Fleet.blend` 工程和一张 1280 × 720 的 EEVEE 预览图 `Formation.png`。去掉 `--render` 可只生成工程。输出文件已存在时，脚本会停止。每架飞机单独成组。机身的 `SourceRGB` 保存原始颜色，`Paint` 保存棚拍用的涂装。接缝和灯带可以按曲线编辑。工程保存后可独立打开，无需 GLB。预览图采用棚拍灯光，和游戏内的画面会有差异。

## 语言与本地存档

`src/start.ts` 先载入英语词典，再导入 `src/main.ts`。修改文案时，请同步维护 `src/locales/en-US/` 和 `src/locales/zh-CN/` 里的键和占位符。只翻译显示内容。机型标识、存档格式和接口字段保持一致。

在菜单切换语言后，页面会重新载入，浏览器用 `neonvoid.locale` 记住选择。网址里的 `lang` 优先。两者都没有时，浏览器里已有 `neonvoid.meta` 存档的玩家使用中文。新玩家和无法识别的语言代码默认使用英文。中文文件加载失败时，本次改用英文，保留已保存的语言偏好。英语词典加载失败时，可以在启动画面重试。

浏览器禁止访问本地存储时，游戏通过网址切换语言，进度在页面刷新前有效。GitHub Pages 和 Cloudflare 各自保存进度。Service Worker 安装时会缓存两套词典。

## 验证改动

合并前，GitHub 要求 [CI](../.github/workflows/ci.yml) 的 `test` 任务基于最新 `main` 通过。项目不安装 Git 钩子，可在本地提前运行检查。

运行 `npm run check`，依次执行 Biome、Vitest、TypeScript 检查和生产构建。另跑 `npm run lint:complexity` 检查复杂度。构建后用 `npm run check:size` 核对压缩后的 JS 和 CSS 大小，统计不含字体和图片。

用 `npx playwright install chromium` 安装浏览器。运行 `npm run test:e2e` 做浏览器回归，或用 `npm run test:e2e:smoke` 跑 CI 选取的用例。另跑 `npm run test:e2e:soak` 采样 30 秒战斗。Playwright 默认使用 SwiftShader。设置 `NEON_VOID_TEST_GPU=1` 后可在本地请求硬件加速，Chromium 仍可能回退到软件渲染。

在 Windows 上，Playwright、Pages 检查和渲染基准脚本会模拟指针锁定，避免占用桌面鼠标。要验证浏览器原生锁定，请在 Linux 上运行浏览器测试。

在本地服务打开 `/?autotest&metrics&wave=10`，在控制台查看 `window.__NEON_VOID_TEST__.snapshot()`。快照记录帧时间、对象池缺口和敌机分离检查峰值。只加 `?metrics` 就能自己驾驶并收集统计。

比较画质时，请固定浏览器视口和显卡。打开 `/?autotest&e2e&metrics&wave=16`，在战斗中查看 `window.__NEON_VOID_TEST__.snapshot().renderPixelRatio`。极高画质和纯白主题会限制 3D 画布的像素总数。持续掉帧时，游戏可以逐次将渲染像素比降低 25%。切换画质或主题会重置临时调整。

| 渲染方式 | 初始像素上限 | 降档后的像素下限 |
| --- | ---: | ---: |
| SwiftShader 等软件渲染器的纯白主题（所有画质） | 921,600 | 518,400 |
| 硬件渲染的纯白主题，或极高画质的深空主题 | 4,096,000 | 1,440,000 |

软件渲染的纯白主题启动时，每个 CSS 像素最多渲染一个像素。其他组合仍受对应画质的像素比限制。如果视口的 CSS 像素总数低于表中下限，就按视口大小计算下限。画布保持原有宽高比，仪表大小不变。

先运行 `npm run build:pages`，再执行 `node scripts/benchmark-render.mjs 1920 1080`。脚本在端口 4197 启动本地服务，用独立的 Chromium 浏览器环境逐一比较四组主题和画质。每组从第 16 波开始，持续 10 秒。输出包含渲染设备、画布尺寸、全程平均帧率和后 5 秒的帧率及帧间隔第 95 百分位。脚本测量浏览器动画回调间隔。比较前请核对显卡名称，软件渲染会跳过部分特效。

## 发布

推送到 main 后，CI 通过会触发两个站点分别构建同一个提交。

| 站点 | 构建命令 | 服务范围 |
| --- | --- | --- |
| [GitHub Pages](https://runchengxie.github.io/guan-neon-void/) | `npm run build:pages` | 静态游戏、本地进度和离线资源，不提供成绩上传和许愿池。 |
| Cloudflare Pages | `npm run build` | 排行榜使用独立 Worker，许愿池通过 Pages Function 写入绑定的 KV。 |

静态版构建完成后，运行 `node scripts/check-pages.mjs` 验证项目子路径下的离线启动。两种构建都写入 `dist/`，预览前按目标站点重新构建。日常开发无需 Cloudflare 凭据。

## 章节图片

安装 Playwright Chromium 后，运行 `npm run render:chapters -- ../chapter-views`。请指定新目录。脚本通过本机 4269 端口启动 Vite，用固定随机种子和机位渲染六张图，并检查总体积。可设置 `NEON_VOID_TEST_GPU=1` 启用可用的硬件特效。软件渲染省去起飞架、母舰和远景尘埃带。不同显卡的输出会有差异，核对后再复制到 `public/chapters/`。

章节选择页使用 `public/chapters/` 下六张 680 × 225 的游戏实景图。文件名对应章节 ID，例如 `ch1.webp`。静态构建复制这个目录，Service Worker 预缓存图片。离线测试会逐张解码。

[架构](architecture.md) · [测试清单](testing.md) · [运维](maintenance.md)
