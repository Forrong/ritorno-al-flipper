import { EraMetadata, TimeEra } from './types';

export const TABLE_WIDTH = 10.7; // -5.35 to +5.35
export const PLAYFIELD_LEFT = -5.35;
export const PLAYFIELD_RIGHT_OUTER = 5.35;
export const SHOOTER_DIVIDER_X = 4.45;
export const PLAYFIELD_CENTER_X = -0.45;
export const PLAYFIELD_TOP = -9.9;
export const PLAYFIELD_BOTTOM = 10.0;

export const TABLE_TILT_RAD = (6.5 * Math.PI) / 180;
export const BALL_RADIUS = 0.27;
export const GRAVITY_Z = 14.5; // realistic 6.5 deg table slope acceleration

export const LEFT_FLIPPER = {
  pivotX: -2.45,
  pivotZ: 7.40,
  length: 1.62,
  baseRadius: 0.22,
  tipRadius: 0.125,
  restAngle: 0.48,
  activeAngle: -0.54,
};

export const RIGHT_FLIPPER = {
  pivotX: 1.55,
  pivotZ: 7.40,
  length: 1.62,
  baseRadius: 0.22,
  tipRadius: 0.125,
  restAngle: Math.PI - 0.48,
  activeAngle: Math.PI + 0.54,
};

export const BUMPER_POSITIONS: Array<{ x: number; z: number; radius: number; label: string }> = [
  { x: -0.35, z: -5.35, radius: 0.56, label: '1.21' },
  { x: 1.45, z: -4.45, radius: 0.56, label: 'GW' },
  { x: 0.20, z: -3.05, radius: 0.56, label: '88' },
];

export const DELOREAN_BAY = {
  x: -2.85,
  z: -3.45,
  yaw: 0.34, // angled toward player / right flippers
  scoopX: -2.45,
  scoopZ: -2.10,
  scoopRadius: 0.42,
};

export const FLUX_RAMP_ENTRY = {
  x: -1.55,
  z: -0.65,
  width: 0.95,
};

export const SPINNER_POS = {
  x: -4.68,
  z: -2.35,
  width: 0.85,
};

export const ROLLOVER_POSITIONS = [
  { x: -1.65, z: -7.75, label: '8' },
  { x: -0.85, z: -7.95, label: '8' },
  { x: -0.05, z: -7.95, label: 'M' },
  { x: 0.75, z: -7.75, label: 'P' },
];

export const ERA_SEQUENCE: TimeEra[] = ['1985', '1955', '2015', '1885'];

export const ERA_DATA: Record<TimeEra, EraMetadata> = {
  '1985': {
    era: '1985',
    dateLabel: 'OTT 26 1985 01:21',
    title: 'HILL VALLEY 1985',
    accentHex: '#2ce6ff',
    accentNumber: 0x2ce6ff,
  },
  '1955': {
    era: '1955',
    dateLabel: 'NOV 05 1955 06:15',
    title: 'TORRE OROLOGIO 1955',
    accentHex: '#ff5522',
    accentNumber: 0xff5522,
  },
  '2015': {
    era: '2015',
    dateLabel: 'OTT 21 2015 16:29',
    title: 'FUTURO HOVER 2015',
    accentHex: '#39ff7a',
    accentNumber: 0x39ff7a,
  },
  '1885': {
    era: '1885',
    dateLabel: 'SET 02 1885 08:00',
    title: 'VECCHIO WEST 1885',
    accentHex: '#ffb800',
    accentNumber: 0xffb800,
  },
};
