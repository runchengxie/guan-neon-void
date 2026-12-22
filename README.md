# NEON VOID · 霓虹虚空

[简体中文](README.zh-CN.md) · [Play in your browser](https://runchengxie.github.io/guan-neon-void/)

Fly a fighter through six chapters of space combat. Pick an upgrade between waves and face a boss every five waves. The game is in Chinese.

For now, you can fly any of the three fighters from your first run. Pick one in 进入机库 (Hangar) or stop by the [Crew Room](docs/portraits.md) to ask who took the last cherry.

- **剧情模式 (Story)** starts with a skippable flight lesson. Your wingmate can attack, repair your ship or collect supplies. Finish Story and try chapter one again for a different greeting.
- **挑战模式 (Solo)** gives you a daily kill streak target. Make the next kill within four seconds to keep the streak going.

Steer with the mouse and hold left click to fire. Hold D to roll right or press D and Space to dodge right. In Story, tap F to change wingmates. Esc pauses and releases the mouse. On a phone, steer with the stick and line up a target to fire automatically. [Controls and graphics settings](docs/flight.md)

The GitHub Pages edition saves progress in this browser. It has no online leaderboard or feedback form.

## Run locally

Install Git and Node.js 22.12 or newer, then run the following commands.

```sh
git clone https://github.com/runchengxie/guan-neon-void.git
cd guan-neon-void
npm ci
npm run dev
```

Open the local URL printed by Vite. All playable art is included.

[Developer guide](docs/development.md) · [Export to Blender](docs/development.md#export-to-blender) · [Project notes in Chinese](docs/README.md) · [License](LICENSE) (all rights reserved)
