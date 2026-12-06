/**
 * 全局配置与运行时状态。
 */

export const CONFIG = {
    colors: {
        bg: 0x050d1a,            // 深邃午夜蓝
        fog: 0x050d1a,
        champagneGold: 0xffd966,
        deepGreen: 0x0b3a20,
        accentRed: 0xb00c1e,
    },

    /**
     * 粒子数量按设备能力分档：
     * - 松针树体、树干底座与螺旋流光灯带走 GPU ShaderMaterial（仅 2 次 draw call，每帧 CPU O(1)）
     * - 装饰物与星云金尘走 InstancedMesh，缩减笨重装饰物数量使手机竖屏更顺滑
     */
    quality: {
        high: {
            count: 420,
            foliageCount: 7500,
            trunkCount: 460,
            ribbonCount: 1100,
            dustCount: 1600,
            snowCount: 900,
            pixelRatio: 2,
        },
        medium: {
            count: 320,
            foliageCount: 5200,
            trunkCount: 340,
            ribbonCount: 850,
            dustCount: 1000,
            snowCount: 550,
            pixelRatio: 1.5,
        },
        low: {
            count: 220,
            foliageCount: 3400,
            trunkCount: 240,
            ribbonCount: 600,
            dustCount: 600,
            snowCount: 350,
            pixelRatio: 1,
        },
    },

    particles: {
        // count / foliageCount / trunkCount / ribbonCount / dustCount / snowCount 由 applyQuality() 填入
        treeHeight: 24,
        treeRadius: 8.4,
        treeBaseY: -11.4,
    },

    render: {
        // pixelRatio 同样由 applyQuality() 填入
    },

    camera: {
        fov: 42,
        z: 57,
        targetY: 0.2,
        portraitHalfWidth: 12.5, // 竖屏下确保含灯带与松针枝叶的树体左右留白完整居中
        fogDensity: 0.0145,
        minDistance: 15,
        maxDistance: 120,
    },
};

/** 运行时状态，模块之间共享读写。 */
export const STATE = {
    mode: 'TREE',                  // TREE | SCATTER
    rotation: { x: 0, y: 0 },
    userControllingCamera: false,  // 触摸/鼠标拖拽期间暂停自转
};

/**
 * 按设备能力挑一档画质，并把结果写回 CONFIG.particles。
 * 想强制某一档可以加 URL 参数：?quality=high|medium|low
 */
export function applyQuality() {
    const forced = new URLSearchParams(location.search).get('quality');
    const valid = forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const {
        count,
        foliageCount,
        trunkCount,
        ribbonCount,
        dustCount,
        snowCount,
        pixelRatio,
    } = CONFIG.quality[tier];

    Object.assign(CONFIG.particles, {
        count,
        foliageCount,
        trunkCount,
        ribbonCount,
        dustCount,
        snowCount,
    });
    Object.assign(CONFIG.render, { pixelRatio });
    CONFIG.activeQuality = tier;

    return tier;
}

function detectTier() {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;

    if (isTouch && cores <= 4) return 'low';
    if (isTouch || cores <= 4) return 'medium';
    return 'high';
}
