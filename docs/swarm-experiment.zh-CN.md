# xQc 风格的多代理开发实验

[English](swarm-experiment.md) · [开发指南](development.zh-CN.md) · [下载实验版本](https://github.com/runchengxie/guan-neon-void/releases/tag/flight-2026.12.22)

2026 年 12 月 21 日至 22 日 · [从 `3243aa4` 到 `4ee184e` 的改动](https://github.com/runchengxie/guan-neon-void/compare/3243aa4...4ee184e)

这次最适合并行做的是能分别验收的工作。一个代理检查通讯卡缩小后能不能认出人物，另一个可以同时测帧时间。几个分支一起改飞行控制时，合并就费事了。下次我会把输入和渲染的共用代码交给一个人或一个代理负责。

## 当时怎么提的需求

项目发起人把这次尝试叫作 xQc 风格。下面两句出自本次对话，记录的是当时给项目组的指令。

> swarm it，搞一大堆subagent一起干活
>
> zerg it

发起人让代理自行决定小事，要求保留一个随时能玩的线上版本，自己边玩边补充意见。人数最多时，一个主代理协调三个子代理。独立任务各用一个 Git 工作树，合并前再接上最新主线。

有一次，试玩反馈把卡顿范围缩小到了一个画质档位。

> 只有极高才卡，而且会变得很卡

有了这个条件，我们就能在同一台电脑上切换画质做对照。检查全屏渲染流程时，发现极高档的渲染目标用了八重采样。后续改动减少了这部分计算，又限制了场景渲染的像素总量。前面两句短提示词并没有指定这些做法。

## 玩家能看到哪些变化

从 #66 到 #85，一共合并了 20 个 PR。这个数字覆盖整段开发，包含明确提出 swarm 之前的工作。下面几处可以直接试玩。

| 怎么试 | 能看到什么 | 相关改动 |
| --- | --- | --- |
| 用新存档进机库 | 三架战机的轮廓各不相同，零分都能试。奖励涂装仍需积分。 | [#77](https://github.com/runchengxie/guan-neon-void/pull/77)、[#81](https://github.com/runchengxie/guan-neon-void/pull/81) |
| 先去值班室，再进剧情模式 | 队员换上便装。战斗通讯卡避开了触屏操作区。 | [#78](https://github.com/runchengxie/guan-neon-void/pull/78)、[#83](https://github.com/runchengxie/guan-neon-void/pull/83) |
| 在两波敌机之间穿过双环 | 每章能收集一条留言。六章共用一片战斗空域，各有不同的地标。 | [#75](https://github.com/runchengxie/guan-neon-void/pull/75)、[#85](https://github.com/runchengxie/guan-neon-void/pull/85) |
| 按住 D，剧情模式下轻按或长按 F，再换武器 | 机身向右倾斜，长按 F 会打开僚机选择菜单。不同武器的弹道也更容易分辨。 | [#79](https://github.com/runchengxie/guan-neon-void/pull/79)、[#82](https://github.com/runchengxie/guan-neon-void/pull/82) |
| 在主菜单切换语言 | Service Worker 安装完成后，断网也能切换英文和简体中文。 | [#84](https://github.com/runchengxie/guan-neon-void/pull/84) |

## 哪些地方返了工

- 英文主菜单能放进 320 像素宽的屏幕。点进设置，回收僚机选项却被挤到了屏幕外。逐页检查时又发现，喷流强度控件被写成了文本框。现在的[回归测试](../tests/e2e/language.spec.js)会把滑块调到 95%，切换语言后再核对一次。
- 在软件渲染较慢的电脑上，选择第二章后可能先看到第一章。游戏现在会在绘制首帧前设置场景。[选章测试](../tests/e2e/chapter-select.spec.js)会在点击出发的那一刻核对章节编号。
- 浏览器测试曾经会锁住开发机的鼠标。[#76](https://github.com/runchengxie/guan-neon-void/pull/76) 隔离了 Windows 测试中的鼠标捕获，Linux 继续验证浏览器原生锁定。最终版本通过了 414 个单元测试，Windows 跑过 46 个浏览器用例和一次 30 秒稳定性测试。Linux 也通过了单元测试和 10 个定向浏览器用例。

## 下次在哪台机器上测

建议把日常检查和无头浏览器回归放到 Linux。要试原生鼠标锁定，就用那边的独立显示会话。改动渲染或输入后，在 Windows 开发机上用实际显卡做一次短测，自动化测试继续模拟鼠标锁定。Linux 测试通过，仍然无法判断这台 Windows 电脑上的帧率。比较帧率前，先核对渲染后端和缓冲区尺寸。

## 实测能说明什么

[极高画质](https://github.com/runchengxie/guan-neon-void/pull/68)和[软件渲染下的纯白主题](https://github.com/runchengxie/guan-neon-void/pull/70)分两次调整。早期在 1280 × 720 下各测了 8 秒，深空极高平均 12 帧，纯白极高平均 13 帧。下表是发布版的平均帧率。用 Chromium 在 Intel Iris Xe 上跑第 16 波，图形后端为 Direct3D 11，每组测一次，每次 10 秒。

| 浏览器视口 | 深空高 | 深空极高 | 纯白高 | 纯白极高 |
| --- | ---: | ---: | ---: | ---: |
| 1280 × 720 | 60 FPS | 58 FPS | 60 FPS | 58 FPS |
| 2560 × 1440 | 58 FPS | 55 FPS | 55 FPS | 54 FPS |

在 2560 × 1440 下，两次极高档测试结束时，场景内部分辨率都降到了 2023 × 1138。前后采样时长不同，游戏版本也有变化。这些结果只能说明这台机器上的表现，无法单独算出提示词起了多大作用。

复测发布版时，在新克隆的仓库检出 `flight-2026.12.22`，按[开发指南](development.zh-CN.md)准备 Node.js 和 Playwright。比较结果时，记得核对输出里的显卡名称和最终缓冲区尺寸。

```sh
npm ci
npx playwright install chromium
npm run build:pages
node scripts/benchmark-render.mjs 1280 720
node scripts/benchmark-render.mjs 2560 1440
```

## 下次可以怎么提

下面是复盘后整理的提示词。

> 保留一个随时能玩的版本。给每个代理分配可独立验收的任务，写清楚怎么展示结果。共用的输入和渲染代码指定一个负责人。先复现试玩反馈，再改代码。合并后在桌面和触屏上复测。约定的检查通过就停止加功能，记录交付内容和仍未确认的问题。

这次没有单代理对照组，也没有完整的 token 账单或玩家留存数据。下次想比较开发成本，可以从同一个提交出发，给两组相同的任务、验收条件和时间预算，分别记录 token 用量和整合返工耗时。
