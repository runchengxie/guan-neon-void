// 机库装配（局前准备间）的数据模型。
//
// 与局内 upgrade-screen 的临时动态升级（upStacks）刻意区分：
// 这里是「持久基础层」，写进 localStorage，每次开局叠加在机型基准之上。
// upStacks 是当局临时层，重开即清空，二者互不覆盖。

// 被动改装平权系数：与机型基准相加（hull/shield）或相乘（firepower/engine）。
export interface LoadoutPassive {
  hull: number; // +maxHp 平加权，范围 [0, 300]，默认 0
  shield: number; // +maxShield 平加权，范围 [0, 150]，默认 0
  firepower: number; // dmgMul 加法系数，范围 [-0.1, 0.25]（-10%..+25%），默认 0
  engine: number; // speedMul 加法系数，范围 [-0.1, 0.2]，默认 0
}

// 一个完整装配预设：机型 + 涂装 + 被动改装。
export interface Loadout {
  id: string;
  name: string;
  ship: string; // variantId
  skin: string; // skinId
  passive: LoadoutPassive;
}
