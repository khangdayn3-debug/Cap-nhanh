// The plans that main.swift paints: node plans.mjs > plans.json
import { gradePlan } from '../../../grade.js';
import { WINDOW } from '../../../color.js';
import { fresh, addLayer } from '../../../timeline.js';

const suit = { rgb: [0.85, 0.36, 0.2] }, all = {
  goc: {}, glow: { glow: 60 }, 'glow xanh': { glow: 80, glowHue: 5 }, halation: { halation: 70 }, suong: { mist: 60 }, vien: { fringe: 100 }, da: { skin: 100 }, 'da vung': { skin: 100, part: 'person' },
  'xoa nen xanh': { ground: '#00b140' }, 'xoa nen trang': { ground: '#ffffff' }, 'di theo': { window: { ...WINDOW, w: 40, h: 25, path: { start: 0, step: 1, at: [0.5, 0.4], points: [[0.5, 0.4, 1], [0.3, 0.65, 0.6], [0.3, 0.65, 0.6]] } }, $show: true },
  nguoi: { part: 'person', $show: true }, nen: { part: 'back', $show: true }, 'nen den trang': { part: 'back', satur: -100, bright: -50 }, 'nen nhoe': { part: 'back', blur: 60 },
  tron: { window: { ...WINDOW, out: true }, bright: -100 }, dai: { window: { ...WINDOW, shape: 'band', turn: 30 }, $show: true }, hut: { key: suit, hsl: [[100, 0, 0], [100, 0, 0]] }, 'hut vung': { key: suit, $show: true }
};
process.stdout.write(JSON.stringify(Object.entries(all).map(([name, { $show, ...color }]) => {
  const edit = fresh(10);
  addLayer(edit, 0, 10, color);
  return { name, plan: { length: 10, main: '', width: 1080, height: 1920, shots: [{ start: 0, end: 10, from: 0, still: true }], sounds: [], moves: [], grade: gradePlan(edit, $show ? edit.adjust[0].color : null) } };
})));
