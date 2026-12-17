import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BALL_RADIUS, TABLE_TILT_RAD } from './constants';
import { createPinballCabinetAndPlayfield, TableAssemblyRig } from './models';
import { PinballPhysics } from './physics';
import {
  BackboxScreenController,
  createBackboxScreen,
  createBrushedSteelRoughnessTexture,
  createClockDialTexture,
  createOutatimePlateTexture,
  createPlayfieldTexture,
} from './textures';
import { CameraPreset, HudSnapshot, ParticleBurstEvent } from './types';

// Module-scope reusable vectors (zero GC in tick)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _ballRotAxis = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

function detectSoftwareWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class PinballSceneController {
  private container: HTMLElement;
  private physics: PinballPhysics;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private rig: TableAssemblyRig;
  private backboxScreen: BackboxScreenController;
  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballGeo: THREE.SphereGeometry;
  private ballMatNormal: THREE.MeshPhysicalMaterial;
  private ballMatFlux: THREE.MeshPhysicalMaterial;

  // Dynamic lights
  private fluxPointLight: THREE.PointLight;
  private deloreanSpotLight: THREE.PointLight;
  private dirLight: THREE.DirectionalLight;

  // Pooled sparks InstancedMesh
  private readonly MAX_SPARKS = 180;
  private sparks: SparkParticle[] = [];
  private sparkInstanced: THREE.InstancedMesh;
  private sparkDummy = new THREE.Object3D();

  // Textures to dispose
  private disposableTextures: THREE.Texture[] = [];

  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudSyncTimer = 0;
  private frameId = 0;
  private disposed = false;

  // Camera smooth state
  private currentCamLook = new THREE.Vector3(0, 0.4, 1.5);
  private doorOpenSmooth = 0;
  private hoverFoldSmooth = 0;

  constructor(
    container: HTMLElement,
    physics: PinballPhysics,
    onHudUpdate: (hud: HudSnapshot) => void,
  ) {
    this.container = container;
    this.physics = physics;
    this.onHudUpdate = onHudUpdate;

    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050814);
    this.scene.fog = new THREE.FogExp2(0x050814, 0.018);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 160);
    this.camera.position.set(0, 14.8, 16.5);
    this.camera.lookAt(this.currentCamLook);

    // Studio Environment Map (RoomEnvironment) subtle for DeLorean/chrome ball only
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.32;
    this.disposableTextures.push(envTex);
    pmrem.dispose();

    // Balanced 3-Point Studio Rig (no side strip glare on borders)
    const hemi = new THREE.HemisphereLight(0x74b8ff, 0x160f29, 0.42);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight(0xfff1dd, 1.15);
    this.dirLight.position.set(8, 18, 10);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -9;
    this.dirLight.shadow.camera.right = 9;
    this.dirLight.shadow.camera.top = 13;
    this.dirLight.shadow.camera.bottom = -13;
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 42;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight);

    const rimLight = new THREE.DirectionalLight(0x2ce6ff, 0.25);
    rimLight.position.set(-10, 10, -14);
    this.scene.add(rimLight);

    // Procedural Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const playfieldTex = createPlayfieldTexture(maxAniso);
    const brushedRoughTex = createBrushedSteelRoughnessTexture();
    const plateTex = createOutatimePlateTexture(maxAniso);
    const clockDialTex = createClockDialTexture(maxAniso);
    this.backboxScreen = createBackboxScreen(maxAniso);
    this.disposableTextures.push(
      playfieldTex,
      brushedRoughTex,
      plateTex,
      clockDialTex,
      this.backboxScreen.texture,
    );

    // Pinball Cabinet + Table Assembly tilted at 6.5°
    this.rig = createPinballCabinetAndPlayfield(
      playfieldTex,
      brushedRoughTex,
      plateTex,
      clockDialTex,
      this.backboxScreen.texture,
      this.isSoftwareGl,
    );
    this.rig.tableGroup.rotation.x = TABLE_TILT_RAD;
    this.scene.add(this.rig.tableGroup);

    // Dynamic Flux & DeLorean Point Lights inside tableGroup
    this.fluxPointLight = new THREE.PointLight(0x2ce6ff, 1.5, 11, 2.0);
    this.fluxPointLight.position.set(-0.45, 1.5, -5.2);
    this.rig.tableGroup.add(this.fluxPointLight);

    this.deloreanSpotLight = new THREE.PointLight(0xff7b29, 1.4, 9, 2.0);
    this.deloreanSpotLight.position.set(-2.5, 1.6, -2.5);
    this.rig.tableGroup.add(this.deloreanSpotLight);

    // Subtle Arcade Floor Grid below cabinet
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0x060916, roughness: 0.7, metalness: 0.2 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -8.9;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Shared Ball Geometry & Chrome/Flux Materials
    this.ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
    this.ballMatNormal = new THREE.MeshPhysicalMaterial({
      color: 0xeef4fa,
      metalness: 0.98,
      roughness: 0.08,
      clearcoat: 1.0,
      envMapIntensity: 1.5,
    });
    this.ballMatFlux = new THREE.MeshPhysicalMaterial({
      color: 0x72e6ff,
      metalness: 0.9,
      roughness: 0.1,
      clearcoat: 1.0,
      envMapIntensity: 1.4,
    });

    // Pooled Spark InstancedMesh inside tableGroup
    const sparkGeo = new THREE.OctahedronGeometry(0.06, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, this.MAX_SPARKS);
    this.sparkInstanced.frustumCulled = false;
    this.rig.tableGroup.add(this.sparkInstanced);

    for (let i = 0; i < this.MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0x2ce6ff),
      });
      this.sparkDummy.position.set(0, -20, 0);
      this.sparkDummy.scale.setScalar(0.001);
      this.sparkDummy.updateMatrix();
      this.sparkInstanced.setMatrixAt(i, this.sparkDummy.matrix);
      this.sparkInstanced.setColorAt(i, new THREE.Color(0x2ce6ff));
    }
    this.sparkInstanced.instanceMatrix.needsUpdate = true;
    if (this.sparkInstanced.instanceColor) this.sparkInstanced.instanceColor.needsUpdate = true;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.startLoop();
  }

  public spawnBurst(burst: ParticleBurstEvent): void {
    let spawned = 0;
    for (let i = 0; i < this.MAX_SPARKS && spawned < burst.count; i++) {
      const p = this.sparks[i];
      if (!p.active) {
        p.active = true;
        p.x = burst.x;
        p.y = burst.y;
        p.z = burst.z;
        const theta = Math.random() * Math.PI * 2;
        const spd = burst.speed * (0.4 + Math.random() * 0.8);
        p.vx = Math.cos(theta) * spd;
        p.vy = 2.0 + Math.random() * burst.speed * 0.65;
        p.vz = Math.sin(theta) * spd;
        p.maxLife = 0.28 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.color.setHex(burst.color);
        spawned++;
      }
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      this.physics.step(dt);
      const vis = this.physics.getVisualState();
      const hud = this.physics.getHudSnapshot();

      this.syncSceneToPhysics(vis, hud, dt);
      this.updateCamera(hud.phase, hud.cameraPreset, vis, dt);

      this.hudSyncTimer += dt;
      if (this.hudSyncTimer >= 0.045) {
        this.hudSyncTimer = 0;
        this.onHudUpdate(hud);
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private syncSceneToPhysics(
    vis: ReturnType<PinballPhysics['getVisualState']>,
    hud: HudSnapshot,
    dt: number,
  ): void {
    // 1. Nudge offset + shake on cabinet
    this.rig.tableGroup.position.set(
      vis.nudgeOffset.x * 0.25 + (Math.random() - 0.5) * vis.tableShake * 0.14,
      (Math.random() - 0.5) * vis.tableShake * 0.08,
      vis.nudgeOffset.z * 0.25,
    );

    // 2. Sync Pinballs (create/remove meshes only when ball count changes)
    const activeIds = new Set<number>();
    for (const b of vis.balls) {
      activeIds.add(b.id);
      let mesh = this.ballMeshes.get(b.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.ballGeo, b.isFluxCharged ? this.ballMatFlux : this.ballMatNormal);
        mesh.castShadow = !this.isSoftwareGl;
        this.rig.ballsGroup.add(mesh);
        this.ballMeshes.set(b.id, mesh);
      }
      mesh.material = b.isFluxCharged || vis.timeTravelActive ? this.ballMatFlux : this.ballMatNormal;
      mesh.position.set(b.x, b.y, b.z);

      // Realistic rolling rotation from velocity
      const spd = Math.hypot(b.vx, b.vz);
      if (spd > 0.05) {
        _ballRotAxis.set(b.vz / spd, 0, -b.vx / spd);
        mesh.rotateOnWorldAxis(_ballRotAxis, (spd * dt) / BALL_RADIUS);
      }
    }

    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.rig.ballsGroup.remove(mesh);
        this.ballMeshes.delete(id);
      }
    }

    // 3. Flippers & Plunger
    this.rig.leftFlipperPivot.rotation.y = -vis.leftFlipperAngle;
    this.rig.rightFlipperPivot.rotation.y = -vis.rightFlipperAngle;
    this.rig.plungerTip.position.z = 8.95 + vis.plungerCompression * 0.92;

    // 4. Pop Bumpers (mechanical pop only, zero flashing lights)
    vis.bumperPopTimers.forEach((t, idx) => {
      const rig = this.rig.bumperRigs[idx];
      rig.skirtMesh.position.y = 0.22 - t * 0.10;
    });

    // 5. Slingshots (physical rubber kick only, zero flashing lights)

    // 6. Drop Targets
    vis.leftDropTargetsDown.forEach((down, idx) => {
      const targetY = down ? -0.34 : 0.28;
      this.rig.leftDropMeshes[idx].position.y = THREE.MathUtils.damp(
        this.rig.leftDropMeshes[idx].position.y,
        targetY,
        24,
        dt,
      );
    });
    vis.rightDropTargetsDown.forEach((down, idx) => {
      const targetY = down ? -0.34 : 0.28;
      this.rig.rightDropMeshes[idx].position.y = THREE.MathUtils.damp(
        this.rig.rightDropMeshes[idx].position.y,
        targetY,
        24,
        dt,
      );
    });

    // 7. Spinner
    this.rig.spinnerPlate.rotation.x = vis.spinnerAngle;

    // 8. Back to the Future Physical Props (Plutonium Rods, 2015 Hoverboard, 1985 Skateboard)
    vis.rolloverLit.forEach((lit, idx) => {
      const rod = this.rig.rolloverRods[idx];
      const targetY = lit ? 0.62 : 0.44;
      rod.position.y = THREE.MathUtils.damp(rod.position.y, targetY, 14, dt);
      if (lit) rod.rotation.y += dt * 2.2;
    });

    const hoverTargetY = vis.kickbackActive ? 0.14 + Math.sin(this.elapsed * 3.5) * 0.025 : 0.03;
    this.rig.hoverboardKickback.position.y = THREE.MathUtils.damp(
      this.rig.hoverboardKickback.position.y,
      hoverTargetY,
      10,
      dt,
    );
    this.rig.hoverboardKickback.rotation.z = vis.kickbackActive ? Math.sin(this.elapsed * 2.5) * 0.08 : 0;

    const skateTargetY = vis.ballSaveActive ? 0.09 : 0.03;
    this.rig.skateboardSave.position.y = THREE.MathUtils.damp(
      this.rig.skateboardSave.position.y,
      skateTargetY,
      10,
      dt,
    );

    // 9. DeLorean DMC-12 Gullwing Doors & Hover Wheels (no flashing lights)
    const targetDoor = vis.timeTravelActive || vis.deloreanPulse > 0.2 ? 0.88 : 0;
    this.doorOpenSmooth = THREE.MathUtils.damp(this.doorOpenSmooth, targetDoor, 7, dt);
    this.rig.deloreanRig.leftDoorPivot.rotation.z = -this.doorOpenSmooth;
    this.rig.deloreanRig.rightDoorPivot.rotation.z = this.doorOpenSmooth;

    const targetHover = vis.hoverModeActive || hud.era === '2015' ? 1 : 0;
    this.hoverFoldSmooth = THREE.MathUtils.damp(this.hoverFoldSmooth, targetHover, 6, dt);
    this.rig.deloreanRig.wheelPivots.forEach((wp, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      wp.rotation.z = side * (this.hoverFoldSmooth * (Math.PI / 2));
      this.rig.deloreanRig.hoverGlowMeshes[idx].visible = this.hoverFoldSmooth > 0.45;
    });

    // Hover float height
    this.rig.deloreanRig.group.position.y =
      0.02 + this.hoverFoldSmooth * (0.18 + Math.sin(this.elapsed * 4.5) * 0.04);

    // Steady non-blinking Flux Capacitor core scale
    this.rig.fluxRig.coreMesh.scale.setScalar(0.9 + vis.fluxChargeNorm * 0.35);
    this.fluxPointLight.intensity = 0.85;
    this.deloreanSpotLight.intensity = 0.9;

    // 10. Backbox Time Circuits Texture Update
    this.backboxScreen.update(
      hud.score,
      hud.mph,
      hud.era,
      hud.destinationEra,
      hud.timeTravelActive,
    );

    // 11. Pooled Spark Particles
    let anySparkUpdated = false;
    for (let i = 0; i < this.MAX_SPARKS; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      anySparkUpdated = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.sparkDummy.position.set(0, -20, 0);
        this.sparkDummy.scale.setScalar(0.001);
        this.sparkDummy.updateMatrix();
        this.sparkInstanced.setMatrixAt(i, this.sparkDummy.matrix);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = (p.life / p.maxLife) * 1.3;
      this.sparkDummy.position.set(p.x, p.y, p.z);
      this.sparkDummy.rotation.set(this.elapsed * 6 + i, this.elapsed * 4, 0);
      this.sparkDummy.scale.setScalar(scale);
      this.sparkDummy.updateMatrix();
      this.sparkInstanced.setMatrixAt(i, this.sparkDummy.matrix);
      this.sparkInstanced.setColorAt(i, p.color);
    }
    if (anySparkUpdated) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
      if (this.sparkInstanced.instanceColor) this.sparkInstanced.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(
    phase: HudSnapshot['phase'],
    preset: CameraPreset,
    vis: ReturnType<PinballPhysics['getVisualState']>,
    dt: number,
  ): void {
    const aspect = this.camera.aspect || 1.6;
    const narrowFactor = aspect < 1.1 ? (1.1 - aspect) * 6.5 : 0;

    if (phase === 'title') {
      // Atmospheric slow sweeping showcase over the DeLorean & Backbox
      const panX = Math.sin(this.elapsed * 0.35) * 4.2;
      const panZ = 12.8 + Math.cos(this.elapsed * 0.25) * 1.8 + narrowFactor;
      _camTargetPos.set(panX, 10.6, panZ);
      _camTargetLook.set(-0.5, 0.7, -1.8);
    } else if (preset === 'arcade') {
      _camTargetPos.set(0, 14.8 + narrowFactor * 0.65, 16.4 + narrowFactor);
      _camTargetLook.set(-0.2, 0.2, 1.35);
    } else if (preset === 'dynamic') {
      const leadBall = vis.balls[0];
      const bx = leadBall ? leadBall.x * 0.24 : 0;
      const bz = leadBall ? leadBall.z * 0.25 : 0;
      _camTargetPos.set(bx, 13.0 + narrowFactor * 0.5, 14.6 + bz * 0.45 + narrowFactor);
      _camTargetLook.set(bx * 0.5, 0.3, bz * 0.6 + 0.8);
    } else if (preset === 'closeup') {
      _camTargetPos.set(0, 12.2 + narrowFactor * 0.5, 13.0 + narrowFactor);
      _camTargetLook.set(-0.2, 0.25, 2.2);
    } else {
      // clocktower / angled cinematic view
      _camTargetPos.set(-4.2, 13.4 + narrowFactor * 0.5, 15.2 + narrowFactor);
      _camTargetLook.set(0.2, 0.6, -0.4);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 4.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 4.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 4.5, dt);

    this.currentCamLook.x = THREE.MathUtils.damp(this.currentCamLook.x, _camTargetLook.x, 4.5, dt);
    this.currentCamLook.y = THREE.MathUtils.damp(this.currentCamLook.y, _camTargetLook.y, 4.5, dt);
    this.currentCamLook.z = THREE.MathUtils.damp(this.currentCamLook.z, _camTargetLook.z, 4.5, dt);

    // Add decaying camera shake on heavy impacts
    if (vis.tableShake > 0.01) {
      _tmpVec.set(
        this.currentCamLook.x + (Math.random() - 0.5) * vis.tableShake * 0.16,
        this.currentCamLook.y + (Math.random() - 0.5) * vis.tableShake * 0.12,
        this.currentCamLook.z,
      );
      this.camera.lookAt(_tmpVec);
    } else {
      this.camera.lookAt(this.currentCamLook);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });

    this.disposableTextures.forEach((t) => t.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
