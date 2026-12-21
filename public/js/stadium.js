import * as THREE from 'three';
import { FIELD, OUTCOME, STRIKE_ZONE } from './config.js';
import { Ambience } from './ambience.js';
import { GRANDSTAND, Grandstand } from './grandstand.js';
import { Scoreboard } from './scoreboard.js';

const COLORS = Object.freeze({
  sky: 0x7fb2e5,
  dirt: 0xb5653a,
  mound: 0xa8582f,
  plate: 0xe8e4d8,
  line: 0xffffff,
  fence: 0x1d4d2b,
  fenceTop: 0xf2c230,
  foulPole: 0xf2c230,
  concrete: 0x8a8f99,
  dugoutRoof: 0x2b5fb8,
  lampHousing: 0x20242b,
  lamp: 0xfff3c4,
});

const GRASS_STRIPES = Object.freeze({ light: '#2f7230', dark: '#2a6a2c' });
const GROUND_SIZE = 400;
const LINE_HEIGHT = 0.03;

const BASE_DISTANCE = 27.4;
const BASE_SIZE = 0.4;
const BASE_DIRT_RADIUS = 2.2;
const BASE_PATH_WIDTH = 1.4;

const DUGOUT = Object.freeze({ offsetX: 14, z: -12 });

const LIGHT_TOWER = Object.freeze({
  bearingsDegrees: Object.freeze([-42, -22, 22, 42]),
  poleHeight: 36,
  lampColumns: 4,
  lampRows: 3,
});

const AD_BOARD = Object.freeze({
  height: 1.4,
  bottom: 0.15,
  metresPerCycle: 12,
  panelWidth: 384,
  panelHeight: 180,
  panels: Object.freeze([
    { text: 'GYRO BASEBALL', background: '#c0392b', color: '#ffffff' },
    { text: 'ILMU KOMPUTER', background: '#1f3a6b', color: '#f2c230' },
    { text: 'MOTION CONTROLLER', background: '#f2c230', color: '#1a1a1a' },
    { text: 'FASILKOM-TI USU', background: '#2a8a8f', color: '#ffffff' },
  ]),
});

/** How the crowd and scoreboard react to each play. */
const REACTIONS = Object.freeze({
  [OUTCOME.HOME_RUN]: { cheer: 1, flash: 'HOME RUN!', seconds: 4 },
  [OUTCOME.HIT]: { cheer: 0.55, flash: 'HIT!', seconds: 2.5 },
  [OUTCOME.FOUL]: { cheer: 0.2, flash: 'FOUL BALL', seconds: 2 },
  [OUTCOME.MISS]: { cheer: 0, flash: 'SWING & MISS', seconds: 1.8 },
  [OUTCOME.STRIKE]: { cheer: 0, flash: 'STRIKE', seconds: 1.5 },
  [OUTCOME.BALL]: { cheer: 0, flash: 'BALL', seconds: 1.5 },
});

function matte(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...options });
}

function lineMaterial(opacity = 1) {
  return new THREE.LineBasicMaterial({ color: COLORS.line, transparent: opacity < 1, opacity });
}

function addBox(parent, [width, height, depth], [x, y, z], material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** The living parts of the stadium: crowd, scoreboard and sky. */
class Stadium {
  #grandstand;
  #scoreboard;
  #ambience;

  constructor({ grandstand, scoreboard, ambience }) {
    this.#grandstand = grandstand;
    this.#scoreboard = scoreboard;
    this.#ambience = ambience;
  }

  /** Reacts to the result of a pitch or swing (see OUTCOME in config.js). */
  react(outcome) {
    const reaction = REACTIONS[outcome];
    if (!reaction) return;

    if (reaction.cheer > 0) this.#grandstand.cheer(reaction.cheer);
    this.#scoreboard.flash(reaction.flash, reaction.seconds);
  }

  update(dt, stats) {
    this.#grandstand.update(dt);
    this.#scoreboard.update(dt, stats);
    this.#ambience.update(dt);
  }
}

/** Builds the environment, adds it to the scene and returns its animated parts. */
export function createStadium(scene) {
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.sky, 90, 260);

  addLighting(scene);
  addGrass(scene);
  addInfield(scene);
  addDiamond(scene);
  addBattersBoxes(scene);
  addFoulLines(scene);
  addDistanceMarkers(scene);
  addStrikeZone(scene);
  addFence(scene);
  addAdBoards(scene);
  addFoulPoles(scene);
  addDugouts(scene);
  addLightTowers(scene);

  return new Stadium({
    grandstand: new Grandstand(scene),
    scoreboard: new Scoreboard(scene),
    ambience: new Ambience(scene),
  });
}

function addLighting(scene) {
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x446644, 1.1);

  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(6, 14, 4);
  sun.target.position.set(-0.5, 0, -9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });

  scene.add(hemisphere, sun, sun.target);
}

function createStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;

  const context = canvas.getContext('2d');
  context.fillStyle = GRASS_STRIPES.light;
  context.fillRect(0, 0, 2, 1);
  context.fillStyle = GRASS_STRIPES.dark;
  context.fillRect(0, 1, 2, 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.NearestFilter;
  texture.repeat.set(1, 40);
  return texture;
}

function addGrass(scene) {
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    new THREE.MeshStandardMaterial({ map: createStripeTexture(), roughness: 0.95 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);
}

function createHomePlateShape() {
  const half = 0.215;
  const shape = new THREE.Shape();
  // Shape Y maps to -Z once laid flat, so the point faces the catcher (+Z).
  shape.moveTo(-half, half);
  shape.lineTo(half, half);
  shape.lineTo(half, 0);
  shape.lineTo(0, -half);
  shape.lineTo(-half, 0);
  shape.closePath();
  return shape;
}

function addInfield(scene) {
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(14, 64), matte(COLORS.dirt));
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.set(0, 0.01, -8);
  dirt.receiveShadow = true;

  const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2, 0.25, 32), matte(COLORS.mound));
  mound.position.set(0, 0.1, FIELD.moundZ);
  mound.receiveShadow = true;

  const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.15), matte(COLORS.plate));
  rubber.position.set(0, FIELD.moundTop + 0.015, FIELD.moundZ);

  const plate = new THREE.Mesh(
    new THREE.ShapeGeometry(createHomePlateShape()),
    matte(COLORS.plate, { side: THREE.DoubleSide }),
  );
  plate.rotation.x = -Math.PI / 2;
  plate.position.set(0, LINE_HEIGHT, FIELD.plateZ);

  scene.add(dirt, mound, rubber, plate);
}

/** Bases, the dirt around them and the base paths that join them to home. */
function addDiamond(scene) {
  const reach = BASE_DISTANCE * Math.SQRT1_2;
  const bases = [
    new THREE.Vector3(reach, 0, -reach),
    new THREE.Vector3(0, 0, -2 * reach),
    new THREE.Vector3(-reach, 0, -reach),
  ];
  const corners = [new THREE.Vector3(0, 0, FIELD.plateZ), ...bases];

  const dirt = matte(COLORS.dirt);
  const baseMaterial = matte(COLORS.plate);

  corners.forEach((from, index) => {
    const to = corners[(index + 1) % corners.length];
    const offset = new THREE.Vector3().subVectors(to, from);

    const path = new THREE.Mesh(new THREE.BoxGeometry(BASE_PATH_WIDTH, 0.01, offset.length()), dirt);
    path.position.addVectors(from, to).multiplyScalar(0.5).setY(0.014);
    path.rotation.y = Math.atan2(offset.x, offset.z);
    path.receiveShadow = true;
    scene.add(path);
  });

  for (const position of bases) {
    const patch = new THREE.Mesh(new THREE.CircleGeometry(BASE_DIRT_RADIUS, 32), dirt);
    patch.rotation.x = -Math.PI / 2;
    patch.position.copy(position).setY(0.012);
    patch.receiveShadow = true;

    const base = new THREE.Mesh(new THREE.BoxGeometry(BASE_SIZE, 0.08, BASE_SIZE), baseMaterial);
    base.position.copy(position).setY(0.05);
    // Square sides run parallel to the foul lines.
    base.rotation.y = Math.PI / 4;

    scene.add(patch, base);
  }
}

function createGroundRectangle(width, depth, x, z) {
  const hw = width / 2;
  const hd = depth / 2;
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-hw, 0, -hd),
    new THREE.Vector3(hw, 0, -hd),
    new THREE.Vector3(hw, 0, hd),
    new THREE.Vector3(-hw, 0, hd),
  ]);
  const outline = new THREE.LineLoop(geometry, lineMaterial());
  outline.position.set(x, LINE_HEIGHT, z);
  return outline;
}

function addBattersBoxes(scene) {
  for (const x of [-1.4, 1.4]) {
    scene.add(createGroundRectangle(1.2, 2, x, FIELD.plateZ));
  }
}

function addFoulLines(scene) {
  const material = new THREE.MeshBasicMaterial({ color: COLORS.line });

  for (const side of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, FIELD.fenceRadius), material);
    const bearing = side * (Math.PI - FIELD.foulAngle);
    line.rotation.y = bearing;
    line.position.set(
      Math.sin(bearing) * FIELD.fenceRadius * 0.5,
      LINE_HEIGHT,
      Math.cos(bearing) * FIELD.fenceRadius * 0.5,
    );
    scene.add(line);
  }
}

function addDistanceMarkers(scene) {
  const material = new THREE.MeshBasicMaterial({
    color: COLORS.line,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const thetaStart = Math.PI / 2 - FIELD.foulAngle;
  const thetaLength = FIELD.foulAngle * 2;

  for (const distance of FIELD.distanceMarkers) {
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(distance - 0.12, distance + 0.12, 128, 1, thetaStart, thetaLength),
      material,
    );
    arc.rotation.x = -Math.PI / 2;
    arc.position.y = 0.02;
    scene.add(arc);
  }
}

function addStrikeZone(scene) {
  const { halfWidth, bottom, top } = STRIKE_ZONE;
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-halfWidth, bottom, FIELD.plateZ),
    new THREE.Vector3(halfWidth, bottom, FIELD.plateZ),
    new THREE.Vector3(halfWidth, top, FIELD.plateZ),
    new THREE.Vector3(-halfWidth, top, FIELD.plateZ),
  ]);
  scene.add(new THREE.LineLoop(geometry, lineMaterial(0.35)));
}

function addFence(scene) {
  const thetaStart = Math.PI - FIELD.foulAngle;
  const thetaLength = FIELD.foulAngle * 2;
  const segments = 96;

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(
      FIELD.fenceRadius, FIELD.fenceRadius, FIELD.fenceHeight, segments, 1, true, thetaStart, thetaLength,
    ),
    matte(COLORS.fence, { side: THREE.DoubleSide }),
  );
  wall.position.y = FIELD.fenceHeight / 2;

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(
      FIELD.fenceRadius, FIELD.fenceRadius, 0.2, segments, 1, true, thetaStart, thetaLength,
    ),
    matte(COLORS.fenceTop, { side: THREE.DoubleSide }),
  );
  cap.position.y = FIELD.fenceHeight;

  scene.add(wall, cap);
}

function createAdTexture() {
  const { panelWidth, panelHeight, panels } = AD_BOARD;

  const canvas = document.createElement('canvas');
  canvas.width = panelWidth * panels.length;
  canvas.height = panelHeight;
  const context = canvas.getContext('2d');
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold 40px system-ui, sans-serif';

  panels.forEach((panel, index) => {
    const left = index * panelWidth;
    context.fillStyle = panel.background;
    context.fillRect(left, 0, panelWidth, panelHeight);

    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.fillRect(left, 0, 4, panelHeight);

    context.fillStyle = panel.color;
    context.fillText(panel.text, left + panelWidth / 2, panelHeight / 2, panelWidth - 40);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;

  // The boards are seen from inside the cylinder, which mirrors the texture, so repeat is negative.
  const cycles = Math.round((FIELD.fenceRadius * FIELD.foulAngle * 2) / AD_BOARD.metresPerCycle);
  texture.repeat.set(-cycles, 1);
  return texture;
}

/** Advertising boards along the foot of the outfield fence. */
function addAdBoards(scene) {
  const radius = FIELD.fenceRadius - 0.06;
  const thetaStart = Math.PI - FIELD.foulAngle;
  const thetaLength = FIELD.foulAngle * 2;

  const boards = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, AD_BOARD.height, 96, 1, true, thetaStart, thetaLength),
    new THREE.MeshBasicMaterial({ map: createAdTexture(), side: THREE.BackSide }),
  );
  boards.position.y = AD_BOARD.bottom + AD_BOARD.height / 2;
  scene.add(boards);
}

function addFoulPoles(scene) {
  const material = new THREE.MeshStandardMaterial({ color: COLORS.foulPole, roughness: 0.5 });
  const height = 12;

  for (const side of [-1, 1]) {
    const bearing = side * FIELD.foulAngle;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, height, 10), material);
    pole.position.set(Math.sin(bearing) * FIELD.fenceRadius, height / 2, -Math.cos(bearing) * FIELD.fenceRadius);
    scene.add(pole);
  }
}

function addDugouts(scene) {
  const concrete = matte(COLORS.concrete);
  const roof = matte(COLORS.dugoutRoof);
  const bench = matte(0x6b4a2b);

  for (const side of [-1, 1]) {
    const dugout = new THREE.Group();
    dugout.position.set(side * DUGOUT.offsetX, 0, DUGOUT.z);
    // Local +Z is the open side; turn it toward the diamond.
    dugout.rotation.y = -side * (Math.PI / 2);

    addBox(dugout, [7, 2, 0.15], [0, 1, -1.2], concrete);
    addBox(dugout, [7, 0.9, 0.12], [0, 0.45, 1.2], concrete);
    addBox(dugout, [7.4, 0.15, 2.8], [0, 2.05, 0], roof);
    addBox(dugout, [7, 0.05, 2.4], [0, 0.025, 0], concrete);
    addBox(dugout, [6, 0.08, 0.45], [0, 0.45, -0.85], bench);
    for (const postX of [-3.5, 3.5]) {
      addBox(dugout, [0.12, 2, 0.12], [postX, 1, 1.3], concrete);
    }

    scene.add(dugout);
  }
}

function addLightTowers(scene) {
  const radius = GRANDSTAND.outerRadius + 5;
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.6 });
  const housingMaterial = matte(COLORS.lampHousing);
  const lampMaterial = new THREE.MeshBasicMaterial({ color: COLORS.lamp });

  for (const degrees of LIGHT_TOWER.bearingsDegrees) {
    const bearing = THREE.MathUtils.degToRad(degrees);
    const x = Math.sin(bearing) * radius;
    const z = -Math.cos(bearing) * radius;

    const tower = new THREE.Group();
    tower.position.set(x, 0, z);
    tower.rotation.y = Math.atan2(-x, -z);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, LIGHT_TOWER.poleHeight, 12), poleMaterial);
    pole.position.y = LIGHT_TOWER.poleHeight / 2;
    tower.add(pole);

    addBox(tower, [9, 5, 0.6], [0, LIGHT_TOWER.poleHeight, 0], housingMaterial);
    for (let column = 0; column < LIGHT_TOWER.lampColumns; column += 1) {
      for (let row = 0; row < LIGHT_TOWER.lampRows; row += 1) {
        const lampX = (column - (LIGHT_TOWER.lampColumns - 1) / 2) * 2.1;
        const lampY = LIGHT_TOWER.poleHeight + (row - (LIGHT_TOWER.lampRows - 1) / 2) * 1.4;
        addBox(tower, [1.6, 1, 0.2], [lampX, lampY, 0.4], lampMaterial);
      }
    }

    scene.add(tower);
  }
}
