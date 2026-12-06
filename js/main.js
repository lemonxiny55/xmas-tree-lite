/**
 * 入口：搭好纯 3D 圣诞树场景并直接启动渲染循环。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import { initScene, composer, controls, mainGroup, clock } from './scene.js';
import { createTree, createDust, updateTree } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { updateParticles } from './particle.js';
import { initUI, hideLoader } from './ui.js';
import { initDemo, updateDemo } from './demo.js';
import { damp } from './utils.js';

function boot() {
    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}` +
        `（松针 ${CONFIG.particles.foliageCount} / 树干 ${CONFIG.particles.trunkCount} / 灯带 ${CONFIG.particles.ribbonCount}` +
        ` / 装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    initDemo();
    initScene();
    createTree();
    createDust();
    createSnow();
    initUI();

    animate();
    hideLoader();
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1); // 切回标签页时钳制 dt，防止粒子瞬移

    updateDemo(dt);
    updateRotation(dt);
    updateParticles(dt, STATE.mode);
    updateTree(dt, STATE.mode);
    updateSnow(dt);

    controls.update();
    composer.render();
}

/** 未拖拽时缓慢自转，回到树形时自动扶正俯仰角。 */
function updateRotation(dt) {
    if (!STATE.userControllingCamera) {
        const spin = STATE.mode === 'TREE' ? 0.3 : 0.1;
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * damp(2.0, dt);
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
