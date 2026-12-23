# 霓虹虚空 · NEON VOID

[直接开玩](https://runchengxie.github.io/guan-neon-void/?lang=zh-CN) · [English](README.md)

驾驶战机闯过六片星域，每五波打一次首领。机库里的三架战机都能零分试玩。遇到首领后，可以在选章页单独练习。

第一次玩可以选剧情模式。跟着教学飞一圈，再带上僚机出发。挑战模式每天有一个连击目标，击落敌机后，四秒内打掉下一架就能接上连击。

移动鼠标转向，按住左键开火。按 V 切换视角，按 D 向右横滚，剧情模式按 F 切换僚机，按 Esc 暂停。手机上用摇杆转向，锁定后脉冲炮和激光自动开火。长按导弹键发射导弹。

首次游玩默认使用极高画质。持续卡顿时，暂停后可以降低一档。

[飞行操作](docs/flight.zh-CN.md) · [认识队友](docs/portraits.zh-CN.md)

主菜单可以切换中英文。浏览器允许本地存储时，GitHub Pages 版会在当前浏览器保存进度。这个版本没有在线排行榜和反馈表单。

剧情模式下，能量蓄满后按 Q，呼叫母舰攻击标记目标。

想指挥母舰，可以选[航母无尽](docs/flight.zh-CN.md#航母无尽)，自己调配电力，派舰载机迎敌。

## 在自己的电脑上运行

先装好 Git 和 Node.js 22.12 或更高版本，再在终端运行下面的命令。

```sh
git clone https://github.com/runchengxie/guan-neon-void.git
cd guan-neon-void
npm ci
npm run dev
```

打开终端里 Vite 显示的本地网址就能玩。仓库里已包含游戏所需的美术资源。

[开发指南](docs/development.zh-CN.md) · [待办清单](docs/roadmap.zh-CN.md) · [导出到 Blender](docs/development.zh-CN.md#导出到-blender) · [项目文档](docs/README.md) · [版权声明](LICENSE)（保留所有权利）
