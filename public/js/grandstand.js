import * as THREE from 'three';
import { FIELD } from './config.js';

const TIER_COUNT = 10;
const TIER_DEPTH = 1.15;
const TIER_RISE = 1.0;
const FIRST_TREAD_HEIGHT = 2.4;
const GAP_BEHIND_FENCE = 2.5;
const BACK_WALL_EXTRA = 1.5;
const ARC_SEGMENTS = 128;

const SEAT_SPACING = 1.0;
const SEAT_OCCUPANCY = 0.88;
const BODY_HEIGHT = 0.5;
const HEAD_HEIGHT = 1.12;

const JUMP_HEIGHT = 0.35;
const ENERGY_DECAY = 0.8;
const MIN_ENERGY = 0.01;

/** Dimensions other modules need to place objects around the stands. */
export const GRANDSTAND = Object.freeze({
  innerRadius: FIELD.fenceRadius + GAP_BEHIND_FENCE,
  outerRadius: FIELD.fenceRadius + GAP_BEHIND_FENCE + TIER_COUNT * TIER_DEPTH,
  topHeight: FIRST_TREAD_HEIGHT + (TIER_COUNT - 1) * TIER_RISE,
  wallHeight: FIRST_TREAD_HEIGHT + (TIER_COUNT - 1) * TIER_RISE + BACK_WALL_EXTRA,
});

const COLORS = Object.freeze({
  tread: 0x9a9fa8,
  riser: 0x70757f,
  wall: 0x4a4f58,
});

const SHIRTS = Object.freeze([0x2a8a8f, 0xf2f2f2, 0xc0392b, 0xf2c230, 0x1f3a6b, 0xe67e22, 0x6c3483]);
const SKIN_TONES = Object.freeze([0xf1c7a0, 0xd9a77c, 0xb07a52, 0x7a4f35]);

/** Small deterministic generator so the crowd looks the same on every load. */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (list, random) => list[Math.floor(random() * list.length)];

function concrete(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide });
}

/**
 * Stepped concrete stands behind the outfield fence, filled with spectators.
 * Spectators are drawn as two instanced meshes (bodies and heads) and only
 * move while the crowd is excited, so an idle stadium costs almost nothing.
 */
export class Grandstand {
  #bodies;
  #heads;
  #spectators = [];
  #dummy = new THREE.Object3D();
  #energy = 0;
  #time = 0;

  constructor(scene) {
    const group = new THREE.Group();
    this.#buildStructure(group);
    this.#populate(group);
    scene.add(group);
  }

  /** Makes the crowd jump; `intensity` runs from 0 (nothing) to 1 (home run). */
  cheer(intensity) {
    this.#energy = Math.max(this.#energy, intensity);
  }

  update(dt) {
    if (this.#energy <= 0) return;

    this.#time += dt;
    this.#energy *= Math.exp(-ENERGY_DECAY * dt);
    if (this.#energy < MIN_ENERGY) this.#energy = 0;

    this.#applyPose();
  }

  #buildStructure(group) {
    const riserMaterial = concrete(COLORS.riser);
    const treadMaterial = concrete(COLORS.tread);
    const cylinderStart = Math.PI - FIELD.foulAngle;
    const ringStart = Math.PI / 2 - FIELD.foulAngle;
    const arcLength = FIELD.foulAngle * 2;

    for (let tier = 0; tier < TIER_COUNT; tier += 1) {
      const radius = GRANDSTAND.innerRadius + tier * TIER_DEPTH;
      const height = FIRST_TREAD_HEIGHT + tier * TIER_RISE;

      const riser = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, height, ARC_SEGMENTS, 1, true, cylinderStart, arcLength),
        riserMaterial,
      );
      riser.position.y = height / 2;

      const tread = new THREE.Mesh(
        new THREE.RingGeometry(radius, radius + TIER_DEPTH, ARC_SEGMENTS, 1, ringStart, arcLength),
        treadMaterial,
      );
      tread.rotation.x = -Math.PI / 2;
      tread.position.y = height;

      group.add(riser, tread);
    }

    const backWall = new THREE.Mesh(
      new THREE.CylinderGeometry(
        GRANDSTAND.outerRadius, GRANDSTAND.outerRadius, GRANDSTAND.wallHeight, ARC_SEGMENTS, 1, true,
        cylinderStart, arcLength,
      ),
      concrete(COLORS.wall),
    );
    backWall.position.y = GRANDSTAND.wallHeight / 2;
    group.add(backWall);
  }

  #populate(group) {
    const random = createRandom(7);

    for (let tier = 0; tier < TIER_COUNT; tier += 1) {
      const radius = GRANDSTAND.innerRadius + tier * TIER_DEPTH + TIER_DEPTH * 0.55;
      const treadHeight = FIRST_TREAD_HEIGHT + tier * TIER_RISE;
      const seats = Math.floor((radius * FIELD.foulAngle * 2) / SEAT_SPACING);

      for (let seat = 0; seat < seats; seat += 1) {
        if (random() > SEAT_OCCUPANCY) continue;

        const bearing = -FIELD.foulAngle + ((seat + 0.5) / seats) * FIELD.foulAngle * 2;
        const x = Math.sin(bearing) * radius;
        const z = -Math.cos(bearing) * radius;

        this.#spectators.push({
          x,
          y: treadHeight,
          z,
          yaw: Math.atan2(-x, -z),
          phase: random() * Math.PI * 2,
          rate: 7 + random() * 4,
          jump: 0.6 + random() * 0.6,
        });
      }
    }

    const count = this.#spectators.length;
    const material = () => new THREE.MeshStandardMaterial({ roughness: 0.9 });

    this.#bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.5, 3, 8), material(), count);
    this.#heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 10, 8), material(), count);

    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      this.#bodies.setColorAt(i, color.setHex(pick(SHIRTS, random)));
      this.#heads.setColorAt(i, color.setHex(pick(SKIN_TONES, random)));
    }

    // Instance bounds are not tracked, so culling would hide the whole crowd.
    this.#bodies.frustumCulled = false;
    this.#heads.frustumCulled = false;

    this.#applyPose();
    group.add(this.#bodies, this.#heads);
  }

  #applyPose() {
    const time = this.#time;
    const energy = this.#energy;

    this.#spectators.forEach((spectator, index) => {
      const bounce = Math.abs(Math.sin(time * spectator.rate + spectator.phase));
      const lift = energy * spectator.jump * bounce * JUMP_HEIGHT;

      this.#place(this.#bodies, index, spectator, BODY_HEIGHT + lift);
      this.#place(this.#heads, index, spectator, HEAD_HEIGHT + lift);
    });

    this.#bodies.instanceMatrix.needsUpdate = true;
    this.#heads.instanceMatrix.needsUpdate = true;
  }

  #place(mesh, index, spectator, height) {
    this.#dummy.position.set(spectator.x, spectator.y + height, spectator.z);
    this.#dummy.rotation.set(0, spectator.yaw, 0);
    this.#dummy.updateMatrix();
    mesh.setMatrixAt(index, this.#dummy.matrix);
  }
}
