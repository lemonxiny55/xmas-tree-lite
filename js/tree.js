/**
 * 树身构建与每帧更新：
 * 1. 分层松针粒子树体 + 暖棕色发光粒子树干底座（1 次 Points GPU Shader draw call）
 * 2. 暖金色螺旋流光灯带（1 次 Additive Points GPU Shader draw call）
 * 3. 外层点缀装饰物（金球 / 红球 / 小金块 / 拐杖糖 / 微量暗绿小块，InstancedMesh）
 * 4. 树顶发光五角星与星云金尘
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, scene, camera, renderer, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import {
    damp,
    getPineTierProfile,
    getBranchDroop,
    sampleScatterSphere,
    createCaneTexture,
    createSoftGlowTexture,
} from './utils.js';

let star = null;
let softGlowTexture = null;
let foliageMaterial = null;
let ribbonMaterial = null;

let scatterProgress = 0;
let introProgress = 0.15;

export function createTree() {
    softGlowTexture = createSoftGlowTexture();

    createPineFoliageAndTrunk();
    createSpiralRibbon();
    createOrnaments();

    star = createStar();
    mainGroup.add(star);
}

/**
 * 分层垂落松针粒子树体 + 底部暖棕色发光粒子树干。
 * 位置插值、旋流散开与呼吸微闪全在顶点着色器完成，手机端保持 O(1) CPU 开销。
 */
function createPineFoliageAndTrunk() {
    const foliageCount = CONFIG.particles.foliageCount;
    const trunkCount = CONFIG.particles.trunkCount;
    const total = foliageCount + trunkCount;

    const positions = new Float32Array(total * 3);
    const scatters = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const glows = new Float32Array(total);

    const h = CONFIG.particles.treeHeight;
    const baseY = CONFIG.particles.treeBaseY;
    const maxR = CONFIG.particles.treeRadius;

    // 配色：深松绿 -> 浓郁松针绿 -> 祖母绿 -> 枝梢浅暖金
    const cDeepPine = new THREE.Color(0x062514);
    const cPine = new THREE.Color(0x0f4d2a);
    const cEmerald = new THREE.Color(0x229154);
    const cWarmGold = new THREE.Color(0xffe188);

    // 树干配色：深胡桃棕 -> 暖雪松棕 -> 暖琥珀微光
    const cTrunkDark = new THREE.Color(0x4b2612);
    const cTrunkMid = new THREE.Color(0x945224);
    const cTrunkGlow = new THREE.Color(0xe69f4c);

    const tmpColor = new THREE.Color();
    const tmpScatter = new THREE.Vector3();

    // 1) 松针树体粒子
    for (let i = 0; i < foliageCount; i++) {
        const i3 = i * 3;
        const isCrown = i >= foliageCount * 0.94;
        // 表面积比例采样，确保中下半部分枝叶厚实饱满
        const u = isCrown
            ? 0.85 + Math.random() * 0.15
            : 1.0 - Math.pow(Math.random(), 0.56);

        const angle = Math.random() * Math.PI * 2;
        const { radius, local } = getPineTierProfile(u, angle, maxR);

        // 径向三层体积：中心深色填充 + 中层枝干 + 外缘亮色松枝
        const zone = Math.random();
        let radialFrac;
        if (zone < 0.30) {
            radialFrac = 0.16 + Math.random() * 0.52;
        } else if (zone < 0.72) {
            radialFrac = 0.66 + Math.random() * 0.27;
        } else {
            radialFrac = 0.90 + Math.random() * 0.13;
        }

        const r = radius * radialFrac;
        const droop = getBranchDroop(u, local, radialFrac);
        const y = baseY + u * h + droop + (Math.random() - 0.5) * 0.32;

        positions[i3] = Math.cos(angle) * r;
        positions[i3 + 1] = y;
        positions[i3 + 2] = Math.sin(angle) * r;

        sampleScatterSphere(9, 20, tmpScatter);
        scatters[i3] = tmpScatter.x;
        scatters[i3 + 1] = tmpScatter.y;
        scatters[i3 + 2] = tmpScatter.z;

        // 中心偏深、外缘和枝层下垂底缘更亮，每层底部外缘微带浅暖金勾边
        const rim = THREE.MathUtils.clamp((radialFrac - 0.20) / 0.82, 0, 1);
        const lipBoost = Math.pow(1.0 - local, 1.4) * 0.26 * rim;
        const grad = THREE.MathUtils.clamp(rim * 0.88 + lipBoost + (Math.random() - 0.5) * 0.10, 0, 1);

        if (grad < 0.38) {
            tmpColor.copy(cDeepPine).lerp(cPine, grad / 0.38);
        } else if (grad < 0.78) {
            tmpColor.copy(cPine).lerp(cEmerald, (grad - 0.38) / 0.40);
        } else {
            tmpColor.copy(cEmerald).lerp(cWarmGold, (grad - 0.78) / 0.22);
        }

        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        // 内部颗粒略柔大增强树冠厚度，外缘松针更细腻精致
        sizes[i] = radialFrac < 0.68
            ? 0.52 + Math.random() * 0.34
            : 0.30 + Math.random() * 0.30;
        phases[i] = Math.random() * Math.PI * 2;
        glows[i] = grad > 0.82 ? 1.15 + (grad - 0.82) * 1.4 : 0.88 + rim * 0.22;
    }

    // 2) 暖棕色发光粒子树干底座（小巧紧致，略微插入底层松枝内侧）
    const trunkBottomY = baseY - 2.6;
    const trunkTopY = baseY + 0.5;
    for (let j = 0; j < trunkCount; j++) {
        const idx = foliageCount + j;
        const i3 = idx * 3;
        const isPedestalRing = j >= trunkCount * 0.88;

        let x;
        let y;
        let z;
        let rimFactor;

        if (isPedestalRing) {
            // 树底小巧的暖棕金色星尘微光底座
            const angle = Math.random() * Math.PI * 2;
            const ringR = 1.25 + Math.random() * 0.65;
            x = Math.cos(angle) * ringR;
            y = trunkBottomY + (Math.random() - 0.5) * 0.18;
            z = Math.sin(angle) * ringR;
            rimFactor = 0.78 + Math.random() * 0.22;
        } else {
            const s = Math.random(); // 0 = 底部，1 = 顶部
            const angle = Math.random() * Math.PI * 2;
            const maxTrunkR = THREE.MathUtils.lerp(1.42, 0.96, s);
            const radial = 0.28 + 0.72 * Math.sqrt(Math.random());
            const barkRidge = 0.94 + 0.06 * Math.cos(angle * 7.0);
            const r = maxTrunkR * radial * barkRidge;

            x = Math.cos(angle) * r;
            y = THREE.MathUtils.lerp(trunkBottomY, trunkTopY, s);
            z = Math.sin(angle) * r;
            rimFactor = radial * (1.0 - s * 0.25);
        }

        positions[i3] = x;
        positions[i3 + 1] = y;
        positions[i3 + 2] = z;

        sampleScatterSphere(8, 16, tmpScatter);
        scatters[i3] = tmpScatter.x;
        scatters[i3 + 1] = tmpScatter.y;
        scatters[i3 + 2] = tmpScatter.z;

        if (rimFactor < 0.65) {
            tmpColor.copy(cTrunkDark).lerp(cTrunkMid, rimFactor / 0.65);
        } else {
            tmpColor.copy(cTrunkMid).lerp(cTrunkGlow, (rimFactor - 0.65) / 0.35);
        }

        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        sizes[idx] = isPedestalRing ? 0.34 + Math.random() * 0.24 : 0.42 + Math.random() * 0.28;
        phases[idx] = Math.random() * Math.PI * 2;
        glows[idx] = isPedestalRing ? 1.25 : 0.92 + rimFactor * 0.32;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatters, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));

    foliageMaterial = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([
            THREE.UniformsLib.fog,
            {
                uMap: { value: softGlowTexture },
                uTime: { value: 0 },
                uScatter: { value: 0 },
                uIntro: { value: introProgress },
                uScale: { value: getPointScale() },
                uPixelRatio: { value: renderer.getPixelRatio() },
            },
        ]),
        vertexShader: /* glsl */ `
            attribute vec3 aScatter;
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;
            attribute float aGlow;

            uniform float uTime;
            uniform float uScatter;
            uniform float uIntro;
            uniform float uScale;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;

            #include <fog_pars_vertex>

            void main() {
                float stagger = (aPhase / 6.2831853) * 0.22;
                float p = clamp(uScatter * 1.22 - stagger, 0.0, 1.0);
                float ease = p * p * (3.0 - 2.0 * p);

                vec3 formed = position * mix(0.22, 1.0, uIntro);
                vec3 pos = mix(formed, aScatter, ease);

                // 聚散过渡时的轻柔旋流
                float swirl = sin(ease * 3.14159265) * 0.65;
                float cs = cos(swirl);
                float sn = sin(swirl);
                pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;

                // 散开星云态下的轻柔漂浮
                float drift = ease * 0.36;
                pos.x += sin(uTime * 0.65 + aPhase) * drift;
                pos.y += cos(uTime * 0.55 + aPhase * 1.3) * drift;
                pos.z += sin(uTime * 0.60 + aPhase * 0.7) * drift;

                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                float twinkle = 0.88 + 0.18 * sin(uTime * 2.2 + aPhase);
                float scatterBoost = mix(1.0, 1.22, ease);
                vColor = aColor * aGlow * twinkle * scatterBoost;
                vAlpha = mix(0.84, 0.92, ease);

                float pointSize = aSize * scatterBoost * (uScale / max(-mvPosition.z, 1.0));
                gl_PointSize = clamp(pointSize, 1.8 * uPixelRatio, 44.0 * uPixelRatio);

                #include <fog_vertex>
            }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D uMap;

            varying vec3 vColor;
            varying float vAlpha;

            #include <fog_pars_fragment>

            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                float alpha = tex.a * vAlpha;
                if (alpha < 0.02) discard;

                gl_FragColor = vec4(vColor, alpha);

                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        fog: true,
    });

    const points = new THREE.Points(geometry, foliageMaterial);
    points.frustumCulled = false;
    mainGroup.add(points);
}

/**
 * 围绕树身从底到顶盘旋而上的暖金色流光光点丝带。
 * 叠加混合配合 UnrealBloomPass 勾勒立体轮廓，星云态自动舒展为金色星环。
 */
function createSpiralRibbon() {
    const count = CONFIG.particles.ribbonCount;

    const positions = new Float32Array(count * 3);
    const scatters = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const progresses = new Float32Array(count);

    const h = CONFIG.particles.treeHeight;
    const baseY = CONFIG.particles.treeBaseY;
    const maxR = CONFIG.particles.treeRadius;
    const turns = 5.5;

    const cGoldDeep = new THREE.Color(0xffc94d);
    const cGoldBright = new THREE.Color(0xfff2c2);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const p = i / Math.max(count - 1, 1);
        const u = 0.015 + p * 0.955;
        const isSparkHalo = i % 5 === 0;

        const angle = p * Math.PI * 2 * turns + (isSparkHalo ? (Math.random() - 0.5) * 0.09 : 0);
        const { radius: tierR, coneEnvelope } = getPineTierProfile(u, angle, maxR);
        const hugR = coneEnvelope * 0.65 + tierR * 0.35;
        const radialSpread = isSparkHalo ? (Math.random() - 0.5) * 0.30 : (Math.random() - 0.5) * 0.11;
        const r = hugR * 0.98 + 0.32 + radialSpread;

        const verticalSpread = isSparkHalo ? (Math.random() - 0.5) * 0.26 : (Math.random() - 0.5) * 0.09;
        const y = baseY + u * h + verticalSpread;

        positions[i3] = Math.cos(angle) * r;
        positions[i3 + 1] = y;
        positions[i3 + 2] = Math.sin(angle) * r;

        // 星云散开时舒展成一条倾斜环绕星云的金色光带
        const galaxyAngle = p * Math.PI * 6.0 + (Math.random() - 0.5) * 0.4;
        const galaxyR = 11.0 + p * 13.0 + (Math.random() - 0.5) * 2.5;
        const gx = Math.cos(galaxyAngle) * galaxyR;
        const gy = (p - 0.5) * 14.0 + Math.sin(galaxyAngle * 2.0) * 3.0;
        const gz = Math.sin(galaxyAngle) * galaxyR;
        scatters[i3] = gx;
        scatters[i3 + 1] = gy;
        scatters[i3 + 2] = gz;

        tmpColor.copy(cGoldDeep).lerp(cGoldBright, isSparkHalo ? 0.8 : 0.4 + Math.random() * 0.5);
        colors[i3] = tmpColor.r;
        colors[i3 + 1] = tmpColor.g;
        colors[i3 + 2] = tmpColor.b;

        sizes[i] = isSparkHalo ? 0.24 + Math.random() * 0.22 : 0.34 + Math.random() * 0.20;
        phases[i] = Math.random() * Math.PI * 2;
        progresses[i] = p;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatters, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1));

    ribbonMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uMap: { value: softGlowTexture },
            uTime: { value: 0 },
            uScatter: { value: 0 },
            uIntro: { value: introProgress },
            uScale: { value: getPointScale() },
            uPixelRatio: { value: renderer.getPixelRatio() },
            uFogDensity: { value: CONFIG.camera.fogDensity },
        },
        vertexShader: /* glsl */ `
            attribute vec3 aScatter;
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;
            attribute float aProgress;

            uniform float uTime;
            uniform float uScatter;
            uniform float uIntro;
            uniform float uScale;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vFogDepth;

            void main() {
                float stagger = aProgress * 0.22;
                float p = clamp(uScatter * 1.22 - stagger, 0.0, 1.0);
                float ease = p * p * (3.0 - 2.0 * p);

                vec3 formed = position * mix(0.22, 1.0, uIntro);
                vec3 pos = mix(formed, aScatter, ease);

                float swirl = sin(ease * 3.14159265) * 0.85;
                float cs = cos(swirl);
                float sn = sin(swirl);
                pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;

                float drift = ease * 0.45;
                pos.y += sin(uTime * 0.8 + aPhase) * drift;

                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                vFogDepth = -mvPosition.z;

                // 沿螺旋线自下而上流动的暖金流光波纹
                float wave = 0.72 + 0.78 * pow(0.5 + 0.5 * sin(aProgress * 26.0 - uTime * 3.2), 2.2);
                float sparkle = 0.88 + 0.26 * sin(uTime * 5.2 + aPhase);
                vColor = aColor * wave * sparkle;

                float sizeWave = 0.90 + 0.32 * wave;
                float pointSize = aSize * sizeWave * (uScale / max(-mvPosition.z, 1.0));
                gl_PointSize = clamp(pointSize, 2.2 * uPixelRatio, 46.0 * uPixelRatio);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D uMap;
            uniform float uFogDensity;

            varying vec3 vColor;
            varying float vFogDepth;

            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                if (tex.a < 0.02) discard;

                float fogAtten = exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
                gl_FragColor = vec4(vColor * tex.a * fogAtten, tex.a);

                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    const ribbon = new THREE.Points(geometry, ribbonMaterial);
    ribbon.frustumCulled = false;
    mainGroup.add(ribbon);
}

/** 精致点缀装饰物：缩减暗绿方块占比与尺寸，以金球、红球、拐杖糖挂于松针外层。 */
function createOrnaments() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.38, 0),
        new THREE.Vector3(0, 0.24, 0),
        new THREE.Vector3(0.08, 0.38, 0),
        new THREE.Vector3(0.24, 0.30, 0),
    ]);

    const geo = {
        goldSphere: new THREE.SphereGeometry(0.32, 24, 24),
        redSphere: new THREE.SphereGeometry(0.30, 24, 24),
        goldBox: new THREE.BoxGeometry(0.34, 0.34, 0.34),
        greenBox: new THREE.BoxGeometry(0.26, 0.26, 0.26),
        cane: new THREE.TubeGeometry(caneCurve, 14, 0.055, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0,
            roughness: 0.12,
            envMapIntensity: 2.0,
            emissive: 0x443300,
            emissiveIntensity: 0.32,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.25,
            roughness: 0.72,
            emissive: 0x052412,
            emissiveIntensity: 0.22,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.28,
            roughness: 0.18,
            clearcoat: 1.0,
            emissive: 0x3b0008,
            emissiveIntensity: 0.35,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.38 }),
    };

    // 金球、红球、拐杖糖为主，暗绿方块大幅缩小并压低至 8% 仅作层次点缀
    const kinds = [
        { type: 'GOLD_SPHERE', geo: geo.goldSphere, mat: mat.gold,  weight: 0.42, scaleMin: 0.55, scaleSpan: 0.50 },
        { type: 'RED',         geo: geo.redSphere,  mat: mat.red,   weight: 0.24, scaleMin: 0.55, scaleSpan: 0.45 },
        { type: 'GOLD_BOX',    geo: geo.goldBox,    mat: mat.gold,  weight: 0.14, scaleMin: 0.50, scaleSpan: 0.35 },
        { type: 'CANE',        geo: geo.cane,       mat: mat.cane,  weight: 0.12, scaleMin: 0.65, scaleSpan: 0.35 },
        { type: 'BOX',         geo: geo.greenBox,   mat: mat.green, weight: 0.08, scaleMin: 0.45, scaleSpan: 0.30 },
    ];

    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(kind.scaleMin + Math.random() * kind.scaleSpan);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });
}

function getPointScale() {
    return (renderer?.domElement?.height || window.innerHeight) * 0.5;
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/** 每帧同步松针树体、流光灯带的 GPU uniform 与树顶五角星朝向。 */
export function updateTree(dt, mode) {
    const targetScatter = mode === 'SCATTER' ? 1 : 0;
    scatterProgress += (targetScatter - scatterProgress) * damp(2.1, dt);
    if (introProgress < 0.999) {
        introProgress += (1 - introProgress) * damp(2.8, dt);
    } else {
        introProgress = 1;
    }

    const elapsed = clock.elapsedTime;
    const pointScale = getPointScale();
    const dpr = renderer.getPixelRatio();

    if (foliageMaterial) {
        const u = foliageMaterial.uniforms;
        u.uTime.value = elapsed;
        u.uScatter.value = scatterProgress;
        u.uIntro.value = introProgress;
        u.uScale.value = pointScale;
        u.uPixelRatio.value = dpr;
    }

    if (ribbonMaterial) {
        const u = ribbonMaterial.uniforms;
        u.uTime.value = elapsed;
        u.uScatter.value = scatterProgress;
        u.uIntro.value = introProgress;
        u.uScale.value = pointScale;
        u.uPixelRatio.value = dpr;
        if (scene?.fog) u.uFogDensity.value = scene.fog.density;
    }

    updateStar();
}

/** 让树顶五角星始终正对镜头，并保持温和呼吸感。 */
export function updateStar() {
    if (!star) return;

    star.lookAt(camera.position);
    star.material.emissiveIntensity = 1.0 + 0.35 * Math.sin(clock.elapsedTime * 1.6);
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.7;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00,
        emissiveIntensity: 1.0,
        metalness: 1.0,
        roughness: 0,
    });

    const starMesh = new THREE.Mesh(geometry, material);
    starMesh.position.set(0, CONFIG.particles.treeBaseY + CONFIG.particles.treeHeight + 1.0, 0);
    return starMesh;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
