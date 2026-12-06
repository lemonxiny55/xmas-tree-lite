import * as THREE from 'three';

/**
 * 帧率无关的阻尼系数。
 * 用 1 - e^(-k·dt) 保证 60Hz 和 120/144Hz 下的动画手感一致。
 */
export function damp(k, dt) {
    return 1 - Math.exp(-k * dt);
}

/**
 * 分层松树外轮廓计算：模拟真实松树由下至上逐层收束、每层枝叶外展垂落的阶梯感。
 * @param {number} u 归一化高度 [0, 1]，0 为树底，1 为树顶
 * @param {number} angle 绕 Y 轴方位角（弧度）
 * @param {number} maxRadius 树底最大外半径
 */
export function getPineTierProfile(u, angle, maxRadius) {
    const tiers = 6.0;
    const tierPos = Math.pow(u, 0.92) * tiers;
    const tierIndex = Math.floor(tierPos);
    const local = tierPos - tierIndex; // 0 = 当前枝层最宽下缘，1 = 收束进上一层下方

    // 饱满的松树锥面主包络
    const coneEnvelope = maxRadius * Math.pow(Math.max(1.0 - u, 0), 0.90);

    // 鲜明的阶梯分层：每层底缘舒展外扩、上缘明显内收，突出真实松树层叠轮廓
    const tierStep = 0.46 + 0.54 * Math.pow(1.0 - local, 0.86);

    // 径向枝束分瓣，相邻层错开相位
    const lobes = Math.max(5, Math.round(9 - u * 4.0));
    const branchWave = 0.84 + 0.16 * Math.cos(angle * lobes + tierIndex * 2.25);

    const radius = Math.max(coneEnvelope * tierStep * branchWave, 0.22);
    return { radius, coneEnvelope, local, tierIndex };
}

/** 计算松枝末端随半径外伸的自然下垂量。 */
export function getBranchDroop(u, local, radialFrac) {
    return -1.45 * Math.pow(radialFrac, 1.8) * (1.0 - 0.50 * u) * (1.0 - local * 0.58);
}

/** 在球壳内随机采样一个星云散开坐标，写入目标 Vector3。 */
export function sampleScatterSphere(minR, spread, out = new THREE.Vector3()) {
    const r = minR + Math.random() * spread;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    return out.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi)
    );
}

/** 生成拐杖糖的红白斜条纹贴图。 */
export function createCaneTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#880000';
    ctx.beginPath();
    for (let i = -128; i < 256; i += 32) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 32, 128);
        ctx.lineTo(i + 16, 128);
        ctx.lineTo(i - 16, 0);
    }
    ctx.fill();

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    return texture;
}

/** 生成一个软边圆点，用作雪花贴图。 */
export function createSnowflakeTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');

    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);

    return new THREE.CanvasTexture(canvas);
}

/** 生成高顺滑度圆形发光粒子贴图，用于松针树体、树干底座与流光灯带。 */
export function createSoftGlowTexture() {
    const size = 64;
    const half = size / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    gradient.addColorStop(0.24, 'rgba(255, 255, 255, 0.88)');
    gradient.addColorStop(0.55, 'rgba(255, 255, 255, 0.32)');
    gradient.addColorStop(0.82, 'rgba(255, 255, 255, 0.08)');
    gradient.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
}
