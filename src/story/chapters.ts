// 章节地图数据：把 30 波连打切成可跳转的若干章节，每章以一个 Boss 收尾。
// 每章起始波次对齐现有 Boss 波（5 的倍数），Boss 种类沿用 BOSS_KINDS 的 kind。
// 纯数据，UI 与开局逻辑都从这里读，新增或调整章节只改本文件。

import { lines, t } from '../i18n.js';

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
    title: t('story.chapter.ch1.title'),
    startWave: 1,
    endWave: 5,
    bossKind: 0,
    blurb: t('story.chapter.ch1.blurb'),
    code: t('story.chapter.ch1.code'),
    course: [-7, 0, -24, 0],
    courseHint: t('story.chapter.ch1.courseHint'),
    note: t('story.chapter.ch1.note'),
  },
  {
    id: 'ch2',
    title: t('story.chapter.ch2.title'),
    startWave: 6,
    endWave: 10,
    bossKind: 1,
    blurb: t('story.chapter.ch2.blurb'),
    code: t('story.chapter.ch2.code'),
    course: [7, 0, 24, 0],
    courseHint: t('story.chapter.ch2.courseHint'),
    note: t('story.chapter.ch2.note'),
  },
  {
    id: 'ch3',
    title: t('story.chapter.ch3.title'),
    startWave: 11,
    endWave: 15,
    bossKind: 2,
    blurb: t('story.chapter.ch3.blurb'),
    code: t('story.chapter.ch3.code'),
    course: [0, 6, 0, 22],
    courseHint: t('story.chapter.ch3.courseHint'),
    note: t('story.chapter.ch3.note'),
  },
  {
    id: 'ch4',
    title: t('story.chapter.ch4.title'),
    startWave: 16,
    endWave: 20,
    bossKind: 3,
    blurb: t('story.chapter.ch4.blurb'),
    code: t('story.chapter.ch4.code'),
    course: [0, -6, 0, -22],
    courseHint: t('story.chapter.ch4.courseHint'),
    note: t('story.chapter.ch4.note'),
  },
  {
    id: 'ch5',
    title: t('story.chapter.ch5.title'),
    startWave: 21,
    endWave: 25,
    bossKind: 4,
    blurb: t('story.chapter.ch5.blurb'),
    code: t('story.chapter.ch5.code'),
    course: [-12, 7, 16, -10],
    courseHint: t('story.chapter.ch5.courseHint'),
    note: t('story.chapter.ch5.note'),
  },
  {
    id: 'ch6',
    title: t('story.chapter.ch6.title'),
    startWave: 26,
    endWave: 30,
    bossKind: 5,
    isFinal: true,
    blurb: t('story.chapter.ch6.blurb'),
    code: t('story.chapter.ch6.code'),
    course: [12, -7, -16, 10],
    courseHint: t('story.chapter.ch6.courseHint'),
    note: t('story.chapter.ch6.note'),
  },
];

// 跳章前置摘要：玩家从后期章节开局时，开局飘出这段浓缩背景，
// 让前面跳过的剧情因果线补回来。每句独立飘字，不暂停战斗。
export const CHAPTER_INTRO_BRIEF: string[] = lines('story.chapter.recap');
