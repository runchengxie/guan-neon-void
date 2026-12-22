# 霓虹虚空 · NEON VOID

[English](README.md) · [直接开玩](https://runchengxie.github.io/guan-neon-void/)

驾驶战机闯过六章太空战。你可以在波次之间选择升级，每五波会遇到一位首领。游戏界面为中文。

三架战机暂时都能零分试玩。起飞前，进机库挑一架，或者去[值班室](docs/portraits.zh-CN.md)问问谁拿走了最后一颗樱桃。

- 第一次玩，选剧情模式。飞行教学可以跳过。僚机能帮你攻击、修复战机或收集补给。通关后再玩第一章，听听诺娃说什么。
- 想单飞，选挑战模式。每天有一个连击目标，击坠敌机后，在四秒内击坠下一架就能续上连击。

用鼠标转向，按住左键开火。按住 D 向右横滚，同时按空格向右闪避。剧情模式下轻按 F 切换僚机。按 Esc 暂停并释放鼠标。手机上用摇杆转向，瞄准后自动开火。[查看操作和画质设置](docs/flight.zh-CN.md)

GitHub Pages 版把进度保存在当前浏览器里，不提供在线排行榜和许愿池。

## 在自己的电脑上运行

先装好 Git 和 Node.js 22.12 或更高版本，再在终端运行下面的命令。

```sh
git clone https://github.com/runchengxie/guan-neon-void.git
cd guan-neon-void
npm ci
npm run dev
```

打开终端里 Vite 显示的本地网址就能玩。仓库里已包含游戏所需的美术资源。

[开发指南](docs/development.zh-CN.md) · [导出到 Blender](docs/development.zh-CN.md#导出到-blender) · [项目文档](docs/README.md) · [版权声明](LICENSE)（保留所有权利）
