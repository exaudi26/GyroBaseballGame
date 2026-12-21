import * as THREE from 'three';
import { GRANDSTAND } from './grandstand.js';

const MS_TO_KMH = 3.6;

const CANVAS = Object.freeze({ width: 1024, height: 384 });
const BOARD = Object.freeze({ width: 40, height: 15, centerHeight: 25, setback: 3 });
const BLINK_SECONDS = 0.3;

const FONTS = Object.freeze({
  title: 'bold 58px "Courier New", monospace',
  label: 'bold 28px "Courier New", monospace',
  value: 'bold 84px "Courier New", monospace',
  footer: 'bold 44px "Courier New", monospace',
  flash: 'bold 62px "Courier New", monospace',
});

const COLORS = Object.freeze({
  background: '#0e1218',
  frame: '#2b3039',
  title: '#f2c230',
  label: '#7f8b99',
  value: '#ffffff',
  footer: '#9fd7da',
  flash: '#ff5a3c',
});

/**
 * A big board above the outfield stands. It shows the running stats and
 * flashes a short message after each play. The canvas is only redrawn when
 * what it shows has changed.
 */
export class Scoreboard {
  #canvas = document.createElement('canvas');
  #context;
  #texture;
  #lastKey = '';
  #flashText = '';
  #flashRemaining = 0;

  constructor(scene) {
    this.#canvas.width = CANVAS.width;
    this.#canvas.height = CANVAS.height;
    this.#context = this.#canvas.getContext('2d');

    this.#texture = new THREE.CanvasTexture(this.#canvas);
    this.#texture.colorSpace = THREE.SRGBColorSpace;

    scene.add(this.#buildBoard());
  }

  flash(text, seconds) {
    this.#flashText = text;
    this.#flashRemaining = seconds;
  }

  update(dt, stats) {
    this.#flashRemaining = Math.max(0, this.#flashRemaining - dt);

    const flashing = this.#flashRemaining > 0;
    const blinkOn = flashing && Math.floor(this.#flashRemaining / BLINK_SECONDS) % 2 === 0;
    const message = blinkOn ? this.#flashText : '';

    const key = [
      stats.hits,
      stats.pitches,
      stats.homeRuns,
      stats.streak,
      Math.round(stats.bestDistance),
      Math.round(stats.lastExitSpeed),
      Math.round(stats.lastDistance),
      message,
    ].join('|');
    if (key === this.#lastKey) return;

    this.#lastKey = key;
    this.#draw(stats, message);
  }

  #buildBoard() {
    const group = new THREE.Group();
    group.position.set(0, 0, -(GRANDSTAND.outerRadius + BOARD.setback));

    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.8 });

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD.width + 1.2, BOARD.height + 1.2, 0.8),
      frameMaterial,
    );
    housing.position.y = BOARD.centerHeight;

    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD.width, BOARD.height),
      new THREE.MeshBasicMaterial({ map: this.#texture, fog: false }),
    );
    panel.position.set(0, BOARD.centerHeight, 0.45);

    const legHeight = BOARD.centerHeight - BOARD.height / 2 - 0.5;
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, legHeight, 12), frameMaterial);
      leg.position.set(side * BOARD.width * 0.3, legHeight / 2, -0.1);
      group.add(leg);
    }

    group.add(housing, panel);
    return group;
  }

  #draw(stats, flashMessage) {
    const context = this.#context;
    const { width, height } = CANVAS;

    context.fillStyle = COLORS.background;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = COLORS.frame;
    context.lineWidth = 12;
    context.strokeRect(6, 6, width - 12, height - 12);

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    this.#text('GYRO BASEBALL', width / 2, 62, FONTS.title, COLORS.title);

    const columns = [
      ['HITS', `${stats.hits}/${stats.pitches}`],
      ['HOME RUNS', String(stats.homeRuns)],
      ['STREAK', String(stats.streak)],
      ['BEST', `${stats.bestDistance.toFixed(0)} m`],
    ];
    const columnWidth = width / columns.length;
    columns.forEach(([label, value], index) => {
      const x = columnWidth * (index + 0.5);
      this.#text(label, x, 150, FONTS.label, COLORS.label);
      this.#text(value, x, 225, FONTS.value, COLORS.value);
    });

    context.fillStyle = COLORS.frame;
    context.fillRect(40, 290, width - 80, 4);

    if (flashMessage) {
      this.#text(flashMessage, width / 2, 335, FONTS.flash, COLORS.flash);
    } else {
      this.#text(this.#describeLastHit(stats), width / 2, 335, FONTS.footer, COLORS.footer);
    }

    this.#texture.needsUpdate = true;
  }

  #describeLastHit({ lastExitSpeed, lastDistance }) {
    if (lastExitSpeed === 0) return 'READY';
    return `LAST HIT  ${(lastExitSpeed * MS_TO_KMH).toFixed(0)} KM/H  ${lastDistance.toFixed(0)} M`;
  }

  #text(text, x, y, font, color) {
    this.#context.font = font;
    this.#context.fillStyle = color;
    this.#context.fillText(text, x, y);
  }
}
