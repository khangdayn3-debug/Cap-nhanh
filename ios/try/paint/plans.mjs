// The plans that main.swift paints: node plans.mjs > plans.json
import { gradePlan } from '../../../grade.js';
import { WINDOW } from '../../../color.js';
import { fresh, addLayer } from '../../../timeline.js';
import { shown } from '../../../engine.js';
import { wholeLook } from '../../../grade.js';

const suit = { rgb: [0.85, 0.36, 0.2] }, all = {
  goc: {}, glow: { glow: 60 }, 'glow xanh': { glow: 80, glowHue: 5 }, halation: { halation: 70 }, suong: { mist: 60 }, vien: { fringe: 100 }, da: { skin: 100 }, 'da vung': { skin: 100, part: 'person' },
  'xoa nen xanh': { ground: '#00b140' }, 'xoa nen trang': { ground: '#ffffff' }, 'di theo': { window: { ...WINDOW, w: 40, h: 25, path: { start: 0, step: 1, at: [0.5, 0.4], points: [[0.5, 0.4, 1], [0.3, 0.65, 0.6], [0.3, 0.65, 0.6]] } }, $show: true },
  'duong ve': { window: { ...WINDOW, shape: 'line', x: 0.5, y: 0.6, soft: 12, curve: true, points: [[-0.45, 0.05], [-0.15, -0.08], [0.1, 0.02], [0.45, -0.06]] }, $show: true },
  'khoanh vung': { window: { ...WINDOW, shape: 'line', x: 0.5, y: 0.45, soft: 4, closed: true, out: true, points: [[-0.25, -0.15], [0.25, -0.1], [0.15, 0.2], [-0.2, 0.15]] }, bright: -100 },
  nguoi: { part: 'person', $show: true }, nen: { part: 'back', $show: true }, 'nen den trang': { part: 'back', satur: -100, bright: -50 }, 'nen nhoe': { part: 'back', blur: 60 },
  tron: { window: { ...WINDOW, out: true }, bright: -100 }, dai: { window: { ...WINDOW, shape: 'band', turn: 30 }, $show: true }, hut: { key: suit, hsl: [[100, 0, 0], [100, 0, 0]] }, 'hut vung': { key: suit, $show: true },
  'pro ev +1': { pro: { ev: 1 } }, 'pro sang toi': { pro: { hi: -80, lo: 80 } }, 'pro sang toi vung': { pro: { hi: -80, lo: 80, near: 100 } }, 'khu nhieu': { pro: { nl: 80, nc: 80 } }, aces: { space: { in: 'srgb', tone: 'aces' } }, agx: { space: { in: 'srgb', tone: 'agx' } },
  'hop tru tron': { window: { ...WINDOW, shape: 'box', w: 40, h: 20, soft: 5, op: 'sub', also: [{ ...WINDOW, w: 80, h: 50 }] }, $show: true }, 'pro trong mask': { window: { ...WINDOW }, pro: { ev: 2, sat: 50 }, cover: 80 }, 'theo do sang': { key: { rgb: [0.5, 0.5, 0.5], light: [0, 30] }, $show: true }, 'hat to': { grain: 80, grainSize: 60 }
};
/* Known colours through whole plans: what the phone paints must be what the page works out. `dots`: [in, out]. */
const DOTS = [[0.1, 0.1, 0.1], [0.3, 0.3, 0.3], [0.45, 0.45, 0.45], [0.5, 0.4, 0.35], [0.35, 0.5, 0.6], [0.7, 0.7, 0.68], [0.9, 0.85, 0.8]];
const known = [['plain', { pro: { ev: 0.5, con: 20, sat: 20, kel: 20 } }], ['plain', { pro: { wheels: { dark: [0.3, -0.2, 0.1, 0], gain: [0, 0.2, 0.1, 0] }, curves: { all: [[0, 0], [0.4, 0.45], [1, 1]] } }, contrast: 20 }], ['log', { pro: { ev: 1, hi: -40, lo: 30, vib: 40 } }], ['log', { pro: { ev: -1 }, log: { mode: 'on', ev: 20 } }], ['log', { space: { tone: 'aces' }, pro: { sat: 30 } }], ['log', { space: { tone: 'agx' } }], ['hlg', { space: { tone: 'film' } }], ['plain', { pro: { hi: -80, lo: 80, near: 100 } }], ['log', { pro: { ev: 0.5, hi: -60, lo: 60, near: 100, sat: 20 } }]];
const planOf = (edit, show, kinds) => ({ length: 10, main: '', width: 1080, height: 1920, shots: [{ start: 0, end: 10, from: 0, ...(kinds ? { path: '' } : { still: true }) }], sounds: [], moves: [], grade: gradePlan(edit, show, false, kinds) });
process.stdout.write(JSON.stringify([...Object.entries(all).map(([name, { $show, ...color }]) => {
  const edit = fresh(10);
  addLayer(edit, 0, 10, color);
  return { name, plan: planOf(edit, $show ? edit.adjust[0].color : null) };
}), ...known.map(([kind, color]) => {
  const edit = fresh(10);
  addLayer(edit, 0, 10, color);
  const { rule } = kind === 'hlg' ? { rule: shown(color.space, 'hlg') } : wholeLook(edit, 1, kind === 'log');
  return { name: kind + ' ' + JSON.stringify(color), kind, plan: planOf(edit, null, [kind]), dots: DOTS.slice(color.pro?.near && kind === 'log' ? 1 : 0).map(c => [c, rule(c)]) };
})]));
