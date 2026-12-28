import * as THREE from 'three';

export const CORNER_SIZE = 2.2;
export const TILE_WIDTH = 1.32;
export const TILE_DEPTH = CORNER_SIZE;
export const BOARD_SPAN = CORNER_SIZE * 2 + TILE_WIDTH * 9; // 16.28
export const HALF_BOARD = BOARD_SPAN / 2; // 8.14
export const INNER_SPAN = BOARD_SPAN - CORNER_SIZE * 2; // 11.88
export const BOARD_TOP_Y = 0.24;

export interface SpaceTransform {
  index: number;
  x: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  isCorner: boolean;
  /** Unit normal pointing inward toward center of the board */
  inwardX: number;
  inwardZ: number;
}

const TRANSFORMS: SpaceTransform[] = [];

function buildTransforms(): SpaceTransform[] {
  if (TRANSFORMS.length === 40) return TRANSFORMS;

  const cornerCenter = HALF_BOARD - CORNER_SIZE / 2; // 7.04
  const startOffset = HALF_BOARD - CORNER_SIZE - TILE_WIDTH / 2; // 5.28

  for (let i = 0; i < 40; i++) {
    if (i === 0) {
      TRANSFORMS.push({
        index: 0,
        x: cornerCenter,
        z: cornerCenter,
        rotY: 0,
        width: CORNER_SIZE,
        depth: CORNER_SIZE,
        isCorner: true,
        inwardX: -1,
        inwardZ: -1,
      });
    } else if (i < 10) {
      // Bottom row: right to left
      const k = i - 1;
      TRANSFORMS.push({
        index: i,
        x: startOffset - k * TILE_WIDTH,
        z: cornerCenter,
        rotY: 0,
        width: TILE_WIDTH,
        depth: TILE_DEPTH,
        isCorner: false,
        inwardX: 0,
        inwardZ: -1,
      });
    } else if (i === 10) {
      TRANSFORMS.push({
        index: 10,
        x: -cornerCenter,
        z: cornerCenter,
        rotY: 0,
        width: CORNER_SIZE,
        depth: CORNER_SIZE,
        isCorner: true,
        inwardX: 1,
        inwardZ: -1,
      });
    } else if (i < 20) {
      // Left column: bottom to top
      const k = i - 11;
      TRANSFORMS.push({
        index: i,
        x: -cornerCenter,
        z: startOffset - k * TILE_WIDTH,
        rotY: -Math.PI / 2,
        width: TILE_WIDTH,
        depth: TILE_DEPTH,
        isCorner: false,
        inwardX: 1,
        inwardZ: 0,
      });
    } else if (i === 20) {
      TRANSFORMS.push({
        index: 20,
        x: -cornerCenter,
        z: -cornerCenter,
        rotY: 0,
        width: CORNER_SIZE,
        depth: CORNER_SIZE,
        isCorner: true,
        inwardX: 1,
        inwardZ: 1,
      });
    } else if (i < 30) {
      // Top row: left to right
      const k = i - 21;
      TRANSFORMS.push({
        index: i,
        x: -startOffset + k * TILE_WIDTH,
        z: -cornerCenter,
        rotY: Math.PI,
        width: TILE_WIDTH,
        depth: TILE_DEPTH,
        isCorner: false,
        inwardX: 0,
        inwardZ: 1,
      });
    } else if (i === 30) {
      TRANSFORMS.push({
        index: 30,
        x: cornerCenter,
        z: -cornerCenter,
        rotY: 0,
        width: CORNER_SIZE,
        depth: CORNER_SIZE,
        isCorner: true,
        inwardX: -1,
        inwardZ: 1,
      });
    } else {
      // Right column: top to bottom
      const k = i - 31;
      TRANSFORMS.push({
        index: i,
        x: cornerCenter,
        z: -startOffset + k * TILE_WIDTH,
        rotY: Math.PI / 2,
        width: TILE_WIDTH,
        depth: TILE_DEPTH,
        isCorner: false,
        inwardX: -1,
        inwardZ: 0,
      });
    }
  }
  return TRANSFORMS;
}

export function getSpaceTransform(index: number): SpaceTransform {
  return buildTransforms()[((index % 40) + 40) % 40];
}

export function getTokenWorldPosition(
  spaceIndex: number,
  slotIndex: number,
  totalOnTile: number,
  inJail: boolean,
): THREE.Vector3 {
  const tf = getSpaceTransform(spaceIndex);

  if (spaceIndex === 10) {
    if (inJail) {
      // Inside orange jail square (top-right inner quadrant of corner 10)
      const offsets = [
        [0.25, -0.25],
        [0.55, -0.25],
        [0.25, -0.55],
        [0.55, -0.55],
        [0.4, -0.4],
        [0.15, -0.45],
      ];
      const [ox, oz] = offsets[slotIndex % offsets.length];
      return new THREE.Vector3(tf.x + ox, BOARD_TOP_Y, tf.z + oz);
    } else {
      // "Simple visite" outer L-corridor
      const offsets = [
        [-0.65, 0.55],
        [-0.15, 0.68],
        [0.35, 0.68],
        [-0.68, 0.05],
        [-0.68, -0.45],
        [-0.35, 0.5],
      ];
      const [ox, oz] = offsets[slotIndex % offsets.length];
      return new THREE.Vector3(tf.x + ox, BOARD_TOP_Y, tf.z + oz);
    }
  }

  // Spread tokens cleanly on tile
  const cols = totalOnTile <= 1 ? 1 : totalOnTile <= 4 ? 2 : 3;
  const rows = Math.ceil(totalOnTile / cols);
  const col = slotIndex % cols;
  const row = Math.floor(slotIndex / cols);

  const localX = totalOnTile === 1 ? 0 : (col - (cols - 1) / 2) * (tf.isCorner ? 0.62 : 0.44);
  const localZ =
    totalOnTile === 1
      ? tf.isCorner
        ? 0
        : 0.24
      : (tf.isCorner ? 0 : 0.22) + (row - (rows - 1) / 2) * (tf.isCorner ? 0.6 : 0.46);

  const cos = Math.cos(tf.rotY);
  const sin = Math.sin(tf.rotY);
  const wx = tf.x + localX * cos + localZ * sin;
  const wz = tf.z - localX * sin + localZ * cos;

  return new THREE.Vector3(wx, BOARD_TOP_Y, wz);
}

export function getBuildingWorldPosition(
  spaceIndex: number,
  houseSlot: number, // 0..3
  isHotel: boolean,
): { pos: THREE.Vector3; rotY: number } {
  const tf = getSpaceTransform(spaceIndex);
  // Color band is on the inner edge of the tile: localZ ≈ -TILE_DEPTH / 2 + 0.24
  const localZ = -TILE_DEPTH / 2 + 0.24;
  const localX = isHotel ? 0 : (houseSlot - 1.5) * 0.285;

  const cos = Math.cos(tf.rotY);
  const sin = Math.sin(tf.rotY);
  const wx = tf.x + localX * cos + localZ * sin;
  const wz = tf.z - localX * sin + localZ * cos;

  return {
    pos: new THREE.Vector3(wx, BOARD_TOP_Y, wz),
    rotY: tf.rotY,
  };
}

export function getOwnerMarkerTransform(spaceIndex: number): {
  pos: THREE.Vector3;
  rotY: number;
  width: number;
} {
  const tf = getSpaceTransform(spaceIndex);
  // Outer edge strip of tile
  const localZ = TILE_DEPTH / 2 - 0.08;
  const cos = Math.cos(tf.rotY);
  const sin = Math.sin(tf.rotY);
  const wx = tf.x + localZ * sin;
  const wz = tf.z + localZ * cos;
  return {
    pos: new THREE.Vector3(wx, BOARD_TOP_Y + 0.015, wz),
    rotY: tf.rotY,
    width: tf.width - 0.14,
  };
}
