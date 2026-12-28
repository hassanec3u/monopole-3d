import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BOARD_SPACES } from '@shared/boardData';
import type { GameState } from '@shared/types';
import {
  BOARD_SPAN,
  BOARD_TOP_Y,
  INNER_SPAN,
  getBuildingWorldPosition,
  getOwnerMarkerTransform,
  getSpaceTransform,
  getTokenWorldPosition,
} from './boardLayout';
import {
  createCardDeckTexture,
  createCenterBoardTexture,
  createSpaceTexture,
} from './textureFactory';
import {
  createDiceMesh,
  createHotelMesh,
  createHouseMesh,
  createPlayerTokenMesh,
  getDiceRotationForValue,
} from './tokenFactory';
import { soundEngine } from '../audio/soundEngine';

export type CameraMode = 'free' | 'follow' | 'top';

interface TokenAnim {
  waypoints: THREE.Vector3[];
  currentSeg: number;
  segProgress: number;
  teleport: boolean;
}

interface DiceAnim {
  active: boolean;
  elapsed: number;
  duration: number;
  startPos: [THREE.Vector3, THREE.Vector3];
  endPos: [THREE.Vector3, THREE.Vector3];
  startRot: [THREE.Euler, THREE.Euler];
  endRot: [THREE.Euler, THREE.Euler];
}

export class MonopolyScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmrem: THREE.PMREMGenerator;

  private tileMeshes: THREE.Mesh[] = [];
  private hoverOutline: THREE.Mesh;
  private turnRing: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-10, -10);
  private pointerDownPos = { x: 0, y: 0 };

  private tokenMeshes = new Map<string, THREE.Group>();
  private tokenAnims = new Map<string, TokenAnim>();
  private buildingGroups = new Map<number, THREE.Group>();
  private ownerMarkers = new Map<number, THREE.Mesh>();
  private mortgagePlates = new Map<number, THREE.Mesh>();

  private dice: [THREE.Mesh, THREE.Mesh];
  private diceAnim: DiceAnim | null = null;

  private lastRollId = 0;
  private lastMoveId = 0;
  private latestState: GameState | null = null;
  private cameraMode: CameraMode = 'free';
  private focusTarget: { pos: THREE.Vector3; look: THREE.Vector3; alpha: number } | null = null;

  private rafId = 0;
  private clock = new THREE.Clock();
  private onSpaceClick: (spaceIndex: number) => void;
  private hoveredSpace: number | null = null;

  constructor(container: HTMLElement, onSpaceClick: (spaceIndex: number) => void) {
    this.container = container;
    this.onSpaceClick = onSpaceClick;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1218);
    this.scene.fog = new THREE.FogExp2(0x0b1218, 0.015);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;

    // Camera (auto-widen FOV on portrait mobile screens so full 3D board fits cleanly)
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const aspect = initW / initH;
    const fov = aspect < 0.75 ? 58 : aspect < 1 ? 50 : 42;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 140);
    this.camera.position.set(13.5, 16.5, 16.5);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2.15;
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 7.5;
    this.controls.maxDistance = 36;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.target.set(0, 0.3, 0);

    // Lighting
    this.setupLighting();
    this.buildTableAndBoard();
    this.buildCardDecks();

    // Hover outline frame
    const outlineGeo = new THREE.PlaneGeometry(1, 1);
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0xf5c451,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    this.hoverOutline = new THREE.Mesh(outlineGeo, outlineMat);
    this.hoverOutline.rotation.x = -Math.PI / 2;
    this.hoverOutline.visible = false;
    this.scene.add(this.hoverOutline);

    // Active player golden pulse ring
    this.turnRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.43, 32),
      new THREE.MeshBasicMaterial({
        color: 0xf5c451,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.turnRing.rotation.x = -Math.PI / 2;
    this.turnRing.position.y = BOARD_TOP_Y + 0.018;
    this.turnRing.visible = false;
    this.scene.add(this.turnRing);

    // 3D Dice
    const die1 = createDiceMesh();
    const die2 = createDiceMesh();
    die1.position.set(-0.65, BOARD_TOP_Y + 0.34, 0.55);
    die2.position.set(0.65, BOARD_TOP_Y + 0.34, -0.45);
    die1.rotation.y = 0.35;
    die2.rotation.y = -0.5;
    this.scene.add(die1, die2);
    this.dice = [die1, die2];

    // Events
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xfff5e4, 0x1e293b, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e0, 1.9);
    key.position.set(11, 22, 13);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 52;
    const d = 13;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    rim.position.set(-14, 12, -12);
    this.scene.add(rim);

    const warmCenter = new THREE.PointLight(0xffd78a, 1.1, 26, 1.6);
    warmCenter.position.set(0, 8, 0);
    this.scene.add(warmCenter);
  }

  private buildTableAndBoard(): void {
    // Architectural tabletop surface
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0x0f1b24,
      roughness: 0.78,
      metalness: 0.18,
    });
    const table = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 0.6, 64), tableMat);
    table.position.y = -0.45;
    table.receiveShadow = true;
    this.scene.add(table);

    // Rich mahogany / dark walnut beveled outer frame
    const frameSpan = BOARD_SPAN + 1.35;
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x3b2316,
      roughness: 0.38,
      metalness: 0.12,
    });
    const frameBase = new THREE.Mesh(new THREE.BoxGeometry(frameSpan, 0.42, frameSpan), walnutMat);
    frameBase.position.y = -0.02;
    frameBase.receiveShadow = true;
    frameBase.castShadow = true;
    this.scene.add(frameBase);

    // Brushed gold trim inlay between wood frame and playing board
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.25,
      metalness: 0.88,
    });
    const brassFrame = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SPAN + 0.18, 0.26, BOARD_SPAN + 0.18),
      brassMat,
    );
    brassFrame.position.y = 0.08;
    brassFrame.receiveShadow = true;
    this.scene.add(brassFrame);

    // Corner brass ornaments on walnut frame
    const cornerOffset = frameSpan / 2 - 0.14;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), brassMat);
        cap.position.set(sx * cornerOffset, -0.01, sz * cornerOffset);
        cap.castShadow = true;
        this.scene.add(cap);
      }
    }

    // Main board substrate
    const boardBody = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SPAN, 0.24, BOARD_SPAN),
      new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.6 }),
    );
    boardBody.position.y = 0.12;
    boardBody.receiveShadow = true;
    this.scene.add(boardBody);

    // Center vintage board panel
    const centerTex = createCenterBoardTexture();
    const centerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(INNER_SPAN, INNER_SPAN),
      new THREE.MeshStandardMaterial({
        map: centerTex,
        roughness: 0.65,
        metalness: 0.04,
      }),
    );
    centerMesh.rotation.x = -Math.PI / 2;
    centerMesh.position.y = BOARD_TOP_Y + 0.002;
    centerMesh.receiveShadow = true;
    this.scene.add(centerMesh);

    // Build all 40 crisp textured tiles
    for (const space of BOARD_SPACES) {
      const tf = getSpaceTransform(space.index);
      const tex = createSpaceTexture(space);
      const tileMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(tf.width, tf.depth),
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.52,
          metalness: 0.04,
        }),
      );
      tileMesh.rotation.x = -Math.PI / 2;
      tileMesh.rotation.z = tf.rotY;
      tileMesh.position.set(tf.x, BOARD_TOP_Y + 0.004, tf.z);
      tileMesh.receiveShadow = true;
      tileMesh.userData = { spaceIndex: space.index };
      this.scene.add(tileMesh);
      this.tileMeshes.push(tileMesh);
    }
  }

  private buildCardDecks(): void {
    const chestTex = createCardDeckTexture('chest');
    const chanceTex = createCardDeckTexture('chance');

    const chestSide = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.5 });
    const chestTop = new THREE.MeshStandardMaterial({ map: chestTex, roughness: 0.35 });
    const chestDeck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 1.45), [
      chestSide,
      chestSide,
      chestTop,
      chestSide,
      chestSide,
      chestSide,
    ]);
    chestDeck.position.set(-2.85, BOARD_TOP_Y + 0.12, -2.85);
    chestDeck.rotation.y = Math.PI / 4;
    chestDeck.castShadow = true;
    chestDeck.receiveShadow = true;
    this.scene.add(chestDeck);

    const chanceSide = new THREE.MeshStandardMaterial({ color: 0xffedd5, roughness: 0.5 });
    const chanceTop = new THREE.MeshStandardMaterial({ map: chanceTex, roughness: 0.35 });
    const chanceDeck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 1.45), [
      chanceSide,
      chanceSide,
      chanceTop,
      chanceSide,
      chanceSide,
      chanceSide,
    ]);
    chanceDeck.position.set(2.85, BOARD_TOP_Y + 0.12, 2.85);
    chanceDeck.rotation.y = Math.PI / 4;
    chanceDeck.castShadow = true;
    chanceDeck.receiveShadow = true;
    this.scene.add(chanceDeck);
  }

  // ==================== STATE SYNCHRONIZATION ====================

  syncState(state: GameState): void {
    const prevState = this.latestState;
    this.latestState = state;

    // Smoothly frame the board right-side-up when transitioning into an active game
    if (state.status === 'playing' && prevState?.status !== 'playing') {
      const portrait = this.camera.aspect < 0.85;
      this.focusTarget = {
        pos: portrait ? new THREE.Vector3(0, 21.5, 22.5) : new THREE.Vector3(0, 15.8, 17.6),
        look: new THREE.Vector3(0, 0.2, 0.4),
        alpha: 0,
      };
    }

    // 1. Trigger 3D dice tumble if new roll
    if (state.lastDice && state.lastDice.rollId !== this.lastRollId) {
      this.lastRollId = state.lastDice.rollId;
      this.triggerDiceAnimation(state.lastDice.d1, state.lastDice.d2);
    }

    // 2. Sync player tokens
    const activeIds = new Set(state.players.filter((p) => !p.bankrupt).map((p) => p.id));

    for (const [pid, mesh] of this.tokenMeshes.entries()) {
      if (!activeIds.has(pid)) {
        this.scene.remove(mesh);
        this.tokenMeshes.delete(pid);
        this.tokenAnims.delete(pid);
      }
    }

    // Group active players by space for collision-free placement
    const bySpace = new Map<string, string[]>();
    for (const p of state.players) {
      if (p.bankrupt) continue;
      const key = `${p.position}_${p.inJail ? 'jail' : 'free'}`;
      const list = bySpace.get(key) ?? [];
      list.push(p.id);
      bySpace.set(key, list);
    }

    const newMove =
      state.lastMove && state.lastMove.moveId !== this.lastMoveId ? state.lastMove : undefined;
    if (newMove) this.lastMoveId = newMove.moveId;

    for (const p of state.players) {
      if (p.bankrupt) continue;

      let mesh = this.tokenMeshes.get(p.id);
      if (!mesh) {
        mesh = createPlayerTokenMesh(p.token, p.color);
        const key = `${p.position}_${p.inJail ? 'jail' : 'free'}`;
        const list = bySpace.get(key) ?? [p.id];
        const initPos = getTokenWorldPosition(p.position, list.indexOf(p.id), list.length, p.inJail);
        mesh.position.copy(initPos);
        this.scene.add(mesh);
        this.tokenMeshes.set(p.id, mesh);
      }

      const key = `${p.position}_${p.inJail ? 'jail' : 'free'}`;
      const list = bySpace.get(key) ?? [p.id];
      const finalPos = getTokenWorldPosition(p.position, list.indexOf(p.id), list.length, p.inJail);

      if (newMove && newMove.playerId === p.id && newMove.steps.length > 0) {
        const waypoints: THREE.Vector3[] = [mesh.position.clone()];
        newMove.steps.forEach((stepIdx, idx) => {
          const isLast = idx === newMove.steps.length - 1;
          if (isLast) {
            waypoints.push(finalPos);
          } else {
            waypoints.push(getTokenWorldPosition(stepIdx, 0, 1, false));
          }
        });
        this.tokenAnims.set(p.id, {
          waypoints,
          currentSeg: 0,
          segProgress: 0,
          teleport: Boolean(newMove.teleport),
        });
      } else if (!this.tokenAnims.has(p.id)) {
        // Gently adjust slot position if another player joined/left the same tile
        if (mesh.position.distanceTo(finalPos) > 0.02) {
          this.tokenAnims.set(p.id, {
            waypoints: [mesh.position.clone(), finalPos],
            currentSeg: 0,
            segProgress: 0,
            teleport: true,
          });
        }
      }
    }

    // 3. Sync property ownership markers, houses/hotels & mortgage plates
    for (const space of BOARD_SPACES) {
      const prop = state.properties[space.index];
      if (!prop) continue;

      const prevProp = prevState?.properties[space.index];
      const owner = prop.ownerId ? state.players.find((pl) => pl.id === prop.ownerId) : null;

      // Owner glowing color bar
      const existingMarker = this.ownerMarkers.get(space.index);
      if (owner) {
        if (!existingMarker) {
          const mt = getOwnerMarkerTransform(space.index);
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(mt.width, 0.04, 0.12),
            new THREE.MeshStandardMaterial({
              color: new THREE.Color(owner.color),
              emissive: new THREE.Color(owner.color),
              emissiveIntensity: 0.35,
              roughness: 0.3,
              metalness: 0.3,
            }),
          );
          bar.position.copy(mt.pos);
          bar.rotation.y = mt.rotY;
          bar.castShadow = true;
          this.scene.add(bar);
          this.ownerMarkers.set(space.index, bar);
        } else {
          const mat = existingMarker.material as THREE.MeshStandardMaterial;
          mat.color.set(owner.color);
          mat.emissive.set(owner.color);
        }
      } else if (existingMarker) {
        this.scene.remove(existingMarker);
        this.ownerMarkers.delete(space.index);
      }

      // Mortgage translucent veil
      const existingMort = this.mortgagePlates.get(space.index);
      if (prop.mortgaged && !existingMort) {
        const tf = getSpaceTransform(space.index);
        const veil = new THREE.Mesh(
          new THREE.PlaneGeometry(tf.width * 0.9, tf.depth * 0.88),
          new THREE.MeshBasicMaterial({
            color: 0x0f172a,
            transparent: true,
            opacity: 0.55,
          }),
        );
        veil.rotation.x = -Math.PI / 2;
        veil.rotation.z = tf.rotY;
        veil.position.set(tf.x, BOARD_TOP_Y + 0.012, tf.z);
        this.scene.add(veil);
        this.mortgagePlates.set(space.index, veil);
      } else if (!prop.mortgaged && existingMort) {
        this.scene.remove(existingMort);
        this.mortgagePlates.delete(space.index);
      }

      // Houses & Hotels
      if (!prevProp || prevProp.houses !== prop.houses) {
        const oldGroup = this.buildingGroups.get(space.index);
        if (oldGroup) {
          this.scene.remove(oldGroup);
          this.buildingGroups.delete(space.index);
        }
        if (prop.houses > 0) {
          const group = new THREE.Group();
          if (prop.houses === 5) {
            const { pos, rotY } = getBuildingWorldPosition(space.index, 0, true);
            const hotel = createHotelMesh();
            hotel.position.copy(pos);
            hotel.rotation.y = rotY;
            group.add(hotel);
          } else {
            for (let h = 0; h < prop.houses; h++) {
              const { pos, rotY } = getBuildingWorldPosition(space.index, h, false);
              const house = createHouseMesh();
              house.position.copy(pos);
              house.rotation.y = rotY;
              group.add(house);
            }
          }
          group.userData = { spawnAt: performance.now() };
          this.scene.add(group);
          this.buildingGroups.set(space.index, group);
        }
      }
    }
  }

  private triggerDiceAnimation(d1: number, d2: number): void {
    soundEngine.playDiceRoll();
    const target1 = getDiceRotationForValue(d1);
    const target2 = getDiceRotationForValue(d2);

    // Add full spins + slight yaw variation
    const endRot1 = new THREE.Euler(
      target1.x + Math.PI * 6,
      (Math.random() - 0.5) * 0.7,
      target1.z + Math.PI * 4,
    );
    const endRot2 = new THREE.Euler(
      target2.x + Math.PI * 4,
      (Math.random() - 0.5) * 0.7,
      target2.z + Math.PI * 6,
    );

    const end1 = new THREE.Vector3(-0.72 + (Math.random() - 0.5) * 0.35, BOARD_TOP_Y + 0.34, 0.35 + (Math.random() - 0.5) * 0.5);
    const end2 = new THREE.Vector3(0.72 + (Math.random() - 0.5) * 0.35, BOARD_TOP_Y + 0.34, -0.35 + (Math.random() - 0.5) * 0.5);

    this.diceAnim = {
      active: true,
      elapsed: 0,
      duration: 0.95,
      startPos: [new THREE.Vector3(-2.6, BOARD_TOP_Y + 3.4, 2.2), new THREE.Vector3(-1.4, BOARD_TOP_Y + 3.8, 2.8)],
      endPos: [end1, end2],
      startRot: [
        new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      ],
      endRot: [endRot1, endRot2],
    };
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.focusTarget = null;
    if (mode === 'top') {
      this.focusTarget = {
        pos: new THREE.Vector3(0, 24.5, 4.2),
        look: new THREE.Vector3(0, 0, 0),
        alpha: 0,
      };
    } else if (mode === 'free') {
      this.focusTarget = {
        pos: new THREE.Vector3(13.5, 16.5, 16.5),
        look: new THREE.Vector3(0, 0.3, 0),
        alpha: 0,
      };
    }
  }

  focusOnSpace(spaceIndex: number): void {
    const tf = getSpaceTransform(spaceIndex);
    const outX = -tf.inwardX || 0.35;
    const outZ = -tf.inwardZ || 0.35;
    const len = Math.hypot(outX, outZ) || 1;
    const pos = new THREE.Vector3(tf.x + (outX / len) * 6.5, 7.2, tf.z + (outZ / len) * 6.5);
    this.focusTarget = {
      pos,
      look: new THREE.Vector3(tf.x, BOARD_TOP_Y + 0.3, tf.z),
      alpha: 0,
    };
  }

  // ==================== INTERACTION ====================

  private updatePointer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.tileMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.spaceIndex as number;
      if (this.hoveredSpace !== idx) {
        this.hoveredSpace = idx;
        const tf = getSpaceTransform(idx);
        this.hoverOutline.scale.set(tf.width * 0.96, tf.depth * 0.96, 1);
        this.hoverOutline.rotation.z = tf.rotY;
        this.hoverOutline.position.set(tf.x, BOARD_TOP_Y + 0.015, tf.z);
        this.hoverOutline.visible = true;
        this.renderer.domElement.style.cursor = 'pointer';
      }
    } else if (this.hoveredSpace !== null) {
      this.hoveredSpace = null;
      this.hoverOutline.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.focusTarget = null;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // Dragging orbit, not clicking
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.tileMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.spaceIndex as number;
      this.onSpaceClick(idx);
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.75 ? 58 : aspect < 1 ? 50 : 42;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  // ==================== RENDER LOOP ====================

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const now = performance.now();

    // 1. Dice tumble physics
    if (this.diceAnim?.active) {
      this.diceAnim.elapsed += dt;
      const t = Math.min(1, this.diceAnim.elapsed / this.diceAnim.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const bounce = Math.abs(Math.sin(t * Math.PI * 3)) * Math.pow(1 - t, 1.5) * 1.45;

      for (let i = 0; i < 2; i++) {
        const die = this.dice[i];
        die.position.lerpVectors(this.diceAnim.startPos[i], this.diceAnim.endPos[i], easeOut);
        die.position.y = Math.max(BOARD_TOP_Y + 0.34, die.position.y + bounce);
        die.rotation.set(
          THREE.MathUtils.lerp(this.diceAnim.startRot[i].x, this.diceAnim.endRot[i].x, easeOut),
          THREE.MathUtils.lerp(this.diceAnim.startRot[i].y, this.diceAnim.endRot[i].y, easeOut),
          THREE.MathUtils.lerp(this.diceAnim.startRot[i].z, this.diceAnim.endRot[i].z, easeOut),
        );
      }
      if (t >= 1) {
        this.diceAnim.active = false;
      }
    }

    // 2. Token hopping animations
    for (const [pid, anim] of this.tokenAnims.entries()) {
      const mesh = this.tokenMeshes.get(pid);
      if (!mesh) {
        this.tokenAnims.delete(pid);
        continue;
      }
      const speed = anim.teleport ? 2.6 : 5.2;
      anim.segProgress += dt * speed;
      const a = anim.waypoints[anim.currentSeg];
      const b = anim.waypoints[anim.currentSeg + 1];
      if (!a || !b) {
        this.tokenAnims.delete(pid);
        continue;
      }

      const t = Math.min(1, anim.segProgress);
      mesh.position.lerpVectors(a, b, t);
      const arcHeight = anim.teleport ? 1.6 : 0.42;
      mesh.position.y = BOARD_TOP_Y + Math.sin(t * Math.PI) * arcHeight;

      // Face direction of movement
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (Math.hypot(dx, dz) > 0.02) {
        mesh.rotation.y = Math.atan2(dx, dz);
      }

      if (t >= 1) {
        if (!anim.teleport) soundEngine.playHop(anim.currentSeg);
        anim.currentSeg += 1;
        anim.segProgress = 0;
        if (anim.currentSeg >= anim.waypoints.length - 1) {
          mesh.position.copy(anim.waypoints[anim.waypoints.length - 1]);
          this.tokenAnims.delete(pid);
        }
      }
    }

    // 3. Building pop-in spring animation
    for (const group of this.buildingGroups.values()) {
      const spawnAt = group.userData.spawnAt as number | undefined;
      if (spawnAt) {
        const age = (now - spawnAt) / 340;
        if (age >= 1) {
          group.scale.set(1, 1, 1);
          group.userData.spawnAt = undefined;
        } else {
          const s = 1 - Math.pow(1 - age, 3) + Math.sin(age * Math.PI) * 0.14;
          group.scale.set(1, Math.max(0.05, s), 1);
        }
      }
    }

    // 4. Turn golden pulse ring under active player
    if (this.latestState?.status === 'playing') {
      const current = this.latestState.players[this.latestState.currentPlayerIndex];
      const activeMesh = current ? this.tokenMeshes.get(current.id) : undefined;
      if (activeMesh && current && !current.bankrupt) {
        this.turnRing.visible = true;
        this.turnRing.position.x = activeMesh.position.x;
        this.turnRing.position.z = activeMesh.position.z;
        const pulse = 1 + Math.sin(now * 0.006) * 0.12;
        this.turnRing.scale.set(pulse, pulse, 1);
        (this.turnRing.material as THREE.MeshBasicMaterial).color.set(current.color);

        // Camera follow mode
        if (this.cameraMode === 'follow' && !this.focusTarget) {
          const desiredLook = new THREE.Vector3(activeMesh.position.x, BOARD_TOP_Y + 0.4, activeMesh.position.z);
          const dir = new THREE.Vector3(activeMesh.position.x, 0, activeMesh.position.z);
          if (dir.lengthSq() < 0.01) dir.set(1, 0, 1);
          dir.normalize();
          const desiredCam = new THREE.Vector3(
            activeMesh.position.x + dir.x * 8.2,
            9.5,
            activeMesh.position.z + dir.z * 8.2,
          );
          this.camera.position.lerp(desiredCam, dt * 2.5);
          this.controls.target.lerp(desiredLook, dt * 3.5);
        }
      } else {
        this.turnRing.visible = false;
      }
    } else {
      this.turnRing.visible = false;
      // Gentle scenic orbit in lobby
      if (!this.focusTarget) {
        const angle = now * 0.00018;
        this.camera.position.x = Math.cos(angle) * 20;
        this.camera.position.z = Math.sin(angle) * 20;
        this.camera.position.y = 14.5;
        this.controls.target.set(0, 0.2, 0);
      }
    }

    // 5. One-shot smooth camera focus transition
    if (this.focusTarget) {
      this.focusTarget.alpha += dt * 3.2;
      this.camera.position.lerp(this.focusTarget.pos, Math.min(1, dt * 5.2));
      this.controls.target.lerp(this.focusTarget.look, Math.min(1, dt * 6));
      if (this.focusTarget.alpha >= 1.1) {
        this.focusTarget = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
