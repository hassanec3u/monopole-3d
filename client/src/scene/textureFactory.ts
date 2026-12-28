import * as THREE from 'three';
import { GROUP_COLORS } from '@shared/boardData';
import type { BoardSpace } from '@shared/types';

const PARCHMENT = '#ECE6D6';
const INK = '#16202A';
const BORDER = '#1E293B';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function createSpaceTexture(space: BoardSpace): THREE.CanvasTexture {
  const isCorner =
    space.type === 'go' ||
    space.type === 'jail' ||
    space.type === 'freeparking' ||
    space.type === 'gotojail';

  const canvas = document.createElement('canvas');
  canvas.width = isCorner ? 512 : 340;
  canvas.height = isCorner ? 512 : 560;
  const ctx = canvas.getContext('2d')!;

  // Subtle paper gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bgGrad.addColorStop(0, '#F3EEE0');
  bgGrad.addColorStop(1, PARCHMENT);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crisp outer border
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  if (isCorner) {
    drawCorner(ctx, space, canvas.width, canvas.height);
  } else if (space.type === 'property') {
    drawProperty(ctx, space, canvas.width, canvas.height);
  } else {
    drawSpecialTile(ctx, space, canvas.width, canvas.height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function drawProperty(ctx: CanvasRenderingContext2D, space: BoardSpace, w: number, h: number): void {
  const bandH = 128;
  const color = space.group ? GROUP_COLORS[space.group] : '#475569';

  // Color header band (at top = inner edge of board)
  ctx.fillStyle = color;
  ctx.fillRect(10, 10, w - 20, bandH);

  // Subtle gloss sheen on color band
  const sheen = ctx.createLinearGradient(0, 10, 0, 10 + bandH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(10, 10, w - 20, bandH);

  // Divider line
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(10, 10 + bandH);
  ctx.lineTo(w - 10, 10 + bandH);
  ctx.stroke();

  // Street name
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
  const lines = wrapText(ctx, space.shortName.toUpperCase(), w - 42);
  const startY = bandH + 92 - (lines.length - 1) * 18;
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * 38);
  });

  // Subtle decorative divider
  ctx.strokeStyle = 'rgba(30,41,59,0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h - 135);
  ctx.lineTo(w * 0.75, h - 135);
  ctx.stroke();

  // Price badge
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${space.price ?? 0} €`, w / 2, h - 76);
}

function drawSpecialTile(ctx: CanvasRenderingContext2D, space: BoardSpace, w: number, h: number): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Top title
  ctx.fillStyle = INK;
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  const lines = wrapText(ctx, space.shortName.toUpperCase(), w - 36);
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, 66 + i * 36);
  });

  const cx = w / 2;
  const cy = h * 0.52;

  if (space.type === 'railroad') {
    // Classic stylized train silhouette
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(cx - 72, cy - 45, 144, 78, 16);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(cx - 50, cy - 26, 40, 26);
    ctx.fillRect(cx + 10, cy - 26, 40, 26);
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, cy + 16, 12, 0, Math.PI * 2);
    ctx.fill();
    // Tracks
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 80, cy + 54);
    ctx.lineTo(cx + 80, cy + 54);
    ctx.stroke();
    // Price
    ctx.fillStyle = INK;
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${space.price} €`, cx, h - 72);
  } else if (space.type === 'utility') {
    const isElectric = space.index === 12;
    ctx.fillStyle = isElectric ? '#F59E0B' : '#0284C7';
    ctx.beginPath();
    ctx.arc(cx, cy - 10, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 68px sans-serif';
    ctx.fillText(isElectric ? '⚡' : '💧', cx, cy - 6);

    ctx.fillStyle = INK;
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${space.price} €`, cx, h - 72);
  } else if (space.type === 'chance') {
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.arc(cx, cy + 10, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FDBA74';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = '#FFF7ED';
    ctx.font = '800 130px "Cinzel", serif';
    ctx.fillText('?', cx, cy + 18);
  } else if (space.type === 'chest') {
    ctx.fillStyle = '#0369A1';
    ctx.beginPath();
    ctx.roundRect(cx - 76, cy - 42, 152, 102, 18);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(cx - 76, cy - 4, 152, 16);
    ctx.beginPath();
    ctx.roundRect(cx - 18, cy - 16, 36, 38, 8);
    ctx.fill();
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CAISSE', cx, cy - 58);
  } else if (space.type === 'tax') {
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF2F2';
    ctx.font = '800 58px sans-serif';
    ctx.fillText(space.index === 4 ? '🏛️' : '💎', cx, cy + 4);

    ctx.fillStyle = '#991B1B';
    ctx.font = '800 40px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`PAYEZ ${space.taxAmount} €`, cx, h - 72);
  }
}

function drawCorner(ctx: CanvasRenderingContext2D, space: BoardSpace, w: number, h: number): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (space.type === 'go') {
    // Diagonal festive GO corner
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#DC2626';
    ctx.font = '800 88px "Cinzel", serif';
    ctx.fillText('DÉPART', 0, -24);
    ctx.fillStyle = INK;
    ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('RECEVEZ 200 €', 0, 52);
    ctx.restore();

    // Red directional arrow along bottom pointing left
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(w - 65, h - 68);
    ctx.lineTo(130, h - 68);
    ctx.lineTo(130, h - 95);
    ctx.lineTo(65, h - 56);
    ctx.lineTo(130, h - 18);
    ctx.lineTo(130, h - 44);
    ctx.lineTo(w - 65, h - 44);
    ctx.closePath();
    ctx.fill();
  } else if (space.type === 'jail') {
    // Orange jail cell in upper-right quadrant
    const cellX = 165;
    const cellY = 12;
    const cellSize = w - cellX - 12;
    ctx.fillStyle = '#EA580C';
    ctx.fillRect(cellX, cellY, cellSize, cellSize);
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 8;
    ctx.strokeRect(cellX, cellY, cellSize, cellSize);

    // Prison bars inside cell
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 10;
    for (let i = 1; i <= 5; i++) {
      const bx = cellX + (cellSize / 6) * i;
      ctx.beginPath();
      ctx.moveTo(bx, cellY + 24);
      ctx.lineTo(bx, cellY + cellSize - 24);
      ctx.stroke();
    }

    ctx.fillStyle = '#FFF7ED';
    ctx.font = '800 44px "Cinzel", serif';
    ctx.fillText('PRISON', cellX + cellSize / 2, cellY + cellSize / 2);

    // Simple visite text
    ctx.fillStyle = INK;
    ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('SIMPLE', w * 0.56, h - 70);
    ctx.save();
    ctx.translate(82, h * 0.44);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('VISITE', 0, 0);
    ctx.restore();
  } else if (space.type === 'freeparking') {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((3 * Math.PI) / 4);
    ctx.fillStyle = '#DC2626';
    ctx.font = '800 46px "Cinzel", serif';
    ctx.fillText('PARC', 0, -90);
    ctx.font = '800 92px sans-serif';
    ctx.fillText('🅿️', 0, 4);
    ctx.fillStyle = '#15803D';
    ctx.font = '800 42px "Cinzel", serif';
    ctx.fillText('GRATUIT', 0, 96);
    ctx.restore();
  } else if (space.type === 'gotojail') {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-3 * Math.PI) / 4);
    ctx.fillStyle = '#1E3A8A';
    ctx.font = '800 44px "Cinzel", serif';
    ctx.fillText('ALLEZ EN', 0, -96);
    ctx.font = '800 96px sans-serif';
    ctx.fillText('🚔', 0, 6);
    ctx.fillStyle = '#DC2626';
    ctx.font = '800 46px "Cinzel", serif';
    ctx.fillText('PRISON', 0, 102);
    ctx.restore();
  }
}

export function createCenterBoardTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Luxurious sage-emerald vintage felt center
  const rad = ctx.createRadialGradient(size / 2, size / 2, 80, size / 2, size / 2, size * 0.72);
  rad.addColorStop(0, '#D7E7D4');
  rad.addColorStop(0.7, '#C2DAC0');
  rad.addColorStop(1, '#AFCBB0');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Subtle decorative inner double border
  ctx.strokeStyle = 'rgba(22, 54, 38, 0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, size - 48, size - 48);
  ctx.strokeStyle = 'rgba(180, 138, 52, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, size - 76, size - 76);

  // Caisse de Communauté deck outline (top-left)
  ctx.save();
  ctx.translate(270, 270);
  ctx.rotate(-Math.PI / 4);
  ctx.strokeStyle = '#0369A1';
  ctx.lineWidth = 5;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(-140, -90, 280, 180);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(3, 105, 161, 0.14)';
  ctx.fillRect(-135, -85, 270, 170);
  ctx.fillStyle = '#0C4A6E';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CAISSE DE', 0, -16);
  ctx.fillText('COMMUNAUTÉ', 0, 16);
  ctx.restore();

  // Chance deck outline (bottom-right)
  ctx.save();
  ctx.translate(size - 270, size - 270);
  ctx.rotate(-Math.PI / 4);
  ctx.strokeStyle = '#C2410C';
  ctx.lineWidth = 5;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(-140, -90, 280, 180);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(234, 88, 12, 0.14)';
  ctx.fillRect(-135, -85, 270, 170);
  ctx.fillStyle = '#9A3412';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 32px "Cinzel", serif';
  ctx.fillText('CHANCE', 0, 0);
  ctx.restore();

  // Grand diagonal MONOPOLE 3D ribbon emblem
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-Math.PI / 4);

  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.roundRect(-320, -78, 640, 168, 22);
  ctx.fill();

  // Crimson banner
  const bannerGrad = ctx.createLinearGradient(-320, -86, 320, 82);
  bannerGrad.addColorStop(0, '#B91C1C');
  bannerGrad.addColorStop(0.5, '#DC2626');
  bannerGrad.addColorStop(1, '#991B1B');
  ctx.fillStyle = bannerGrad;
  ctx.beginPath();
  ctx.roundRect(-326, -86, 652, 168, 20);
  ctx.fill();

  // Gold double trim
  ctx.strokeStyle = '#F5C451';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(-314, -74, 628, 144, 14);
  ctx.stroke();

  // Emblem title
  ctx.fillStyle = '#FFFDF7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 80px "Cinzel", serif';
  ctx.fillText('MONOPOLE', 0, -8);

  ctx.fillStyle = '#FDE68A';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ÉDITION PARIS • 3D MULTIJOUEUR', 0, 48);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createDiceFaceTexture(value: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Ivory glossy die face
  const grad = ctx.createRadialGradient(size * 0.42, size * 0.42, 12, size / 2, size / 2, size * 0.72);
  grad.addColorStop(0, '#FFFDF9');
  grad.addColorStop(1, '#E7DEC8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle rounded inner bevel
  ctx.strokeStyle = 'rgba(180, 150, 90, 0.35)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(14, 14, size - 28, size - 28, 36);
  ctx.stroke();

  const pipPositions: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [
      [0.28, 0.28],
      [0.72, 0.72],
    ],
    3: [
      [0.28, 0.28],
      [0.5, 0.5],
      [0.72, 0.72],
    ],
    4: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    5: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.5, 0.5],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    6: [
      [0.28, 0.25],
      [0.72, 0.25],
      [0.28, 0.5],
      [0.72, 0.5],
      [0.28, 0.75],
      [0.72, 0.75],
    ],
  };

  const radius = value === 1 ? 28 : 22;
  const fill = value === 1 ? '#B91C1C' : '#1E293B';

  for (const [nx, ny] of pipPositions[value] ?? []) {
    const x = nx * size;
    const y = ny * size;
    // Recessed highlight
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createCardDeckTexture(deck: 'chance' | 'chest'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 240;
  const ctx = canvas.getContext('2d')!;

  const isChance = deck === 'chance';
  ctx.fillStyle = isChance ? '#EA580C' : '#0284C7';
  ctx.fillRect(0, 0, 384, 240);

  ctx.strokeStyle = isChance ? '#FED7AA' : '#BAE6FD';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 356, 212);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = isChance ? '800 54px "Cinzel", serif' : '800 32px "Cinzel", serif';
  if (isChance) {
    ctx.fillText('CHANCE', 192, 100);
    ctx.font = '800 56px serif';
    ctx.fillText('?', 192, 168);
  } else {
    ctx.fillText('CAISSE DE', 192, 92);
    ctx.fillText('COMMUNAUTÉ', 192, 140);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
