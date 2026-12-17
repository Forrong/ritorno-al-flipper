import * as THREE from 'three';
import {
  BUMPER_POSITIONS,
  DELOREAN_BAY,
  FLUX_RAMP_ENTRY,
  PLAYFIELD_BOTTOM,
  PLAYFIELD_LEFT,
  PLAYFIELD_RIGHT_OUTER,
  PLAYFIELD_TOP,
  ROLLOVER_POSITIONS,
  SHOOTER_DIVIDER_X,
  TABLE_WIDTH,
} from './constants';
import { TimeEra } from './types';

function worldToCanvas(x: number, z: number, width: number, height: number): { cx: number; cy: number } {
  const u = (x - PLAYFIELD_LEFT) / TABLE_WIDTH;
  const v = (z - PLAYFIELD_TOP) / (PLAYFIELD_BOTTOM - PLAYFIELD_TOP);
  return {
    cx: u * width,
    cy: v * height,
  };
}

export function createPlayfieldTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base midnight gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070a1c');
  bg.addColorStop(0.35, '#0b102c');
  bg.addColorStop(0.7, '#0f1333');
  bg.addColorStop(1, '#090b1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Retro 80s synthwave grid
  ctx.save();
  ctx.strokeStyle = 'rgba(44, 230, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let gx = 0; gx <= w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy <= h; gy += 64) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Radial glow under Flux Capacitor / Center 88 MPH hub
  const centerHub = worldToCanvas(-0.45, 1.4, w, h);
  const hubGlow = ctx.createRadialGradient(centerHub.cx, centerHub.cy, 20, centerHub.cx, centerHub.cy, 380);
  hubGlow.addColorStop(0, 'rgba(44, 230, 255, 0.25)');
  hubGlow.addColorStop(0.45, 'rgba(255, 102, 0, 0.12)');
  hubGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hubGlow;
  ctx.fillRect(0, 0, w, h);

  // Fiery DeLorean tire tracks blazing from lower playfield toward DeLorean Bay & Flux Ramp!
  const drawFlameTrack = (offsetX: number) => {
    const start = worldToCanvas(-0.7 + offsetX, 6.4, w, h);
    const ctrl = worldToCanvas(-1.4 + offsetX, 2.2, w, h);
    const end = worldToCanvas(DELOREAN_BAY.x + offsetX * 0.8, DELOREAN_BAY.z + 1.2, w, h);

    // Outer orange blaze
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 88, 12, 0.55)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ff5500';
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.moveTo(start.cx, start.cy);
    ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, end.cx, end.cy);
    ctx.stroke();

    // Inner bright yellow-white core
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.85)';
    ctx.lineWidth = 9;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(start.cx, start.cy);
    ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, end.cx, end.cy);
    ctx.stroke();
    ctx.restore();
  };
  drawFlameTrack(-0.32);
  drawFlameTrack(0.32);

  // Center 88 MPH Speedometer Artwork
  ctx.save();
  ctx.translate(centerHub.cx, centerHub.cy);
  ctx.strokeStyle = '#ff6a00';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 148, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();

  ctx.strokeStyle = '#2ce6ff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 126, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();

  // Speedometer ticks
  for (let i = 0; i <= 16; i++) {
    const ang = Math.PI * 0.8 + (i / 16) * (Math.PI * 1.4);
    const r1 = 112;
    const r2 = i % 4 === 0 ? 136 : 124;
    ctx.strokeStyle = i >= 13 ? '#ff3b1f' : '#9eeeff';
    ctx.lineWidth = i % 4 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
    ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffe066';
  ctx.font = '900 54px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('88 MPH', 0, -10);

  ctx.fillStyle = '#2ce6ff';
  ctx.font = '700 22px Chakra Petch, sans-serif';
  ctx.fillText('FLUSSO CANALIZZATORE', 0, 38);

  ctx.fillStyle = '#ff7b29';
  ctx.font = '800 18px JetBrains Mono, monospace';
  ctx.fillText('1.21 GIGAWATT', 0, 74);
  ctx.restore();

  // Ramp entry directional chevrons
  const rampPt = worldToCanvas(FLUX_RAMP_ENTRY.x, FLUX_RAMP_ENTRY.z + 1.3, w, h);
  ctx.save();
  ctx.translate(rampPt.cx, rampPt.cy);
  ctx.rotate(-0.18);
  for (let i = 0; i < 3; i++) {
    const yOff = -i * 38;
    ctx.strokeStyle = i === 2 ? '#2ce6ff' : '#ff9900';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-36, yOff + 18);
    ctx.lineTo(0, yOff);
    ctx.lineTo(36, yOff + 18);
    ctx.stroke();
  }
  ctx.fillStyle = '#2ce6ff';
  ctx.font = '800 19px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RAMPA FLUX', 0, 52);
  ctx.restore();

  // DeLorean Lock Scoop ring
  const scoopPt = worldToCanvas(DELOREAN_BAY.scoopX, DELOREAN_BAY.scoopZ, w, h);
  ctx.save();
  ctx.translate(scoopPt.cx, scoopPt.cy);
  ctx.strokeStyle = '#39ff7a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(57, 255, 122, 0.25)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 16px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SALTO', 0, 56);
  ctx.restore();

  // Bumper base circles
  BUMPER_POSITIONS.forEach((b) => {
    const bp = worldToCanvas(b.x, b.z, w, h);
    ctx.save();
    ctx.translate(bp.cx, bp.cy);
    ctx.strokeStyle = '#ff6a00';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // Top Rollover labels ("8 8 M P")
  ROLLOVER_POSITIONS.forEach((r) => {
    const rp = worldToCanvas(r.x, r.z + 0.55, w, h);
    ctx.save();
    ctx.fillStyle = '#ffe066';
    ctx.font = '900 26px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.label, rp.cx, rp.cy);
    ctx.restore();
  });

  // Shooter Lane chevrons & Italian label
  const shooterX = worldToCanvas((SHOOTER_DIVIDER_X + PLAYFIELD_RIGHT_OUTER) * 0.5, 0, w, h).cx;
  ctx.save();
  for (let zVal = 5.5; zVal >= -3.5; zVal -= 1.8) {
    const sp = worldToCanvas(0, zVal, w, h);
    ctx.strokeStyle = 'rgba(255, 184, 0, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(shooterX - 18, sp.cy + 14);
    ctx.lineTo(shooterX, sp.cy - 6);
    ctx.lineTo(shooterX + 18, sp.cy + 14);
    ctx.stroke();
  }
  ctx.translate(shooterX, h * 0.72);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffb800';
  ctx.font = '800 20px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LANCIO 88 MPH', 0, 0);
  ctx.restore();

  // Left Outlane Kickback label ("SALVA PALLA")
  const kickPt = worldToCanvas(-4.88, 6.2, w, h);
  ctx.save();
  ctx.translate(kickPt.cx, kickPt.cy);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#2ce6ff';
  ctx.font = '800 17px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SALVA PALLA', 0, 0);
  ctx.restore();

  // Lower Apron "OUTATIME" emblem
  const apronPt = worldToCanvas(-0.45, 9.25, w, h);
  ctx.save();
  ctx.fillStyle = '#111833';
  ctx.fillRect(apronPt.cx - 190, apronPt.cy - 36, 380, 72);
  ctx.strokeStyle = '#ff6a00';
  ctx.lineWidth = 4;
  ctx.strokeRect(apronPt.cx - 190, apronPt.cy - 36, 380, 72);
  ctx.fillStyle = '#ff6a00';
  ctx.font = '900 28px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RITORNO AL FLIPPER', apronPt.cx, apronPt.cy);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createBrushedSteelRoughnessTexture(): THREE.DataTexture {
  const w = 256;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const streak = 55 + Math.floor(Math.random() * 45);
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const micro = streak + Math.floor((Math.random() - 0.5) * 20);
      const val = Math.max(25, Math.min(130, micro));
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

export function createOutatimePlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2efe4';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#1b3d82';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 236);

  // Sunset stripe
  const sun = ctx.createLinearGradient(0, 20, 0, 80);
  sun.addColorStop(0, '#ff8800');
  sun.addColorStop(1, '#ffcc33');
  ctx.fillStyle = sun;
  ctx.fillRect(24, 22, 464, 52);

  ctx.fillStyle = '#cc2211';
  ctx.font = 'italic 900 32px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('CALIFORNIA', 256, 62);

  ctx.fillStyle = '#143370';
  ctx.font = '900 84px JetBrains Mono, monospace';
  ctx.fillText('OUTATIME', 256, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createClockDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f9f2dc';
  ctx.beginPath();
  ctx.arc(256, 256, 248, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2b2418';
  ctx.lineWidth = 18;
  ctx.stroke();

  // Roman numerals
  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#1e1912';
  ctx.font = '700 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  romans.forEach((r, idx) => {
    const a = (idx / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(r, 256 + Math.cos(a) * 188, 256 + Math.sin(a) * 188);
  });

  // Hands frozen at 10:04!
  const drawHand = (angleRad: number, len: number, width: number) => {
    ctx.save();
    ctx.translate(256, 256);
    ctx.rotate(angleRad);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(0, -len);
    ctx.stroke();
    ctx.restore();
  };

  // 10:04 -> hour ~ -58 deg, minute ~ +24 deg
  drawHand((-58 * Math.PI) / 180, 120, 14);
  drawHand((24 * Math.PI) / 180, 175, 9);

  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(256, 256, 16, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface BackboxScreenController {
  texture: THREE.CanvasTexture;
  update: (score: number, mph: number, era: TimeEra, destEra: TimeEra, timeTravel: boolean) => void;
}

export function createBackboxScreen(maxAnisotropy: number): BackboxScreenController {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  let lastKey = '';

  const update = (
    score: number,
    mph: number,
    era: TimeEra,
    destEra: TimeEra,
    timeTravel: boolean,
  ) => {
    const key = `${score}|${Math.floor(mph)}|${era}|${destEra}|${timeTravel}`;
    if (key === lastKey) return;
    lastKey = key;

    // Dark brushed aluminum backbox panel
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#0a0f24');
    grad.addColorStop(1, '#12182b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    // Header Title Marquee
    ctx.save();
    ctx.fillStyle = timeTravel ? '#2ce6ff' : '#ff6a00';
    ctx.font = 'italic 900 58px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = timeTravel ? '#2ce6ff' : '#ff5500';
    ctx.shadowBlur = 18;
    ctx.fillText('RITORNO AL FLIPPER', 512, 74);
    ctx.restore();

    const drawCircuitRow = (
      y: number,
      label: string,
      value: string,
      ledColor: string,
    ) => {
      ctx.fillStyle = '#07090f';
      ctx.fillRect(72, y, 880, 96);
      ctx.strokeStyle = '#394158';
      ctx.lineWidth = 4;
      ctx.strokeRect(72, y, 880, 96);

      ctx.fillStyle = '#9aa7c7';
      ctx.font = '700 20px Chakra Petch, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, 96, y + 32);

      ctx.save();
      ctx.fillStyle = ledColor;
      ctx.shadowColor = ledColor;
      ctx.shadowBlur = 12;
      ctx.font = '800 50px JetBrains Mono, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(value, 926, y + 72);
      ctx.restore();
    };

    const destMap: Record<TimeEra, string> = {
      '1985': 'OTT 26 1985',
      '1955': 'NOV 05 1955',
      '2015': 'OTT 21 2015',
      '1885': 'SET 02 1885',
    };

    drawCircuitRow(112, 'DESTINAZIONE TEMPORALE', destMap[destEra], '#ff4b2b');
    drawCircuitRow(232, 'EPOCA ATTUALE  ·  VELOCITÀ', `${era}   ${String(Math.floor(mph)).padStart(2, '0')} MPH`, '#39ff7a');
    drawCircuitRow(352, 'PUNTEGGIO FLUSSO', score.toLocaleString('it-IT').padStart(9, '0'), '#ffb800');

    texture.needsUpdate = true;
  };

  update(0, 0, '1985', '1955', false);
  return { texture, update };
}
