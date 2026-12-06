/**
 * 界面：加载遮罩、底部聚散切换按钮与桌面端快捷键。
 */
import { STATE } from './config.js';
import { isDemoMode } from './demo.js';

let toggleBtn = null;
let toggleLabel = null;

export function initUI() {
    toggleBtn = document.getElementById('mode-toggle-btn');
    toggleLabel = toggleBtn?.querySelector('.mode-toggle-label') ?? null;

    if (toggleBtn) {
        toggleBtn.addEventListener('click', toggleMode);
        syncToggleButton();
    }

    window.addEventListener('keydown', onKeyDown);
}

export function setMode(mode) {
    if (mode !== 'TREE' && mode !== 'SCATTER') return;
    STATE.mode = mode;
    syncToggleButton();
}

export function toggleMode() {
    if (isDemoMode()) return;
    setMode(STATE.mode === 'TREE' ? 'SCATTER' : 'TREE');
}

function syncToggleButton() {
    if (!toggleBtn) return;

    const isScatter = STATE.mode === 'SCATTER';
    toggleBtn.dataset.mode = STATE.mode;
    toggleBtn.setAttribute('aria-pressed', String(isScatter));
    toggleBtn.setAttribute('aria-label', isScatter ? '切换为树形聚拢' : '切换为星云散开');

    if (toggleLabel) {
        toggleLabel.textContent = isScatter ? '树形聚拢' : '星云散开';
    }
}

function onKeyDown(e) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isDemoMode()) return;

    switch (e.key.toLowerCase()) {
        case 'h':
            document.body.classList.toggle('ui-hidden-all');
            break;
        case 't':
            setMode('TREE');
            break;
        case 's':
            setMode('SCATTER');
            break;
        case ' ':
            if (e.target === toggleBtn) return;
            e.preventDefault();
            toggleMode();
            break;
    }
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}
