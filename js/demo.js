/**
 * 演示模式（?demo=1）：自动隐藏 UI 并在树形与星云之间循环切换。
 */
import { STATE } from './config.js';

const SEQUENCE = [
    { mode: 'TREE', hold: 6 },
    { mode: 'SCATTER', hold: 5 },
];

let active = false;
let step = 0;
let elapsed = 0;

export function isDemoMode() {
    return active;
}

export function initDemo() {
    active = new URLSearchParams(location.search).get('demo') === '1';
    if (!active) return false;

    document.body.classList.add('ui-hidden-all');
    STATE.mode = SEQUENCE[0].mode;

    console.info('[tree] 演示模式：自动循环聚散形态，UI 已隐藏。去掉 ?demo=1 即可恢复正常。');
    return true;
}

export function updateDemo(dt) {
    if (!active) return;

    elapsed += dt;
    if (elapsed < SEQUENCE[step].hold) return;

    elapsed = 0;
    step = (step + 1) % SEQUENCE.length;
    STATE.mode = SEQUENCE[step].mode;
}
