/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、触屏/鼠标轨道控制。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
/** 整棵树（装饰物 + 金尘 + 树顶星）挂在这个 group 上，方便整体自转。 */
export let mainGroup;

export const clock = new THREE.Clock();

const _camDir = new THREE.Vector3();
let currentBaseDistance = CONFIG.camera.z;

export function initScene() {
    const container = document.getElementById('canvas-container');
    const { width, height } = getViewportSize();
    const aspect = width / height;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, CONFIG.camera.fogDensity);

    camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, aspect, 0.1, 1000);
    currentBaseDistance = getResponsiveCameraDistance(aspect);
    camera.position.set(0, CONFIG.camera.targetY, currentBaseDistance);
    updateFogForDistance(currentBaseDistance);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.toneMappingExposure = 2.2;
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing(width, height);
    setupTouchGuards(renderer.domElement);

    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
}

function getViewportSize() {
    return {
        width: Math.max(window.innerWidth, 1),
        height: Math.max(window.innerHeight, 1),
    };
}

/**
 * 竖屏时根据水平可视宽度自动拉远相机，保证半径约 10 的树身在手机竖屏里
 * 完整居中、左右留白且不被裁切；横屏/桌面端保持原始 z = 50。
 */
function getResponsiveCameraDistance(aspect) {
    const baseZ = CONFIG.camera.z;
    if (aspect >= 1) return baseZ;

    const halfFovRad = THREE.MathUtils.degToRad(CONFIG.camera.fov / 2);
    const portraitZ = CONFIG.camera.portraitHalfWidth / (Math.tan(halfFovRad) * Math.max(aspect, 0.35));
    return Math.min(Math.max(baseZ, portraitZ), CONFIG.camera.maxDistance * 0.85);
}

/** 竖屏拉远视距时按比例稀释雾效密度，保持与桌面端一致的通透度与金辉对比度。 */
function updateFogForDistance(baseDistance) {
    if (!scene?.fog) return;
    scene.fog.density = CONFIG.camera.fogDensity * (CONFIG.camera.z / baseDistance);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const innerLight = new THREE.PointLight(0xffaa00, 2, 20);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/** 鼠标与手机触屏控制：单指旋转，双指捏合缩放，禁止平移。 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableRotate = true;
    controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI - 0.2;
    controls.target.set(0, CONFIG.camera.targetY, 0);

    // 用户拖拽或缩放期间暂停树的自转，松手后恢复，避免两种旋转叠加。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

/** 防止微信内置浏览器和 iOS Safari 在滑动/双指缩放时触发页面整体下拉回弹或长按菜单。 */
function setupTouchGuards(canvasEl) {
    document.addEventListener(
        'touchmove',
        (e) => {
            if (e.cancelable) e.preventDefault();
        },
        { passive: false }
    );

    const prevent = (e) => e.preventDefault();
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    canvasEl.addEventListener('contextmenu', prevent);
}

function setupPostProcessing(width, height) {
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        1.5, 0.4, 0.85
    );
    bloomPass.threshold = 0.65;
    bloomPass.strength = 0.5;
    bloomPass.radius = 0.4;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

function onResize() {
    const { width, height } = getViewportSize();
    const aspect = width / height;
    const nextBaseDistance = getResponsiveCameraDistance(aspect);

    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    if (Math.abs(nextBaseDistance - currentBaseDistance) > 0.01) {
        _camDir.subVectors(camera.position, controls.target);
        const prevDist = _camDir.length() || currentBaseDistance;
        const zoomRatio = prevDist / currentBaseDistance;
        const targetDist = THREE.MathUtils.clamp(
            nextBaseDistance * zoomRatio,
            controls.minDistance,
            controls.maxDistance
        );
        if (_camDir.lengthSq() > 0) _camDir.normalize();
        else _camDir.set(0, 0, 1);

        camera.position.copy(controls.target).addScaledVector(_camDir, targetDist);
        currentBaseDistance = nextBaseDistance;
        updateFogForDistance(currentBaseDistance);
        controls.update();
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.render.pixelRatio));
    renderer.setSize(width, height);
    composer.setSize(width, height);
}
