/**
 * 装饰物与星云金尘粒子：在「树形聚拢」与「星云散开」之间平滑插值。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clock } from './scene.js';
import { damp, getPineTierProfile, getBranchDroop, sampleScatterSphere } from './utils.js';

/** 复用的临时缩放向量，避免每帧产生大量 GC 垃圾。 */
const _tmpScale = new THREE.Vector3();

export const particleSystem = [];

/** 所有 InstancedMesh，每帧统一置一次 needsUpdate。 */
export const instancedMeshes = [];

export function registerInstancedMesh(mesh) {
    instancedMeshes.push(mesh);
    return mesh;
}

export class Particle {
    /**
     * @param {THREE.Object3D} mesh
     *   游离的 Object3D，仅作为持久变换容器，每帧把合成矩阵写进对应 InstancedMesh。
     * @param {string} type
     * @param {boolean} isDust
     * @param {{mesh: THREE.InstancedMesh, index: number} | null} instanced
     */
    constructor(mesh, type, isDust = false, instanced = null) {
        this.mesh = mesh;
        this.type = type;
        this.isDust = isDust;
        this.instanced = instanced;

        this.posTree = new THREE.Vector3();
        this.posScatter = new THREE.Vector3();
        this.baseScale = mesh.scale.x;

        const speedMult = 2.0;
        this.spinSpeed = new THREE.Vector3(
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult
        );

        this.calculatePositions();
    }

    calculatePositions() {
        sampleScatterSphere(this.isDust ? 12 : 9, this.isDust ? 20 : 14, this.posScatter);

        const h = CONFIG.particles.treeHeight;
        const baseY = CONFIG.particles.treeBaseY;
        const maxR = CONFIG.particles.treeRadius;

        if (this.isDust) {
            const u = 1.0 - Math.pow(Math.random(), 0.65);
            const angle = Math.random() * Math.PI * 2;
            const { radius } = getPineTierProfile(u, angle, maxR);
            const r = radius * (0.4 + Math.random() * 0.7);
            this.posTree.set(Math.cos(angle) * r, baseY + u * h, Math.sin(angle) * r);
            return;
        }

        // 装饰物按表面积比例自然挂在分层松针树体的外层枝叶表面，下半部分饱满且不挤在树尖
        const u = 0.03 + (1.0 - Math.pow(Math.random(), 0.58)) * 0.90;
        const angle = Math.random() * Math.PI * 2;
        const { radius, local } = getPineTierProfile(u, angle, maxR);

        const radialFrac = 0.93 + Math.random() * 0.11;
        const r = radius * radialFrac;
        const y = baseY + u * h + getBranchDroop(u, local, radialFrac);

        this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    }

    update(dt, mode) {
        const target = mode === 'SCATTER' ? this.posScatter : this.posTree;
        this.mesh.position.lerp(target, damp(2.0, dt));

        if (mode === 'SCATTER') {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else {
            const k = damp(1.0, dt);
            this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, 0, k);
            this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, k);
            this.mesh.rotation.y += 0.5 * dt;
        }

        this.mesh.scale.lerp(_tmpScale.setScalar(this.targetScale(mode)), damp(4, dt));

        if (this.instanced) {
            this.mesh.updateMatrix();
            this.instanced.mesh.setMatrixAt(this.instanced.index, this.mesh.matrix);
        }
    }

    targetScale(mode) {
        if (this.isDust) {
            // 金尘只在散开时出现，聚成树时缩到 0 藏起来
            if (mode === 'TREE') return 0;
            return this.baseScale * (0.8 + 0.4 * Math.sin(clock.elapsedTime * 4 + this.mesh.id));
        }
        return this.baseScale;
    }
}

/** 每帧更新全部粒子，最后统一提交实例矩阵。 */
export function updateParticles(dt, mode) {
    for (const p of particleSystem) p.update(dt, mode);
    for (const m of instancedMeshes) m.instanceMatrix.needsUpdate = true;
}
