import * as THREE from 'three';
import { GRANDSTAND } from './grandstand.js';

const CLOUD_COUNT = 9;
const CLOUD_WRAP_X = 280;

const FLAG = Object.freeze({
  width: 2.4,
  height: 1.4,
  poleHeight: 6,
  attachHeight: 5.2,
  waveLength: 2.2,
  waveSpeed: 5,
  amplitude: 0.18,
  segmentsX: 12,
  segmentsY: 4,
  colors: Object.freeze([0x2a8a8f, 0xf2f2f2, 0xf2c230, 0xc0392b]),
  bearingsDegrees: Object.freeze([-40, -30, -20, -10, 0, 10, 20, 30, 40]),
});

const { degToRad, randFloat } = THREE.MathUtils;

/** A pole with a flag whose vertices ripple in the wind. */
class Flag {
  #geometry;
  #rest;
  #phase = randFloat(0, Math.PI * 2);

  constructor(color) {
    this.#geometry = new THREE.PlaneGeometry(FLAG.width, FLAG.height, FLAG.segmentsX, FLAG.segmentsY);
    // Shift so the flag's hoist edge sits at the pole.
    this.#geometry.translate(FLAG.width / 2, 0, 0);
    this.#rest = Float32Array.from(this.#geometry.attributes.position.array);

    const cloth = new THREE.Mesh(
      this.#geometry,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    cloth.position.y = FLAG.attachHeight;

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, FLAG.poleHeight, 8),
      new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.5 }),
    );
    pole.position.y = FLAG.poleHeight / 2;

    this.object = new THREE.Group();
    this.object.add(pole, cloth);
  }

  update(time) {
    const position = this.#geometry.attributes.position;

    for (let i = 0; i < position.count; i += 1) {
      const x = this.#rest[i * 3];
      const ripple = Math.sin(x * FLAG.waveLength - time * FLAG.waveSpeed + this.#phase);
      // The free end moves more than the end held by the pole.
      position.setZ(i, ripple * FLAG.amplitude * (x / FLAG.width));
    }
    position.needsUpdate = true;
  }
}

/** Slow background motion: clouds drifting across the sky and flags along the stands. */
export class Ambience {
  #clouds = [];
  #flags = [];
  #time = 0;

  constructor(scene) {
    this.#buildClouds(scene);
    this.#buildFlags(scene);
  }

  update(dt) {
    this.#time += dt;

    for (const cloud of this.#clouds) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > CLOUD_WRAP_X) cloud.group.position.x = -CLOUD_WRAP_X;
    }
    for (const flag of this.#flags) flag.update(this.#time);
  }

  #buildClouds(scene) {
    const puffGeometry = new THREE.SphereGeometry(1, 12, 8);
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555566, fog: false });

    for (let i = 0; i < CLOUD_COUNT; i += 1) {
      const group = new THREE.Group();
      const puffs = 5 + Math.floor(Math.random() * 4);

      for (let p = 0; p < puffs; p += 1) {
        const puff = new THREE.Mesh(puffGeometry, material);
        puff.position.set((p - puffs / 2) * 7 + randFloat(-2, 2), randFloat(-1, 2), randFloat(-4, 4));
        puff.scale.set(randFloat(9, 15), randFloat(4, 6), randFloat(6, 9));
        group.add(puff);
      }

      const bearing = randFloat(-1.2, 1.2);
      const radius = randFloat(150, 250);
      group.position.set(Math.sin(bearing) * radius, randFloat(55, 90), -Math.cos(bearing) * radius);

      scene.add(group);
      this.#clouds.push({ group, speed: randFloat(1, 2.5) });
    }
  }

  #buildFlags(scene) {
    const radius = GRANDSTAND.outerRadius - 0.5;

    FLAG.bearingsDegrees.forEach((degrees, index) => {
      const bearing = degToRad(degrees);
      const flag = new Flag(FLAG.colors[index % FLAG.colors.length]);
      flag.object.position.set(Math.sin(bearing) * radius, GRANDSTAND.wallHeight, -Math.cos(bearing) * radius);

      scene.add(flag.object);
      this.#flags.push(flag);
    });
  }
}
