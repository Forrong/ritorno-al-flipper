import {
  BALL_RADIUS,
  BUMPER_POSITIONS,
  DELOREAN_BAY,
  ERA_SEQUENCE,
  FLUX_RAMP_ENTRY,
  GRAVITY_Z,
  LEFT_FLIPPER,
  PLAYFIELD_BOTTOM,
  PLAYFIELD_LEFT,
  PLAYFIELD_RIGHT_OUTER,
  RIGHT_FLIPPER,
  ROLLOVER_POSITIONS,
  SHOOTER_DIVIDER_X,
  SPINNER_POS,
} from './constants';
import {
  CameraPreset,
  GamePhase,
  HudSnapshot,
  ParticleBurstEvent,
  PhysicsVisualState,
  SoundEventType,
  TimeEra,
} from './types';

interface Ball {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  layer: number; // 0 = playfield, 1 = elevated Flux Ramp
  rampProgress: number; // 0..1 along ramp spline
  rampSpeed: number;
  inShooterLane: boolean;
  isFluxCharged: boolean;
  lastSpinnerSide: number;
  rolloverCooldown: number;
  scoopCooldown: number;
}

interface WallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  restitution: number;
  isSlingshot?: 'left' | 'right';
  isOneWayGate?: boolean;
  gateAllowDirX?: number; // allow if vx * gateAllowDirX > 0
}

interface DropTarget {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  bank: 'left' | 'right';
  index: number;
  isDown: boolean;
}

export interface PhysicsCallbacks {
  onSound: (event: SoundEventType, intensity?: number) => void;
  onBurst: (burst: ParticleBurstEvent) => void;
}

// Ramp spline waypoints (x, y, z) from Flux Ramp entrance -> over DeLorean/ClockTower -> left habitrail to left inlane
export const RAMP_WAYPOINTS: Array<[number, number, number]> = [
  [-1.55, 0.27, -0.65],
  [-1.65, 0.85, -2.20],
  [-1.85, 1.38, -4.10],
  [-1.30, 1.55, -6.20],
  [0.20, 1.52, -7.15],
  [-1.80, 1.38, -7.85],
  [-4.15, 1.15, -6.40],
  [-4.75, 0.85, -3.50],
  [-4.25, 0.58, 0.80],
  [-3.95, 0.35, 4.20],
  [-3.90, 0.27, 5.30],
];

export function sampleRampSpline(t: number): { x: number; y: number; z: number; tx: number; tz: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const segCount = RAMP_WAYPOINTS.length - 1;
  const scaled = clamped * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;

  const p0 = RAMP_WAYPOINTS[Math.max(0, idx - 1)];
  const p1 = RAMP_WAYPOINTS[idx];
  const p2 = RAMP_WAYPOINTS[idx + 1];
  const p3 = RAMP_WAYPOINTS[Math.min(segCount, idx + 2)];

  // Catmull-Rom interpolation
  const t2 = localT * localT;
  const t3 = t2 * localT;
  const interp = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * localT +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);

  const x = interp(p0[0], p1[0], p2[0], p3[0]);
  const y = interp(p0[1], p1[1], p2[1], p3[1]);
  const z = interp(p0[2], p1[2], p2[2], p3[2]);

  const tx = p2[0] - p1[0];
  const tz = p2[2] - p1[2];
  const len = Math.hypot(tx, tz) || 1;

  return { x, y, z, tx: tx / len, tz: tz / len };
}

export class PinballPhysics {
  private callbacks: PhysicsCallbacks;
  private walls: WallSegment[] = [];
  private dropTargets: DropTarget[] = [];

  private balls: Ball[] = [];
  private nextBallId = 1;

  private phase: GamePhase = 'title';
  private score = 0;
  private highScore = 121000;
  private ballNumber = 1;
  private readonly totalBalls = 3;
  private multiplier = 1;
  private fluxMomentum = 0; // 0..88 MPH base charge
  private displayMph = 0;
  private maxMphReached = 0;
  private gigawatts = 0; // 0..1.21
  private eraIndex = 0;
  private timeJumpsCompleted = 0;

  private fluxLetters: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private rolloverLit: [boolean, boolean, boolean, boolean] = [false, false, false, false];

  private leftFlipperHeld = false;
  private rightFlipperHeld = false;
  private leftFlipperAngle = LEFT_FLIPPER.restAngle;
  private rightFlipperAngle = RIGHT_FLIPPER.restAngle;
  private leftFlipperOmega = 0;
  private rightFlipperOmega = 0;

  private plungerHeld = false;
  private plungerCompression = 0; // 0..1

  private bumperPopTimers: [number, number, number] = [0, 0, 0];
  private slingFlashTimers: [number, number] = [0, 0];
  private spinnerAngle = 0;
  private spinnerSpeed = 0;
  private deloreanPulse = 0;

  private timeTravelActive = false;
  private timeTravelTimer = 0;
  private hoverModeActive = false;
  private ballSaveTimer = 0;
  private kickbackActive = true;

  private leftBankResetTimer = 0;
  private rightBankResetTimer = 0;

  private tiltMeter = 0;
  private tiltWarnings = 0;
  private isTilted = false;
  private nudgeOffset = { x: 0, z: 0 };
  private nudgeVel = { x: 0, z: 0 };
  private tableShake = 0;

  private calloutText: string | null = null;
  private calloutColor = '#2ce6ff';
  private calloutTimer = 0;
  private calloutId = 0;

  private cameraPreset: CameraPreset = 'arcade';
  private muted = false;
  private musicEnabled = true;

  private skillShotAvailable = false;

  constructor(callbacks: PhysicsCallbacks) {
    this.callbacks = callbacks;
    try {
      const saved = window.localStorage.getItem('ritorno_flipper_highscore');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          this.highScore = parsed;
        }
      }
    } catch {
      // ignore storage errors
    }

    this.buildTableGeometry();
    this.spawnAttractBall();
  }

  private buildTableGeometry(): void {
    const walls: WallSegment[] = [];

    // 1. Top Elliptical Arch: x = 5.35 * cos(t), z = -5.0 - 4.90 * sin(t), t in [0..PI]
    const archSteps = 28;
    for (let i = 0; i < archSteps; i++) {
      const t1 = (i / archSteps) * Math.PI;
      const t2 = ((i + 1) / archSteps) * Math.PI;
      walls.push({
        x1: 5.35 * Math.cos(t1),
        z1: -5.0 - 4.9 * Math.sin(t1),
        x2: 5.35 * Math.cos(t2),
        z2: -5.0 - 4.9 * Math.sin(t2),
        restitution: 0.55,
      });
    }

    // 2. Outer Side Walls & Shooter Lane
    // Left outer wall
    walls.push({ x1: PLAYFIELD_LEFT, z1: -5.0, x2: PLAYFIELD_LEFT, z2: 6.65, restitution: 0.55 });
    // Right outer wall (shooter lane right side)
    walls.push({ x1: PLAYFIELD_RIGHT_OUTER, z1: -5.0, x2: PLAYFIELD_RIGHT_OUTER, z2: 9.6, restitution: 0.55 });
    // Shooter lane bottom floor
    walls.push({ x1: SHOOTER_DIVIDER_X, z1: 9.6, x2: PLAYFIELD_RIGHT_OUTER, z2: 9.6, restitution: 0.25 });
    // Shooter inner divider wall
    walls.push({ x1: SHOOTER_DIVIDER_X, z1: -5.3, x2: SHOOTER_DIVIDER_X, z2: 9.6, restitution: 0.55 });

    // One-way gate at top of shooter lane (allows vx < 0 to exit shooter lane, blocks vx > 0 re-entry)
    walls.push({
      x1: SHOOTER_DIVIDER_X,
      z1: -7.75,
      x2: SHOOTER_DIVIDER_X,
      z2: -5.3,
      restitution: 0.6,
      isOneWayGate: true,
      gateAllowDirX: -1,
    });

    // 3. Lower Apron Drain Walls
    walls.push({ x1: PLAYFIELD_LEFT, z1: 6.65, x2: -1.35, z2: 9.85, restitution: 0.45 });
    walls.push({ x1: SHOOTER_DIVIDER_X, z1: 6.65, x2: 0.45, z2: 9.85, restitution: 0.45 });

    // 4. Left & Right Inlane Dividers (guiding smoothly to flipper pivots)
    // Left inlane divider
    walls.push({ x1: -4.40, z1: 3.45, x2: -4.40, z2: 6.05, restitution: 0.55 });
    walls.push({ x1: -4.40, z1: 6.05, x2: LEFT_FLIPPER.pivotX, z2: LEFT_FLIPPER.pivotZ, restitution: 0.5 });

    // Right inlane divider
    walls.push({ x1: 3.50, z1: 3.45, x2: 3.50, z2: 6.05, restitution: 0.55 });
    walls.push({ x1: 3.50, z1: 6.05, x2: RIGHT_FLIPPER.pivotX, z2: RIGHT_FLIPPER.pivotZ, restitution: 0.5 });

    // 5. Left Slingshot Triangle (-3.45, 3.6) -> (-3.45, 5.7) -> (-2.35, 6.35)
    walls.push({ x1: -3.45, z1: 3.6, x2: -3.45, z2: 5.7, restitution: 0.6 });
    walls.push({ x1: -3.45, z1: 5.7, x2: -2.35, z2: 6.35, restitution: 0.6 });
    walls.push({
      x1: -3.45,
      z1: 3.6,
      x2: -2.35,
      z2: 6.35,
      restitution: 1.15,
      isSlingshot: 'left',
    });

    // 6. Right Slingshot Triangle (2.55, 3.6) -> (2.55, 5.7) -> (1.45, 6.35)
    walls.push({ x1: 2.55, z1: 3.6, x2: 2.55, z2: 5.7, restitution: 0.6 });
    walls.push({ x1: 2.55, z1: 5.7, x2: 1.45, z2: 6.35, restitution: 0.6 });
    walls.push({
      x1: 2.55,
      z1: 3.6,
      x2: 1.45,
      z2: 6.35,
      restitution: 1.15,
      isSlingshot: 'right',
    });

    // 7. Upper Rollover Lane Dividers (between 8-8-M-P lanes)
    [-1.25, -0.45, 0.35].forEach((rx) => {
      walls.push({ x1: rx, z1: -8.45, x2: rx, z2: -7.15, restitution: 0.6 });
    });

    // 8. DeLorean DMC-12 Bay physical chassis deflector walls (protects model while guiding toward Scoop & Orbit)
    // Back/top shield behind DeLorean so ball cleanly orbits around it
    walls.push({ x1: -3.85, z1: -4.45, x2: -2.10, z2: -5.15, restitution: 0.72 });
    walls.push({ x1: -3.85, z1: -4.45, x2: -4.05, z2: -2.45, restitution: 0.72 });
    walls.push({ x1: -2.10, z1: -5.15, x2: -1.75, z2: -3.15, restitution: 0.72 });

    // 9. Flux Ramp Entrance Guide Rails (funneling shots into [-1.55, -0.65])
    walls.push({ x1: -2.12, z1: -0.25, x2: -2.02, z2: -1.10, restitution: 0.6 });
    walls.push({ x1: -0.98, z1: -0.25, x2: -1.08, z2: -1.10, restitution: 0.6 });

    // 10. Left Orbit / Spinner Guide Rail
    walls.push({ x1: -4.05, z1: -2.45, x2: -4.05, z2: -0.65, restitution: 0.6 });

    // 11. Right Mid-Orbit Guide Post
    walls.push({ x1: 3.45, z1: -2.6, x2: 3.65, z2: -0.2, restitution: 0.6 });

    this.walls = walls;

    // Drop Targets: 3-bank Left ("1-2-1") and 3-bank Right ("G-W-T")
    this.dropTargets = [
      // Left bank angled along mid-left wall
      { x1: -5.05, z1: 0.25, x2: -4.85, z2: 0.85, bank: 'left', index: 0, isDown: false },
      { x1: -4.85, z1: 0.95, x2: -4.65, z2: 1.55, bank: 'left', index: 1, isDown: false },
      { x1: -4.65, z1: 1.65, x2: -4.45, z2: 2.25, bank: 'left', index: 2, isDown: false },
      // Right bank angled along mid-right wall
      { x1: 4.15, z1: 0.25, x2: 3.95, z2: 0.85, bank: 'right', index: 0, isDown: false },
      { x1: 3.95, z1: 0.95, x2: 3.75, z2: 1.55, bank: 'right', index: 1, isDown: false },
      { x1: 3.75, z1: 1.65, x2: 3.55, z2: 2.25, bank: 'right', index: 2, isDown: false },
    ];
  }

  private spawnAttractBall(): void {
    this.balls = [
      {
        id: this.nextBallId++,
        x: 4.9,
        y: BALL_RADIUS,
        z: 8.6,
        vx: 0,
        vz: 0,
        layer: 0,
        rampProgress: 0,
        rampSpeed: 0,
        inShooterLane: true,
        isFluxCharged: false,
        lastSpinnerSide: 1,
        rolloverCooldown: 0,
        scoopCooldown: 0,
      },
    ];
  }

  public startNewGame(): void {
    this.phase = 'playing';
    this.score = 0;
    this.ballNumber = 1;
    this.multiplier = 1;
    this.fluxMomentum = 0;
    this.displayMph = 0;
    this.maxMphReached = 0;
    this.gigawatts = 0;
    this.eraIndex = 0;
    this.timeJumpsCompleted = 0;
    this.fluxLetters = [false, false, false, false];
    this.rolloverLit = [false, false, false, false];
    this.timeTravelActive = false;
    this.timeTravelTimer = 0;
    this.hoverModeActive = false;
    this.ballSaveTimer = 0;
    this.kickbackActive = true;
    this.isTilted = false;
    this.tiltWarnings = 0;
    this.tiltMeter = 0;
    this.dropTargets.forEach((t) => (t.isDown = false));
    this.callbacks.onSound('delorean_charge');
    this.triggerCallout('PALLA 1 · PRONTO AL LANCIO!', '#2ce6ff', 2.4);
    this.spawnBallInShooter();
  }

  private spawnBallInShooter(): void {
    this.skillShotAvailable = true;
    this.isTilted = false;
    this.tiltWarnings = 0;
    this.tiltMeter = 0;
    this.balls = [
      {
        id: this.nextBallId++,
        x: 4.9,
        y: BALL_RADIUS,
        z: 8.6,
        vx: 0,
        vz: 0,
        layer: 0,
        rampProgress: 0,
        rampSpeed: 0,
        inShooterLane: true,
        isFluxCharged: false,
        lastSpinnerSide: 1,
        rolloverCooldown: 0,
        scoopCooldown: 0,
      },
    ];
  }

  public setLeftFlipper(held: boolean): void {
    if (this.phase !== 'playing' || this.isTilted) {
      this.leftFlipperHeld = false;
      return;
    }
    if (held && !this.leftFlipperHeld) {
      this.callbacks.onSound('flipper_up');
      this.rotateRollovers(-1);
    } else if (!held && this.leftFlipperHeld) {
      this.callbacks.onSound('flipper_down');
    }
    this.leftFlipperHeld = held;
  }

  public setRightFlipper(held: boolean): void {
    if (this.phase !== 'playing' || this.isTilted) {
      this.rightFlipperHeld = false;
      return;
    }
    if (held && !this.rightFlipperHeld) {
      this.callbacks.onSound('flipper_up');
      this.rotateRollovers(1);
    } else if (!held && this.rightFlipperHeld) {
      this.callbacks.onSound('flipper_down');
    }
    this.rightFlipperHeld = held;
  }

  public setPlungerHeld(held: boolean): void {
    if (this.phase !== 'playing') return;
    if (held && !this.plungerHeld) {
      const hasBallInLane = this.balls.some((b) => b.inShooterLane);
      if (hasBallInLane) {
        this.callbacks.onSound('plunger_pull');
      }
    }
    if (!held && this.plungerHeld) {
      this.releasePlunger();
    }
    this.plungerHeld = held;
  }

  public releasePlunger(): void {
    if (this.phase !== 'playing') return;
    const charge = Math.max(0.22, this.plungerCompression);
    let launchedAny = false;
    for (const ball of this.balls) {
      if (ball.inShooterLane && ball.z > 6.8) {
        // Spring Hooke's law launch velocity calibrated to clear the upper arch smoothly
        const launchSpeed = 23.5 + charge * 15.5 + (Math.random() - 0.5) * 0.8;
        ball.vz = -launchSpeed;
        ball.vx = -0.15;
        launchedAny = true;
      }
    }
    if (launchedAny) {
      this.callbacks.onSound('plunger_release', charge);
      this.ballSaveTimer = Math.max(this.ballSaveTimer, 10.0);
      this.tableShake = Math.max(this.tableShake, 0.12 * charge);
    }
    this.plungerCompression = 0;
  }

  public nudge(dirX: number, dirZ: number): void {
    if (this.phase !== 'playing' || this.isTilted) return;
    // Apply mechanical cabinet nudge impulse to active balls
    this.nudgeVel.x += dirX * 3.5;
    this.nudgeVel.z += dirZ * 3.5;
    this.tableShake = Math.max(this.tableShake, 0.28);

    for (const ball of this.balls) {
      if (ball.layer === 0 && !ball.inShooterLane) {
        ball.vx += dirX * 2.2;
        ball.vz += dirZ * 1.8;
      }
    }

    this.tiltMeter += 1.0;
    if (this.tiltMeter > 2.4) {
      this.tiltWarnings++;
      if (this.tiltWarnings >= 2) {
        this.isTilted = true;
        this.leftFlipperHeld = false;
        this.rightFlipperHeld = false;
        this.callbacks.onSound('tilt');
        this.triggerCallout('TILT! CIRCUITI BLOCCATI', '#ff4b2b', 3.0);
      } else {
        this.callbacks.onSound('wall', 1.0);
        this.triggerCallout('ATTENZIONE: URTO RILEVATO!', '#ffb800', 1.5);
      }
    } else {
      this.callbacks.onSound('wall', 0.6);
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.leftFlipperHeld = false;
      this.rightFlipperHeld = false;
      this.plungerHeld = false;
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  public cycleCameraPreset(): CameraPreset {
    const order: CameraPreset[] = ['arcade', 'dynamic', 'closeup', 'clocktower'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.cameraPreset = next;
    return next;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
  }

  private rotateRollovers(dir: number): void {
    if (dir > 0) {
      const last = this.rolloverLit[3];
      this.rolloverLit = [last, this.rolloverLit[0], this.rolloverLit[1], this.rolloverLit[2]];
    } else {
      const first = this.rolloverLit[0];
      this.rolloverLit = [this.rolloverLit[1], this.rolloverLit[2], this.rolloverLit[3], first];
    }
  }

  private addScore(points: number): void {
    if (this.isTilted) return;
    this.score += Math.round(points * this.multiplier);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        window.localStorage.setItem('ritorno_flipper_highscore', String(this.highScore));
      } catch {
        // ignore
      }
    }
  }

  private addFluxEnergy(mphDelta: number, gwDelta: number): void {
    if (this.isTilted) return;
    this.fluxMomentum = Math.min(88, this.fluxMomentum + mphDelta);
    this.gigawatts = Math.min(1.21, Number((this.gigawatts + gwDelta).toFixed(2)));
    if (this.fluxMomentum > this.maxMphReached) {
      this.maxMphReached = Math.round(this.fluxMomentum);
    }
    if (this.fluxMomentum >= 88 && this.gigawatts >= 1.21 && !this.timeTravelActive) {
      this.activateTimeTravel();
    }
  }

  private activateTimeTravel(): void {
    this.timeTravelActive = true;
    this.timeTravelTimer = 18.0;
    this.hoverModeActive = true;
    this.ballSaveTimer = 15.0;
    this.kickbackActive = true;
    this.timeJumpsCompleted++;
    this.eraIndex = (this.eraIndex + 1) % ERA_SEQUENCE.length;
    const newEra = ERA_SEQUENCE[this.eraIndex];

    this.addScore(50000);
    this.callbacks.onSound('time_travel');
    this.tableShake = 0.45;
    this.deloreanPulse = 1.0;

    this.callbacks.onBurst({
      x: DELOREAN_BAY.x,
      y: 0.7,
      z: DELOREAN_BAY.z,
      color: 0x2ce6ff,
      count: 40,
      speed: 8,
    });

    // Spawn 2 extra balls from the DeLorean Bay (up to 3 total active balls!)
    while (this.balls.length < 3) {
      const spread = (this.balls.length === 1 ? -1 : 1) * 2.2;
      this.balls.push({
        id: this.nextBallId++,
        x: DELOREAN_BAY.scoopX,
        y: BALL_RADIUS,
        z: DELOREAN_BAY.scoopZ + 0.55,
        vx: 3.5 + spread,
        vz: 11.0 + Math.random() * 2.5,
        layer: 0,
        rampProgress: 0,
        rampSpeed: 0,
        inShooterLane: false,
        isFluxCharged: true,
        lastSpinnerSide: 1,
        rolloverCooldown: 0.5,
        scoopCooldown: 1.5,
      });
    }

    this.triggerCallout(`88 MPH! VIAGGIO NEL ${newEra} · MULTIBALL!`, '#2ce6ff', 3.4);
  }

  private triggerCallout(text: string, color: string, duration = 2.0): void {
    this.calloutText = text;
    this.calloutColor = color;
    this.calloutTimer = duration;
    this.calloutId++;
  }

  public step(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);

    // Decay visual timers regardless of attract/playing
    for (let i = 0; i < 3; i++) {
      this.bumperPopTimers[i] = Math.max(0, this.bumperPopTimers[i] - dt * 5.5);
    }
    this.slingFlashTimers[0] = Math.max(0, this.slingFlashTimers[0] - dt * 6.5);
    this.slingFlashTimers[1] = Math.max(0, this.slingFlashTimers[1] - dt * 6.5);
    this.deloreanPulse = Math.max(0, this.deloreanPulse - dt * 1.4);
    this.tableShake = Math.max(0, this.tableShake - dt * 2.4);

    // Cabinet spring-damped nudge recovery
    const nudgeK = 140;
    const nudgeDamp = 16;
    this.nudgeVel.x += (-nudgeK * this.nudgeOffset.x - nudgeDamp * this.nudgeVel.x) * dt;
    this.nudgeVel.z += (-nudgeK * this.nudgeOffset.z - nudgeDamp * this.nudgeVel.z) * dt;
    this.nudgeOffset.x += this.nudgeVel.x * dt;
    this.nudgeOffset.z += this.nudgeVel.z * dt;

    if (this.phase !== 'playing') {
      return;
    }

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.calloutText = null;
      }
    }

    if (this.ballSaveTimer > 0) {
      this.ballSaveTimer = Math.max(0, this.ballSaveTimer - dt);
    }

    if (this.timeTravelActive) {
      this.timeTravelTimer -= dt;
      if (this.timeTravelTimer <= 0) {
        this.timeTravelActive = false;
        this.hoverModeActive = false;
        this.fluxMomentum = 22;
        this.gigawatts = 0.25;
      }
    } else {
      // Gentle decay of flux momentum when idle
      this.fluxMomentum = Math.max(0, this.fluxMomentum - dt * 1.8);
    }

    this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.75);

    if (this.plungerHeld) {
      this.plungerCompression = Math.min(1, this.plungerCompression + dt * 1.25);
    }

    // Bank resets
    if (this.leftBankResetTimer > 0) {
      this.leftBankResetTimer -= dt;
      if (this.leftBankResetTimer <= 0) {
        this.dropTargets.filter((t) => t.bank === 'left').forEach((t) => (t.isDown = false));
      }
    }
    if (this.rightBankResetTimer > 0) {
      this.rightBankResetTimer -= dt;
      if (this.rightBankResetTimer <= 0) {
        this.dropTargets.filter((t) => t.bank === 'right').forEach((t) => (t.isDown = false));
      }
    }

    // Spinner rotation & points ticks
    if (this.spinnerSpeed > 0.2) {
      const prevTurns = Math.floor(this.spinnerAngle / Math.PI);
      this.spinnerAngle += this.spinnerSpeed * dt;
      const newTurns = Math.floor(this.spinnerAngle / Math.PI);
      if (newTurns > prevTurns) {
        this.addScore(350 * (newTurns - prevTurns));
        this.addFluxEnergy(1.5, 0.01);
        this.callbacks.onSound('spinner');
      }
      this.spinnerSpeed *= Math.exp(-2.8 * dt);
    } else {
      this.spinnerSpeed = 0;
    }

    // Sub-stepped rigid-body simulation (12 sub-steps per frame)
    const SUB_STEPS = 12;
    const subDt = dt / SUB_STEPS;

    for (let s = 0; s < SUB_STEPS; s++) {
      this.stepFlippers(subDt);
      this.stepBalls(subDt);
    }

    // Compute live DeLorean MPH readout combining real ball kinetic velocity + Flux momentum
    let peakBallMph = 0;
    for (const b of this.balls) {
      const spd = b.layer === 1 ? b.rampSpeed * 22 : Math.hypot(b.vx, b.vz);
      const mphFromBall = Math.min(88, spd * 2.35);
      if (mphFromBall > peakBallMph) peakBallMph = mphFromBall;
    }
    const targetMph = this.timeTravelActive ? 88 : Math.min(88, Math.max(this.fluxMomentum, peakBallMph));
    this.displayMph += (targetMph - this.displayMph) * Math.min(1, dt * 8);
    if (Math.round(this.displayMph) > this.maxMphReached) {
      this.maxMphReached = Math.round(this.displayMph);
    }

    // Handle drained balls
    this.checkDrains();
  }

  private stepFlippers(dt: number): void {
    // Left flipper
    const leftTarget = this.leftFlipperHeld ? LEFT_FLIPPER.activeAngle : LEFT_FLIPPER.restAngle;
    const leftDiff = leftTarget - this.leftFlipperAngle;
    const leftSpeed = this.leftFlipperHeld ? 26.0 : 17.0;
    if (Math.abs(leftDiff) > 0.001) {
      const step = Math.sign(leftDiff) * Math.min(Math.abs(leftDiff), leftSpeed * dt);
      this.leftFlipperAngle += step;
      this.leftFlipperOmega = step / dt;
    } else {
      this.leftFlipperOmega = 0;
    }

    // Right flipper
    const rightTarget = this.rightFlipperHeld ? RIGHT_FLIPPER.activeAngle : RIGHT_FLIPPER.restAngle;
    const rightDiff = rightTarget - this.rightFlipperAngle;
    const rightSpeed = this.rightFlipperHeld ? 26.0 : 17.0;
    if (Math.abs(rightDiff) > 0.001) {
      const step = Math.sign(rightDiff) * Math.min(Math.abs(rightDiff), rightSpeed * dt);
      this.rightFlipperAngle += step;
      this.rightFlipperOmega = step / dt;
    } else {
      this.rightFlipperOmega = 0;
    }
  }

  private stepBalls(dt: number): void {
    for (const ball of this.balls) {
      ball.rolloverCooldown = Math.max(0, ball.rolloverCooldown - dt);
      ball.scoopCooldown = Math.max(0, ball.scoopCooldown - dt);

      if (ball.layer === 1) {
        // Elevated DeLorean Flux Ramp spline motion
        ball.rampProgress += ball.rampSpeed * dt;
        // Gravity effect along ramp slope (slows up, speeds down)
        if (ball.rampProgress < 0.35) {
          ball.rampSpeed = Math.max(0.28, ball.rampSpeed - 0.14 * dt);
        } else {
          ball.rampSpeed = Math.min(0.62, ball.rampSpeed + 0.36 * dt);
        }

        const pt = sampleRampSpline(ball.rampProgress);
        ball.x = pt.x;
        ball.y = pt.y;
        ball.z = pt.z;

        if (ball.rampProgress >= 1.0) {
          ball.layer = 0;
          ball.y = BALL_RADIUS;
          ball.vx = 0.25;
          ball.vz = 7.8;
          ball.isFluxCharged = true;
          this.callbacks.onSound('ramp_exit');
          this.completeFluxRamp();
        }
        continue;
      }

      // Main playfield gravity (6.5° slope down +Z)
      ball.vz += GRAVITY_Z * dt;

      // Subtle rolling resistance + air drag
      const drag = Math.exp(-0.08 * dt);
      ball.vx *= drag;
      ball.vz *= drag;

      // Clamp max velocity for stability
      const maxSpd = 40;
      const spd = Math.hypot(ball.vx, ball.vz);
      if (spd > maxSpd) {
        ball.vx = (ball.vx / spd) * maxSpd;
        ball.vz = (ball.vz / spd) * maxSpd;
      }

      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;
      ball.y = BALL_RADIUS;

      if (ball.inShooterLane && ball.x < SHOOTER_DIVIDER_X - BALL_RADIUS * 0.5) {
        ball.inShooterLane = false;
      }

      // Check Flux Ramp entrance (entering upward with sufficient velocity)
      if (
        !ball.inShooterLane &&
        ball.vz < -5.8 &&
        Math.abs(ball.x - FLUX_RAMP_ENTRY.x) < FLUX_RAMP_ENTRY.width * 0.45 &&
        Math.abs(ball.z - FLUX_RAMP_ENTRY.z) < 0.35
      ) {
        ball.layer = 1;
        ball.rampProgress = 0.02;
        ball.rampSpeed = Math.min(0.65, Math.max(0.36, Math.abs(ball.vz) * 0.022));
        ball.isFluxCharged = true;
        this.callbacks.onSound('ramp_enter');
        this.callbacks.onBurst({
          x: FLUX_RAMP_ENTRY.x,
          y: 0.4,
          z: FLUX_RAMP_ENTRY.z,
          color: 0x2ce6ff,
          count: 14,
          speed: 5,
        });
        continue;
      }

      // 1. Static & One-Way Walls + Slingshots
      for (const wall of this.walls) {
        this.collideBallSegment(ball, wall);
      }

      // 2. Drop Targets
      for (const target of this.dropTargets) {
        if (!target.isDown) {
          const hit = this.collideBallSegment(ball, {
            x1: target.x1,
            z1: target.z1,
            x2: target.x2,
            z2: target.z2,
            restitution: 0.7,
          });
          if (hit) {
            target.isDown = true;
            this.onDropTargetHit(target, ball);
          }
        }
      }

      // 3. Pop Bumpers
      for (let i = 0; i < BUMPER_POSITIONS.length; i++) {
        const b = BUMPER_POSITIONS[i];
        const dx = ball.x - b.x;
        const dz = ball.z - b.z;
        const dist = Math.hypot(dx, dz);
        const minDist = BALL_RADIUS + b.radius;
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const nz = dz / dist;
          ball.x = b.x + nx * (minDist + 0.004);
          ball.z = b.z + nz * (minDist + 0.004);

          if (!this.isTilted) {
            const kickSpeed = 15.8 + (this.timeTravelActive ? 2.2 : 0);
            ball.vx = nx * kickSpeed + (Math.random() - 0.5) * 1.4;
            ball.vz = nz * kickSpeed + (Math.random() - 0.5) * 1.4;
            this.bumperPopTimers[i] = 1.0;
            this.addScore(1500);
            this.addFluxEnergy(3.5, 0.04);
            this.callbacks.onSound('bumper');
            this.callbacks.onBurst({
              x: b.x + nx * b.radius,
              y: 0.35,
              z: b.z + nz * b.radius,
              color: 0xff6a00,
              count: 10,
              speed: 5.5,
            });
          } else {
            const vn = ball.vx * nx + ball.vz * nz;
            if (vn < 0) {
              ball.vx -= 1.4 * vn * nx;
              ball.vz -= 1.4 * vn * nz;
            }
          }
        }
      }

      // 4. Flippers
      this.collideFlipper(
        ball,
        LEFT_FLIPPER.pivotX,
        LEFT_FLIPPER.pivotZ,
        LEFT_FLIPPER.length,
        LEFT_FLIPPER.baseRadius,
        LEFT_FLIPPER.tipRadius,
        this.leftFlipperAngle,
        this.leftFlipperOmega,
      );
      this.collideFlipper(
        ball,
        RIGHT_FLIPPER.pivotX,
        RIGHT_FLIPPER.pivotZ,
        RIGHT_FLIPPER.length,
        RIGHT_FLIPPER.baseRadius,
        RIGHT_FLIPPER.tipRadius,
        this.rightFlipperAngle,
        this.rightFlipperOmega,
      );

      // 5. DeLorean Gullwing Scoop Sensor
      if (ball.scoopCooldown <= 0) {
        const sdx = ball.x - DELOREAN_BAY.scoopX;
        const sdz = ball.z - DELOREAN_BAY.scoopZ;
        if (Math.hypot(sdx, sdz) < DELOREAN_BAY.scoopRadius) {
          ball.scoopCooldown = 1.4;
          this.onDeLoreanScoopHit(ball);
        }
      }

      // 6. Left Outlane Kickback ("SALVA PALLA")
      if (
        this.kickbackActive &&
        !this.isTilted &&
        ball.x < -4.4 &&
        ball.z > 6.1 &&
        ball.z < 6.8 &&
        ball.vz > 0
      ) {
        ball.vz = -24.5;
        ball.vx = 0.6;
        this.kickbackActive = false;
        this.callbacks.onSound('kickback');
        this.triggerCallout('SALVA PALLA ATTIVATO!', '#39ff7a', 1.8);
        this.callbacks.onBurst({
          x: ball.x,
          y: 0.35,
          z: ball.z,
          color: 0x39ff7a,
          count: 16,
          speed: 7,
        });
      }

      // 7. 88 MPH Spinner crossing check
      if (ball.x > SPINNER_POS.x - 0.5 && ball.x < SPINNER_POS.x + 0.5) {
        const side = ball.z < SPINNER_POS.z ? -1 : 1;
        if (side !== ball.lastSpinnerSide && Math.abs(ball.z - SPINNER_POS.z) < 0.35) {
          const crossSpeed = Math.abs(ball.vz);
          if (crossSpeed > 2.0) {
            this.spinnerSpeed = Math.min(48, this.spinnerSpeed + crossSpeed * 2.4);
          }
        }
        ball.lastSpinnerSide = side;
      }

      // 8. Top Rollover Switches
      if (ball.rolloverCooldown <= 0) {
        for (let i = 0; i < ROLLOVER_POSITIONS.length; i++) {
          const r = ROLLOVER_POSITIONS[i];
          if (Math.hypot(ball.x - r.x, ball.z - r.z) < 0.34) {
            ball.rolloverCooldown = 0.45;
            this.onRolloverHit(i);
            break;
          }
        }
      }
    }

    // 9. Ball-to-Ball collisions during Multiball!
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const b = this.balls[j];
        if (a.layer !== 0 || b.layer !== 0) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = BALL_RADIUS * 2;
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            const impulse = -0.92 * vn;
            a.vx -= impulse * nx;
            a.vz -= impulse * nz;
            b.vx += impulse * nx;
            b.vz += impulse * nz;
            this.callbacks.onSound('wall', Math.min(1, Math.abs(vn) / 14));
          }
        }
      }
    }
  }

  private collideBallSegment(ball: Ball, wall: WallSegment): boolean {
    const abx = wall.x2 - wall.x1;
    const abz = wall.z2 - wall.z1;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 0.00001) return false;

    const apx = ball.x - wall.x1;
    const apz = ball.z - wall.z1;
    const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq));
    const cx = wall.x1 + abx * t;
    const cz = wall.z1 + abz * t;

    const dx = ball.x - cx;
    const dz = ball.z - cz;
    const dist = Math.hypot(dx, dz);

    if (dist >= BALL_RADIUS || dist < 0.00001) return false;

    const nx = dx / dist;
    const nz = dz / dist;

    // One-way gate check
    if (wall.isOneWayGate && wall.gateAllowDirX !== undefined) {
      if (ball.vx * wall.gateAllowDirX > 0) {
        return false; // allow ball through!
      }
    }

    // Separate ball out of wall
    ball.x = cx + nx * (BALL_RADIUS + 0.002);
    ball.z = cz + nz * (BALL_RADIUS + 0.002);

    const vn = ball.vx * nx + ball.vz * nz;
    if (vn < 0) {
      // Slingshot active kicker if hit on inner playfield face
      if (wall.isSlingshot && !this.isTilted) {
        const inwardCheck = wall.isSlingshot === 'left' ? nx > 0.2 : nx < -0.2;
        if (inwardCheck && Math.abs(vn) > 1.0) {
          const slingKick = 13.8;
          ball.vx = nx * slingKick + (Math.random() - 0.5) * 1.2;
          ball.vz = nz * slingKick - 2.2;
          const idx = wall.isSlingshot === 'left' ? 0 : 1;
          this.slingFlashTimers[idx] = 1.0;
          this.addScore(750);
          this.addFluxEnergy(2.0, 0.02);
          this.callbacks.onSound('slingshot');
          this.callbacks.onBurst({
            x: cx,
            y: 0.3,
            z: cz,
            color: 0xffe066,
            count: 8,
            speed: 5,
          });
          return true;
        }
      }

      const restitution = wall.restitution;
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vz -= (1 + restitution) * vn * nz;

      if (Math.abs(vn) > 3.2) {
        this.callbacks.onSound('wall', Math.min(1, Math.abs(vn) / 18));
      }
      return true;
    }
    return false;
  }

  private collideFlipper(
    ball: Ball,
    px: number,
    pz: number,
    length: number,
    baseRadius: number,
    tipRadius: number,
    angle: number,
    omega: number,
  ): void {
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const tipX = px + dirX * length;
    const tipZ = pz + dirZ * length;

    const abx = tipX - px;
    const abz = tipZ - pz;
    const lenSq = abx * abx + abz * abz;
    const t = Math.max(0, Math.min(1, ((ball.x - px) * abx + (ball.z - pz) * abz) / lenSq));

    const cx = px + abx * t;
    const cz = pz + abz * t;
    const capsuleR = baseRadius * (1 - t) + tipRadius * t;
    const minDist = BALL_RADIUS + capsuleR;

    const dx = ball.x - cx;
    const dz = ball.z - cz;
    const dist = Math.hypot(dx, dz);

    if (dist >= minDist || dist < 0.00001) return;

    const nx = dx / dist;
    const nz = dz / dist;

    // Push ball out cleanly
    ball.x = cx + nx * (minDist + 0.003);
    ball.z = cz + nz * (minDist + 0.003);

    // Compute exact surface velocity at contact point: v = omega x r
    // In XZ plane with +Y up, rotation in XZ by angle `theta` has tangential velocity (-omega * rz, +omega * rx)
    const rx = cx - px;
    const rz = cz - pz;
    const surfVx = -omega * rz;
    const surfVz = omega * rx;

    const relVx = ball.vx - surfVx;
    const relVz = ball.vz - surfVz;
    const relVn = relVx * nx + relVz * nz;

    if (relVn < 0) {
      const isSwingingUp =
        (px < 0 && omega < -0.5) || (px > 0 && omega > 0.5);
      const restitution = isSwingingUp ? 0.86 : 0.42;

      const newRelVx = relVx - (1 + restitution) * relVn * nx;
      const newRelVz = relVz - (1 + restitution) * relVn * nz;

      ball.vx = newRelVx + surfVx;
      ball.vz = newRelVz + surfVz;

      // Extra solenoid punch when swinging upward cleanly so cross-table shots reach ramps & orbits!
      if (isSwingingUp) {
        const punch = 3.2 + t * 5.2;
        ball.vx += nx * punch;
        ball.vz += nz * punch;
        ball.isFluxCharged = true;
      }
    }
  }

  private onDropTargetHit(target: DropTarget, ball: Ball): void {
    this.addScore(2500);
    this.addFluxEnergy(5, 0.06);
    this.callbacks.onBurst({
      x: (target.x1 + target.x2) * 0.5,
      y: 0.35,
      z: (target.z1 + target.z2) * 0.5,
      color: 0xffb800,
      count: 10,
      speed: 4.5,
    });

    const bankTargets = this.dropTargets.filter((t) => t.bank === target.bank);
    if (bankTargets.every((t) => t.isDown)) {
      this.callbacks.onSound('target_bank');
      this.addScore(20000);
      this.addFluxEnergy(14, 0.18);
      this.kickbackActive = true;
      if (target.bank === 'left') {
        this.leftBankResetTimer = 0.9;
        this.triggerCallout('BANCO 1.21 GW! SALVA PALLA PRONTO', '#ffb800', 2.2);
      } else {
        this.rightBankResetTimer = 0.9;
        this.triggerCallout('CIRCUITI CARICHI! +20.000', '#ffb800', 2.2);
      }
    } else {
      this.callbacks.onSound('target');
    }
    // Slight realistic deflection
    ball.vx *= 0.95;
    ball.vz *= 0.95;
  }

  private onRolloverHit(index: number): void {
    this.callbacks.onSound('rollover');
    if (this.skillShotAvailable) {
      this.skillShotAvailable = false;
      this.addScore(15000);
      this.addFluxEnergy(16, 0.2);
      this.callbacks.onSound('skill_shot');
      this.triggerCallout('SKILL SHOT! +15.000 · +16 MPH', '#39ff7a', 2.2);
    } else {
      this.addScore(1200);
    }

    this.rolloverLit[index] = true;
    if (this.rolloverLit.every(Boolean)) {
      this.rolloverLit = [false, false, false, false];
      this.multiplier = Math.min(8, this.multiplier + 1);
      this.ballSaveTimer = Math.max(this.ballSaveTimer, 10.0);
      this.callbacks.onSound('target_bank');
      this.triggerCallout(`MOLTIPLICATORE ${this.multiplier}X!`, '#ffe066', 2.2);
    }
  }

  private onDeLoreanScoopHit(ball: Ball): void {
    this.skillShotAvailable = false;
    this.deloreanPulse = 1.0;
    this.addScore(10000);
    this.addFluxEnergy(20, 0.3);
    this.callbacks.onSound('delorean_hit');
    this.callbacks.onBurst({
      x: DELOREAN_BAY.scoopX,
      y: 0.45,
      z: DELOREAN_BAY.scoopZ,
      color: 0x2ce6ff,
      count: 22,
      speed: 7,
    });

    // Kick ball cleanly out toward right pop bumpers / center playfield
    ball.vx = 5.2 + Math.random() * 2.0;
    ball.vz = 11.2 + Math.random() * 1.5;
    ball.isFluxCharged = true;

    if (!this.timeTravelActive) {
      if (this.fluxMomentum >= 88 || this.gigawatts >= 1.21) {
        this.activateTimeTravel();
      } else {
        this.triggerCallout(`DELOREAN CARICA: ${Math.round(this.fluxMomentum)} MPH`, '#2ce6ff', 1.8);
      }
    }
  }

  private completeFluxRamp(): void {
    this.skillShotAvailable = false;
    this.addScore(15000);
    this.addFluxEnergy(24, 0.35);

    const nextIdx = this.fluxLetters.findIndex((v) => !v);
    if (nextIdx !== -1) {
      this.fluxLetters[nextIdx] = true;
    }
    if (this.fluxLetters.every(Boolean)) {
      this.fluxLetters = [false, false, false, false];
      this.addScore(30000);
      this.kickbackActive = true;
      if (!this.timeTravelActive) {
        this.activateTimeTravel();
      } else {
        this.triggerCallout('FLUSSO COMPLETO! +30.000', '#2ce6ff', 2.2);
      }
    } else {
      const letters = ['F', 'L', 'U', 'X'];
      this.triggerCallout(`RAMPA FLUX [${letters[Math.max(0, nextIdx)]}] · +24 MPH`, '#2ce6ff', 1.8);
    }
  }

  private checkDrains(): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.z > 10.1 && b.x < SHOOTER_DIVIDER_X) {
        this.balls.splice(i, 1);

        // Ball Save auto-relaunch!
        if (this.ballSaveTimer > 0 && !this.isTilted && this.balls.length === 0) {
          this.callbacks.onSound('kickback');
          this.triggerCallout('SALVA PALLA TEMPORALE! RILANCIO', '#39ff7a', 2.2);
          this.balls.push({
            id: this.nextBallId++,
            x: 4.9,
            y: BALL_RADIUS,
            z: 8.6,
            vx: -0.2,
            vz: -31.5,
            layer: 0,
            rampProgress: 0,
            rampSpeed: 0,
            inShooterLane: true,
            isFluxCharged: true,
            lastSpinnerSide: 1,
            rolloverCooldown: 0,
            scoopCooldown: 0,
          });
          return;
        }
      }
    }

    if (this.balls.length === 0) {
      this.callbacks.onSound('drain');
      this.timeTravelActive = false;
      this.hoverModeActive = false;

      if (this.ballNumber < this.totalBalls) {
        this.ballNumber++;
        this.multiplier = 1;
        this.fluxMomentum = 0;
        this.gigawatts = 0;
        this.kickbackActive = true;
        this.dropTargets.forEach((t) => (t.isDown = false));
        this.triggerCallout(`PALLA ${this.ballNumber} · TIRA LO STANTUFFO!`, '#ffb800', 2.4);
        this.spawnBallInShooter();
      } else {
        this.phase = 'gameover';
        this.leftFlipperHeld = false;
        this.rightFlipperHeld = false;
        this.plungerHeld = false;
      }
    }
  }

  public getVisualState(): PhysicsVisualState {
    return {
      balls: this.balls.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        z: b.z,
        vx: b.vx,
        vz: b.vz,
        layer: b.layer,
        isFluxCharged: b.isFluxCharged,
      })),
      leftFlipperAngle: this.leftFlipperAngle,
      rightFlipperAngle: this.rightFlipperAngle,
      plungerCompression: this.plungerCompression,
      bumperPopTimers: [...this.bumperPopTimers] as [number, number, number],
      slingFlashTimers: [...this.slingFlashTimers] as [number, number],
      leftDropTargetsDown: [
        this.dropTargets[0].isDown,
        this.dropTargets[1].isDown,
        this.dropTargets[2].isDown,
      ],
      rightDropTargetsDown: [
        this.dropTargets[3].isDown,
        this.dropTargets[4].isDown,
        this.dropTargets[5].isDown,
      ],
      spinnerAngle: this.spinnerAngle,
      spinnerSpeed: this.spinnerSpeed,
      rolloverLit: [...this.rolloverLit] as [boolean, boolean, boolean, boolean],
      deloreanPulse: this.deloreanPulse,
      fluxChargeNorm: Math.min(1, this.fluxMomentum / 88),
      timeTravelActive: this.timeTravelActive,
      hoverModeActive: this.hoverModeActive,
      kickbackActive: this.kickbackActive,
      ballSaveActive: this.ballSaveTimer > 0,
      tableShake: this.tableShake,
      nudgeOffset: { ...this.nudgeOffset },
    };
  }

  public getHudSnapshot(): HudSnapshot {
    const era = ERA_SEQUENCE[this.eraIndex];
    const destinationEra = ERA_SEQUENCE[(this.eraIndex + 1) % ERA_SEQUENCE.length];
    return {
      phase: this.phase,
      score: this.score,
      highScore: this.highScore,
      ballNumber: this.ballNumber,
      totalBalls: this.totalBalls,
      activeBalls: this.balls.length,
      multiplier: this.multiplier,
      mph: this.displayMph,
      maxMphReached: this.maxMphReached,
      gigawatts: this.gigawatts,
      era,
      destinationEra,
      fluxLetters: [...this.fluxLetters] as [boolean, boolean, boolean, boolean],
      rolloverLit: [...this.rolloverLit] as [boolean, boolean, boolean, boolean],
      timeTravelActive: this.timeTravelActive,
      timeTravelTimer: this.timeTravelTimer,
      hoverModeActive: this.hoverModeActive,
      ballSaveActive: this.ballSaveTimer > 0,
      ballSaveTimer: this.ballSaveTimer,
      kickbackActive: this.kickbackActive,
      plungerCharge: this.plungerCompression,
      ballInShooterLane: this.balls.some((b) => b.inShooterLane && b.z > 6.8),
      tiltWarnings: this.tiltWarnings,
      isTilted: this.isTilted,
      calloutText: this.calloutText,
      calloutColor: this.calloutColor,
      calloutId: this.calloutId,
      cameraPreset: this.cameraPreset,
      muted: this.muted,
      musicEnabled: this.musicEnabled,
      timeJumpsCompleted: this.timeJumpsCompleted,
    };
  }
}
