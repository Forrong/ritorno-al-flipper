export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type TimeEra = '1985' | '1955' | '2015' | '1885';

export type CameraPreset = 'arcade' | 'dynamic' | 'closeup' | 'clocktower';

export interface EraMetadata {
  era: TimeEra;
  dateLabel: string;
  title: string;
  accentHex: string;
  accentNumber: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  ballNumber: number;
  totalBalls: number;
  activeBalls: number;
  multiplier: number;
  mph: number;
  maxMphReached: number;
  gigawatts: number; // 0 to 1.21
  era: TimeEra;
  destinationEra: TimeEra;
  fluxLetters: [boolean, boolean, boolean, boolean]; // F L U X
  rolloverLit: [boolean, boolean, boolean, boolean]; // 8 8 M P
  timeTravelActive: boolean;
  timeTravelTimer: number;
  hoverModeActive: boolean;
  ballSaveActive: boolean;
  ballSaveTimer: number;
  kickbackActive: boolean;
  plungerCharge: number; // 0..1
  ballInShooterLane: boolean;
  tiltWarnings: number;
  isTilted: boolean;
  calloutText: string | null;
  calloutColor: string;
  calloutId: number;
  cameraPreset: CameraPreset;
  muted: boolean;
  musicEnabled: boolean;
  timeJumpsCompleted: number;
}

export type SoundEventType =
  | 'flipper_up'
  | 'flipper_down'
  | 'bumper'
  | 'slingshot'
  | 'wall'
  | 'target'
  | 'target_bank'
  | 'spinner'
  | 'rollover'
  | 'plunger_pull'
  | 'plunger_release'
  | 'ramp_enter'
  | 'ramp_exit'
  | 'delorean_hit'
  | 'delorean_charge'
  | 'time_travel'
  | 'multiball_start'
  | 'kickback'
  | 'drain'
  | 'tilt'
  | 'skill_shot';

export interface ParticleBurstEvent {
  x: number;
  y: number;
  z: number;
  color: number;
  count: number;
  speed: number;
}

export interface PhysicsVisualState {
  balls: Array<{
    id: number;
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    layer: number;
    isFluxCharged: boolean;
  }>;
  leftFlipperAngle: number;
  rightFlipperAngle: number;
  plungerCompression: number;
  bumperPopTimers: [number, number, number];
  slingFlashTimers: [number, number];
  leftDropTargetsDown: [boolean, boolean, boolean];
  rightDropTargetsDown: [boolean, boolean, boolean];
  spinnerAngle: number;
  spinnerSpeed: number;
  rolloverLit: [boolean, boolean, boolean, boolean];
  deloreanPulse: number;
  fluxChargeNorm: number; // 0..1
  timeTravelActive: boolean;
  hoverModeActive: boolean;
  kickbackActive: boolean;
  ballSaveActive: boolean;
  tableShake: number;
  nudgeOffset: { x: number; z: number };
}
