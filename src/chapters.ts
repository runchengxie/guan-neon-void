// 章节地图数据：把 30 波连打切成可跳转的若干章节，每章以一个 Boss 收尾。
// 每章起始波次对齐现有 Boss 波（5 的倍数），Boss 种类沿用 BOSS_KINDS 的 kind。
// 纯数据，UI 与开局逻辑都从这里读，新增或调整章节只改本文件。

export interface ChapterDef {
  id: string;
  title: string;
  startWave: number;
  endWave: number;
  bossKind: number;
  blurb: string;
  // Gate offsets (x1, y1, x2, y2) in the ship's frame at the wave break.
  course: [number, number, number, number];
  courseHint: string;
  note: string;
  // 防御层代号：每章一条原创神话代号（山海经公共词，非任何现实产品名），用于母舰机库与枢纽屏。
  code: string;
  isFinal?: boolean;
}

export const CHAPTERS: ChapterDef[] = [
  {
    id: 'ch1',
    title: '第一章 边境失联',
    startWave: 1,
    endWave: 5,
    bossKind: 0,
    blurb: '边境航标一夜全灭，先弄清六位首领守在这里的原因。',
    code: '烛龙',
    course: [-7, 0, -24, 0],
    courseHint: '稍向左转，沿弧线飞过两圈',
    note: '星羽 · 舰长，我把咱们飞过的第一盏灯拍下来了。您放大看，右下角那截翅膀是我。',
  },
  {
    id: 'ch2',
    title: '第二章 土星环背面',
    startWave: 6,
    endWave: 10,
    bossKind: 1,
    blurb: '线索指向土星环背面，第二位首领正在那里绕圈巡航。',
    code: '毕方',
    course: [7, 0, 24, 0],
    courseHint: '向右压一点，第二圈更靠右',
    note: '星 · 土星环背面那颗小亮点，我跟了它三天。今天擦了窗，没了。',
  },
  {
    id: 'ch3',
    title: '第三章 星丝水母庭',
    startWave: 11,
    endWave: 15,
    bossKind: 2,
    blurb: '星丝缠着失踪的运输舱，斑鸠似乎一直在守着它们。',
    code: '陵鱼',
    course: [0, 6, 0, 22],
    courseHint: '抬起机头，顺着光圈爬升',
    note: '星语 · 运输舱里还有一盆薄荷。叶子全朝着水母发光的地方长。您下次绕远一点吧。',
  },
  {
    id: 'ch4',
    title: '第四章 银鳍流环',
    startWave: 16,
    endWave: 20,
    bossKind: 3,
    blurb: '母巢开始收拢星丝，最后一盏航标就在事件视界外侧。',
    code: '当康',
    course: [0, -6, 0, -22],
    courseHint: '向下俯冲，留意下方的第二圈',
    note: '星雨 · 捡到一枚纽扣。验过了。您上回掉的那颗。',
  },
  {
    id: 'ch5',
    title: '第五章 镜盾浮标场',
    startWave: 21,
    endWave: 25,
    bossKind: 4,
    blurb: '公共频道里有人复读导航口令，声音很好听，可惜是只鹦鹉。',
    code: '陆吾',
    course: [-12, 7, 16, -10],
    courseHint: '先往左上，过圈后转向右下',
    note: '星语 · 鹦鹉把您的降落口令学会了。今天机库门开了十七次。',
  },
  {
    id: 'ch6',
    title: '第六章 鲸骨熔炉带',
    startWave: 26,
    endWave: 30,
    bossKind: 5,
    isFinal: true,
    blurb: '还差最后一枚坐标。烈鬃战马守在事件视界前，母巢就在另一侧。',
    code: '帝江',
    course: [12, -7, -16, 10],
    courseHint: '先往右下，过圈后拉向左上',
    note: '星羽 · 舰长，把这张也贴在冰箱上吧。刚好六张，连起来能看见我们回家的路。',
  },
];

// 跳章前置摘要：玩家从后期章节开局时，开局飘出这段浓缩背景，
// 让前面跳过的剧情因果线补回来。每句独立飘字，不暂停战斗。
export const CHAPTER_INTRO_BRIEF: string[] = [
  '背景补完：土星环背面那次超光速试飞没算好余量，把那片空域折成了一个迷你黑洞。',
  '平行宇宙的访客顺着裂缝漂了过来，会说话的动物大多不是本宇宙的居民。',
  '母巢在黑洞另一侧，把漂来的访客和失联的航标收在了一起。你这次就是从这里接着查。',
];
