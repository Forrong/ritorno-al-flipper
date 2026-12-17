import {
  Camera,
  Music,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TitleLogoSvg } from './components/TitleLogoSvg';
import { PinballAudio } from './game/audio';
import { ERA_DATA } from './game/constants';
import { PinballPhysics } from './game/physics';
import { PinballSceneController } from './game/scene';
import { CameraPreset, HudSnapshot } from './game/types';

const CAMERA_LABELS: Record<CameraPreset, string> = {
  arcade: 'Arcade',
  dynamic: 'Dinamica',
  closeup: 'Ravvicinata',
  clocktower: 'Torre',
};

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  highScore: 121000,
  ballNumber: 1,
  totalBalls: 3,
  activeBalls: 1,
  multiplier: 1,
  mph: 0,
  maxMphReached: 0,
  gigawatts: 0,
  era: '1985',
  destinationEra: '1955',
  fluxLetters: [false, false, false, false],
  rolloverLit: [false, false, false, false],
  timeTravelActive: false,
  timeTravelTimer: 0,
  hoverModeActive: false,
  ballSaveActive: false,
  ballSaveTimer: 0,
  kickbackActive: true,
  plungerCharge: 0,
  ballInShooterLane: true,
  tiltWarnings: 0,
  isTilted: false,
  calloutText: null,
  calloutColor: '#2ce6ff',
  calloutId: 0,
  cameraPreset: 'arcade',
  muted: false,
  musicEnabled: true,
  timeJumpsCompleted: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const physicsRef = useRef<PinballPhysics | null>(null);
  const sceneRef = useRef<PinballSceneController | null>(null);
  const audioRef = useRef<PinballAudio | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  // Initialize isolated WebGL scene + physics + procedural audio once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const audio = new PinballAudio();
    audioRef.current = audio;

    let sceneCtrl: PinballSceneController | null = null;

    const physics = new PinballPhysics({
      onSound: (evt, intensity) => {
        audio.play(evt, intensity);
      },
      onBurst: (burst) => {
        sceneCtrl?.spawnBurst(burst);
      },
    });
    physicsRef.current = physics;

    sceneCtrl = new PinballSceneController(mount, physics, (nextHud) => {
      audio.setTimeTravelBoost(nextHud.timeTravelActive);
      setHud(nextHud);
    });
    sceneRef.current = sceneCtrl;

    return () => {
      sceneCtrl?.dispose();
      audio.dispose();
      physicsRef.current = null;
      sceneRef.current = null;
      audioRef.current = null;
    };
  }, []);

  const handleStartGame = useCallback(() => {
    audioRef.current?.ensureInitialized();
    physicsRef.current?.startNewGame();
    if (physicsRef.current) {
      setHud(physicsRef.current.getHudSnapshot());
    }
  }, []);

  const handleTogglePause = useCallback(() => {
    physicsRef.current?.togglePause();
    if (physicsRef.current) {
      setHud(physicsRef.current.getHudSnapshot());
    }
  }, []);

  const handleCycleCamera = useCallback(() => {
    physicsRef.current?.cycleCameraPreset();
    if (physicsRef.current) {
      setHud(physicsRef.current.getHudSnapshot());
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.ensureInitialized();
    const nextMuted = !audio.muted;
    audio.setMuted(nextMuted);
    physicsRef.current?.setMuted(nextMuted);
    if (physicsRef.current) {
      setHud(physicsRef.current.getHudSnapshot());
    }
  }, []);

  const handleToggleMusic = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.ensureInitialized();
    const nextMusic = !audio.musicEnabled;
    audio.setMusicEnabled(nextMusic);
    physicsRef.current?.setMusicEnabled(nextMusic);
    if (physicsRef.current) {
      setHud(physicsRef.current.getHudSnapshot());
    }
  }, []);

  // Keyboard bindings with edge handling & window blur reset
  useEffect(() => {
    const leftCodes = new Set(['ArrowLeft', 'KeyZ', 'ShiftLeft']);
    const rightCodes = new Set(['ArrowRight', 'Slash', 'ShiftRight']);
    const plungerCodes = new Set(['Space', 'ArrowDown']);

    const onKeyDown = (e: KeyboardEvent) => {
      const phys = physicsRef.current;
      if (!phys) return;

      const snap = phys.getHudSnapshot();

      if (snap.phase === 'title' || snap.phase === 'gameover') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartGame();
          return;
        }
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (snap.phase === 'playing' || snap.phase === 'paused') {
          e.preventDefault();
          handleTogglePause();
          return;
        }
      }

      if (e.code === 'KeyC' && !e.repeat) {
        handleCycleCamera();
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        handleToggleMute();
        return;
      }

      if (snap.phase !== 'playing') return;

      if (leftCodes.has(e.code)) {
        e.preventDefault();
        audioRef.current?.ensureInitialized();
        phys.setLeftFlipper(true);
      } else if (rightCodes.has(e.code)) {
        e.preventDefault();
        audioRef.current?.ensureInitialized();
        phys.setRightFlipper(true);
      } else if (plungerCodes.has(e.code)) {
        e.preventDefault();
        audioRef.current?.ensureInitialized();
        phys.setPlungerHeld(true);
      } else if (!e.repeat) {
        if (e.code === 'KeyA') {
          phys.nudge(-1, 0);
        } else if (e.code === 'KeyD') {
          phys.nudge(1, 0);
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          phys.nudge(0, -1);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const phys = physicsRef.current;
      if (!phys) return;

      if (leftCodes.has(e.code)) {
        phys.setLeftFlipper(false);
      } else if (rightCodes.has(e.code)) {
        phys.setRightFlipper(false);
      } else if (plungerCodes.has(e.code)) {
        phys.setPlungerHeld(false);
      }
    };

    const onBlur = () => {
      const phys = physicsRef.current;
      if (!phys) return;
      phys.setLeftFlipper(false);
      phys.setRightFlipper(false);
      phys.setPlungerHeld(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleCycleCamera, handleStartGame, handleToggleMute, handleTogglePause]);

  const eraMeta = ERA_DATA[hud.era];
  const destMeta = ERA_DATA[hud.destinationEra];
  const mphRounded = Math.round(hud.mph);
  const gwPercent = Math.min(100, (hud.gigawatts / 1.21) * 100);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#050711]">
      {/* Isolated WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
          {/* Top corner High Score badge */}
          <div className="flex justify-between items-start">
            <div className="px-4 py-2 rounded-md bg-[#070b1a]/90 border border-cyan-500/40">
              <div className="text-[11px] uppercase tracking-[0.2em] text-cyan-300/80">
                Record Hill Valley
              </div>
              <div className="font-led text-xl font-extrabold led-amber">
                {hud.highScore.toLocaleString('it-IT')}
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              className="pointer-events-auto p-2.5 rounded-md bg-[#070b1a]/90 border border-slate-700 hover:border-cyan-400 text-slate-200 transition-colors cursor-pointer"
              title={hud.muted ? 'Attiva Audio' : 'Silenzia Audio'}
            >
              {hud.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>

          {/* Center-bottom Title Lockup leaving upper 3D DeLorean & Playfield clear */}
          <div className="flex flex-col items-center text-center gap-4 mb-2">
            <TitleLogoSvg />

            <button
              type="button"
              onClick={handleStartGame}
              className="pointer-events-auto group relative px-9 py-3.5 rounded-md bg-gradient-to-r from-[#ff5500] via-[#ff7b00] to-[#ffb800] text-[#070a18] font-display font-black text-lg tracking-widest uppercase shadow-[0_0_28px_rgba(255,110,0,0.55)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Zap className="w-5 h-5 fill-current" />
                INIZIA PARTITA
              </span>
            </button>

            <p className="px-4 py-1.5 rounded bg-[#060916]/85 border border-slate-800 text-xs md:text-sm tracking-wide text-slate-300 font-medium">
              Z / ← Flipper Sinistro · / / → Flipper Destro · Spazio Lancio · A / D Urto · Esc Pausa
            </p>
          </div>
        </div>
      )}

      {/* PLAYING HUD (>= 85% unobstructed viewport, zero backdrop-blur) */}
      {hud.phase !== 'title' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-5">
          {/* TOP PERIMETER BAR */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left: Score + Time Circuits */}
            <div className="flex flex-col gap-1.5 bg-[#070b1a]/90 border border-slate-700/80 rounded-md px-3.5 py-2.5 min-w-[215px]">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                  Punteggio
                </span>
                <span className="text-[11px] font-bold tracking-wider text-cyan-300">
                  PALLA {hud.ballNumber}/{hud.totalBalls} · {hud.multiplier}X
                </span>
              </div>
              <div className="font-led text-2xl md:text-3xl font-extrabold led-amber leading-none">
                {hud.score.toLocaleString('it-IT')}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-800 text-[11px] font-led">
                <span className="led-green font-bold">ORA: {eraMeta.era}</span>
                <span className="led-red font-bold">DEST: {destMeta.era}</span>
              </div>
            </div>

            {/* Top-Center Callout Banner (transient) */}
            {hud.calloutText && (
              <div
                key={hud.calloutId}
                className="hidden sm:flex items-center gap-2 px-5 py-2 rounded-md bg-[#070b1a]/95 border-2 font-display font-black text-sm md:text-base tracking-wider uppercase shadow-lg"
                style={{
                  borderColor: hud.calloutColor,
                  color: hud.calloutColor,
                }}
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>{hud.calloutText}</span>
              </div>
            )}

            {/* Top-Right: 88 MPH Speedometer + Gigawatt + Utility Buttons */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-1.5 pointer-events-auto">
                <button
                  type="button"
                  onClick={handleCycleCamera}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#070b1a]/90 border border-slate-700 hover:border-cyan-400 text-xs font-semibold text-slate-200 cursor-pointer"
                  title="Cambia Vista (C)"
                >
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="hidden sm:inline">{CAMERA_LABELS[hud.cameraPreset]}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMusic}
                  className={`p-1.5 rounded bg-[#070b1a]/90 border ${
                    hud.musicEnabled ? 'border-cyan-500/60 text-cyan-300' : 'border-slate-700 text-slate-500'
                  } hover:border-cyan-400 cursor-pointer`}
                  title="Musica Synthwave"
                >
                  <Music className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="p-1.5 rounded bg-[#070b1a]/90 border border-slate-700 hover:border-cyan-400 text-slate-200 cursor-pointer"
                  title="Audio (M)"
                >
                  {hud.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="p-1.5 rounded bg-[#070b1a]/90 border border-slate-700 hover:border-amber-400 text-slate-200 cursor-pointer"
                  title="Pausa (Esc)"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              {/* Speedometer & Gigawatts Compact Cluster */}
              <div className="bg-[#070b1a]/90 border border-slate-700/80 rounded-md px-3.5 py-2 min-w-[195px]">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    DeLorean
                  </span>
                  <span
                    className={`font-led text-xl font-extrabold ${
                      mphRounded >= 80 ? 'led-cyan' : 'led-red'
                    }`}
                  >
                    {String(mphRounded).padStart(2, '0')} <span className="text-xs">MPH</span>
                  </span>
                </div>

                {/* 1.21 GW Progress Bar */}
                <div className="mt-1.5">
                  <div className="flex justify-between text-[10px] font-led text-slate-300 mb-0.5">
                    <span>FLUSSO</span>
                    <span className="text-cyan-300 font-bold">{hud.gigawatts.toFixed(2)} / 1.21 GW</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-900 rounded-sm overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-[#ff6a00] via-[#ffb800] to-[#2ce6ff] transition-all duration-100"
                      style={{ width: `${gwPercent}%` }}
                    />
                  </div>
                </div>

                {/* F-L-U-X Letters */}
                <div className="flex items-center justify-between gap-1 mt-1.5">
                  {(['F', 'L', 'U', 'X'] as const).map((letter, idx) => (
                    <span
                      key={letter}
                      className={`flex-1 text-center font-display text-[11px] font-black py-0.5 rounded-sm border ${
                        hud.fluxLetters[idx]
                          ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900/80 border-slate-800 text-slate-600'
                      }`}
                    >
                      {letter}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM CORNERS: Touch / Mouse Flipper & Plunger Controls (edges only, center stays clear) */}
          <div className="flex items-end justify-between gap-2">
            <button
              type="button"
              onPointerDown={() => {
                audioRef.current?.ensureInitialized();
                physicsRef.current?.setLeftFlipper(true);
              }}
              onPointerUp={() => physicsRef.current?.setLeftFlipper(false)}
              onPointerLeave={() => physicsRef.current?.setLeftFlipper(false)}
              onPointerCancel={() => physicsRef.current?.setLeftFlipper(false)}
              className="pointer-events-auto px-4 py-3 rounded-md bg-[#070b1a]/85 border border-cyan-500/40 active:bg-cyan-500/30 text-xs font-display font-bold tracking-wider text-cyan-200 cursor-pointer md:opacity-75 hover:opacity-100"
            >
              ◀ FLIPPER SX
            </button>

            <div className="flex items-center gap-2">
              {hud.ballInShooterLane && (
                <button
                  type="button"
                  onPointerDown={() => {
                    audioRef.current?.ensureInitialized();
                    physicsRef.current?.setPlungerHeld(true);
                  }}
                  onPointerUp={() => physicsRef.current?.setPlungerHeld(false)}
                  onPointerLeave={() => physicsRef.current?.setPlungerHeld(false)}
                  onPointerCancel={() => physicsRef.current?.setPlungerHeld(false)}
                  className="pointer-events-auto px-4 py-3 rounded-md bg-[#ff5500]/90 border border-amber-300 text-xs font-display font-black tracking-wider text-[#070a18] cursor-pointer shadow-[0_0_18px_rgba(255,100,0,0.5)]"
                >
                  LANCIA {hud.plungerCharge > 0 ? `${Math.round(hud.plungerCharge * 100)}%` : ''}
                </button>
              )}

              <button
                type="button"
                onPointerDown={() => {
                  audioRef.current?.ensureInitialized();
                  physicsRef.current?.setRightFlipper(true);
                }}
                onPointerUp={() => physicsRef.current?.setRightFlipper(false)}
                onPointerLeave={() => physicsRef.current?.setRightFlipper(false)}
                onPointerCancel={() => physicsRef.current?.setRightFlipper(false)}
                className="pointer-events-auto px-4 py-3 rounded-md bg-[#070b1a]/85 border border-amber-500/40 active:bg-amber-500/30 text-xs font-display font-bold tracking-wider text-amber-200 cursor-pointer md:opacity-75 hover:opacity-100"
              >
                FLIPPER DX ▶
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#03050e]/80 p-4">
          <div className="w-full max-w-md rounded-lg bg-[#090f24] border-2 border-cyan-400/70 p-6 text-center shadow-[0_0_40px_rgba(44,230,255,0.25)]">
            <h2 className="font-display text-2xl font-black tracking-widest text-cyan-300 uppercase">
              Circuiti in Pausa
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Epoca attuale: <span className="font-bold text-emerald-400">{eraMeta.title}</span>
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-left bg-[#060916] p-3.5 rounded border border-slate-800">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Punteggio</div>
                <div className="font-led text-lg font-bold led-amber">
                  {hud.score.toLocaleString('it-IT')}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Record</div>
                <div className="font-led text-lg font-bold led-green">
                  {hud.highScore.toLocaleString('it-IT')}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="w-full py-3 rounded bg-cyan-400 hover:bg-cyan-300 text-[#050814] font-display font-black tracking-wider uppercase flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Riprendi Partita
              </button>
              <button
                type="button"
                onClick={handleStartGame}
                className="w-full py-2.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-display font-bold text-sm tracking-wider uppercase flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Ricomincia da 1985
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#03050e]/85 p-4">
          <div className="w-full max-w-md rounded-lg bg-[#090f24] border-2 border-[#ff6a00] p-6 text-center shadow-[0_0_45px_rgba(255,106,0,0.3)]">
            <div className="text-xs font-led font-bold tracking-[0.25em] text-[#ff6a00] uppercase">
              OUTATIME · FINE CORSA
            </div>
            <h2 className="mt-1 font-display text-3xl font-black tracking-wider text-white uppercase">
              PARTITA TERMINATA
            </h2>

            <div className="mt-5 space-y-2.5 bg-[#060916] p-4 rounded border border-slate-800 text-left">
              <div className="flex justify-between items-baseline">
                <span className="text-xs uppercase tracking-wider text-slate-400">Punteggio Finale</span>
                <span className="font-led text-2xl font-extrabold led-amber">
                  {hud.score.toLocaleString('it-IT')}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-xs uppercase tracking-wider text-slate-400">Record Assoluto</span>
                <span className="font-led text-lg font-bold led-green">
                  {hud.highScore.toLocaleString('it-IT')}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-800">
                <span className="text-xs uppercase tracking-wider text-slate-400">Velocità Massima</span>
                <span className="font-led text-base font-bold led-cyan">{hud.maxMphReached} MPH</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-xs uppercase tracking-wider text-slate-400">Salti Temporali</span>
                <span className="font-led text-base font-bold text-slate-100">
                  {hud.timeJumpsCompleted} ({eraMeta.era})
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartGame}
              className="mt-6 w-full py-3.5 rounded bg-gradient-to-r from-[#ff5500] to-[#ffb800] hover:brightness-110 text-[#050814] font-display font-black text-base tracking-widest uppercase flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              RIGIOCA (INVIO)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
