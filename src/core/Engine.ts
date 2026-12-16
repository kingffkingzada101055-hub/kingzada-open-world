import * as THREE from 'three';
import { Renderer } from '../renderer/Renderer';
import { QUALITY_PROFILES, detectRecommendedTier, type QualityTier } from '../renderer/GraphicsSettings';
import { PBRMaterialLibrary } from '../materials/PBRMaterialLibrary';
import { DayNightCycle } from '../lighting/DayNightCycle';
import { SectorManager } from '../world/SectorManager';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PlayerController } from '../characters/PlayerController';
import { NPCManager } from '../characters/NPCManager';
import { Vehicle, SPORTS_CAR_SPEC } from '../vehicles/Vehicle';
import { TrafficController } from '../vehicles/TrafficController';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { InputManager } from '../input/InputManager';
import { HUD } from '../ui/HUD';
import { WeatherSystem, type WeatherState } from '../weather/WeatherSystem';
import { SaveSystem } from '../systems/SaveSystem';

const BASE_FOG_NEAR = 80;
const AUTOSAVE_INTERVAL_SECONDS = 30;

/**
 * Engine — orquestra o loop principal: física em passo fixo, renderização em
 * passo variável (rAF), streaming de setores, NPCs, tráfego de IA, clima
 * dinâmico, e a transição jogador-a-pé <-> jogador-no-carro.
 *
 * Status desta entrega (ver README.md para a lista completa e honesta):
 * implementado — renderer/qualidade, materiais PBR, luz/sombra dia-noite,
 * streaming de quarteirões (SectorManager), física de personagem e veículo,
 * pedestres com IA simples, tráfego com IA (física real, não animação),
 * clima dinâmico com chuva e asfalto molhado, save persistente. Ainda não
 * implementado — polícia/procurado, missões, áudio, interiores.
 */
export class Engine {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: Renderer;
  private clock = new THREE.Clock();
  private frameId = 0;

  private materials!: PBRMaterialLibrary;
  private dayNight!: DayNightCycle;
  private sectors!: SectorManager;
  private npcManager!: NPCManager;
  private trafficController!: TrafficController;
  private weather!: WeatherSystem;
  private saveSystem = new SaveSystem();
  private physics!: PhysicsWorld;
  private player!: PlayerController;
  private vehicle!: Vehicle;
  private thirdPersonCamera: ThirdPersonCamera;
  private input: InputManager;
  private hud: HUD;

  private currentTier: QualityTier;
  private inVehicle = false;
  private fpsSmoothed = 60;
  private timeSinceAutosave = 0;
  private money = 0; // dinheiro fictício do jogo (item 24/29 do briefing) — sem uso de gameplay ainda, só persistido

  constructor(private container: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1500);
    const canvas = document.createElement('canvas');
    container.appendChild(canvas);
    this.renderer = new Renderer(canvas);

    this.currentTier = detectRecommendedTier();
    this.renderer.applyProfile(QUALITY_PROFILES[this.currentTier]);

    this.scene.background = new THREE.Color(0x87b4d8);
    this.scene.fog = new THREE.Fog(0x87b4d8, BASE_FOG_NEAR, QUALITY_PROFILES[this.currentTier].geometry.drawDistance);

    this.thirdPersonCamera = new ThirdPersonCamera(this.camera);
    this.input = new InputManager(canvas);
    this.hud = new HUD(container, this.input, (tier) => this.changeQualityTier(tier));
    this.hud.setQualityValue(this.currentTier);

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('beforeunload', () => { void this.saveProgress(); });
  }

  async boot(): Promise<void> {
    HUD.setBootProgress(0.08, 'carregando configurações salvas...');
    const savedSettings = await this.saveSystem.loadSettings();
    if (savedSettings?.qualityTier) {
      this.currentTier = savedSettings.qualityTier;
      this.renderer.applyProfile(QUALITY_PROFILES[this.currentTier]);
      this.hud.setQualityValue(this.currentTier);
    }
    const savedGame = await this.saveSystem.load();

    HUD.setBootProgress(0.2, 'carregando física (Rapier/WASM)...');
    this.physics = await PhysicsWorld.create(-9.81);
    this.physics.createStaticGroundPlane(3000, 3000);

    HUD.setBootProgress(0.35, 'sintetizando texturas PBR...');
    this.materials = new PBRMaterialLibrary(QUALITY_PROFILES[this.currentTier]);

    HUD.setBootProgress(0.45, 'construindo iluminação...');
    this.dayNight = new DayNightCycle(this.scene, this.camera, QUALITY_PROFILES[this.currentTier]);
    if (savedGame) this.dayNight.gameHour = savedGame.gameHour;

    HUD.setBootProgress(0.55, 'inicializando clima...');
    this.weather = new WeatherSystem(this.scene, this.camera);
    this.weather.setState('sol');

    HUD.setBootProgress(0.65, 'construindo o mundo (streaming de quarteirões)...');
    this.npcManager = new NPCManager();
    this.trafficController = new TrafficController(this.physics, this.materials, this.scene);
    this.sectors = new SectorManager(this.scene, this.physics, this.materials, this.npcManager, this.trafficController, 1, 1);
    const profile = QUALITY_PROFILES[this.currentTier];
    this.sectors.update(savedGame?.playerPosition.x ?? 0, { npcDensity: profile.npcDensity, trafficDensity: profile.vehicleTrafficDensity });

    HUD.setBootProgress(0.85, 'posicionando personagem e veículo...');
    const startPos = savedGame
      ? new THREE.Vector3(savedGame.playerPosition.x, savedGame.playerPosition.y, savedGame.playerPosition.z)
      : new THREE.Vector3(0, 1.2, 6);
    this.player = new PlayerController(this.physics, startPos);
    this.scene.add(this.player.mesh);
    this.money = savedGame?.money ?? 0;

    this.vehicle = new Vehicle(this.physics, SPORTS_CAR_SPEC, this.materials, startPos.clone().add(new THREE.Vector3(6, -0.2, -4)));
    this.scene.add(this.vehicle.group);

    HUD.setBootProgress(1.0, 'pronto.');
    this.hud.hideBootScreen();

    this.start();
  }

  private changeQualityTier(tier: QualityTier): void {
    this.currentTier = tier;
    const profile = QUALITY_PROFILES[tier];
    this.renderer.applyProfile(profile);
    this.materials.updateProfile(profile);
    this.dayNight.applyProfile(profile);
    this.scene.fog = new THREE.Fog(0x87b4d8, BASE_FOG_NEAR, profile.geometry.drawDistance);
    void this.saveSystem.saveSettings({ qualityTier: tier });
  }

  /** Troca manual de clima — exposta para debug via console (`__KINGZADA_ENGINE__.setWeather('tempestade')`) e pronta para um futuro gatilho de missão/horário. */
  setWeather(state: WeatherState): void {
    this.weather.setState(state);
  }

  private start(): void {
    this.clock.start();
    const loop = () => {
      this.frameId = requestAnimationFrame(loop);
      this.tick();
    };
    loop();
  }

  private tick(): void {
    const delta = Math.min(this.clock.getDelta(), 1 / 20);
    const elapsed = this.clock.getElapsedTime();
    const fps = 1 / Math.max(delta, 1e-6);
    this.fpsSmoothed = THREE.MathUtils.lerp(this.fpsSmoothed, fps, 0.1);

    const unified = this.input.read();
    this.thirdPersonCamera.addYawPitch(unified.lookDeltaX, unified.lookDeltaY);

    if (unified.enterExitVehiclePressed) this.toggleVehicle();

    this.physics.step(delta);

    const collidables = this.sectors.allCollidables;

    if (this.inVehicle) {
      this.vehicle.update({
        throttle: unified.vehicleThrottle,
        brake: unified.vehicleBrake,
        steer: unified.vehicleSteer,
        handbrake: unified.vehicleHandbrake
      }, delta);
      this.thirdPersonCamera.distance = 6.5;
      this.thirdPersonCamera.update(this.vehicle.position, collidables);
      this.hud.setSpeed(this.vehicle.speedKilometersPerHour);
    } else {
      this.player.update({
        moveX: unified.moveX,
        moveZ: unified.moveZ,
        run: unified.run,
        jumpPressed: unified.jumpPressed,
        cameraYaw: this.thirdPersonCamera.cameraYaw
      }, delta);
      this.thirdPersonCamera.distance = 5.5;
      this.thirdPersonCamera.update(this.player.position, collidables);
    }

    const playerPos = this.inVehicle ? this.vehicle.position : this.player.position;

    // --- streaming de setores: carrega/descarrega quarteirões em torno da posição X do jogador ---
    const profile = QUALITY_PROFILES[this.currentTier];
    this.sectors.update(playerPos.x, { npcDensity: profile.npcDensity, trafficDensity: profile.vehicleTrafficDensity });
    this.npcManager.update(delta, playerPos);
    this.trafficController.update(delta);

    // --- dia/noite ---
    this.dayNight.update(delta);
    const nightT = this.dayNight.isNight ? 1 : THREE.MathUtils.clamp(1 - (this.dayNight.gameHour > 12 ? 24 - this.dayNight.gameHour : this.dayNight.gameHour) / 6, 0, 1);
    this.sectors.applyNightIntensity(nightT);
    this.sectors.updateAnimations(elapsed);
    this.vehicle.setNightLights(this.dayNight.isNight);

    // --- clima: aplica molhadura do asfalto e neblina calculadas pelo WeatherSystem ---
    const weatherResult = this.weather.update(delta, elapsed, profile.geometry.drawDistance);
    this.sectors.applyWetness(weatherResult.wetness);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.far = weatherResult.fogFar;

    this.hud.updateMinimap(playerPos.x, playerPos.z, this.thirdPersonCamera.cameraYaw, this.sectors.blockLength);
    this.hud.updateHUDValues({ gameHour: this.dayNight.gameHour, fps: this.fpsSmoothed });

    // --- autosave periódico ---
    this.timeSinceAutosave += delta;
    if (this.timeSinceAutosave >= AUTOSAVE_INTERVAL_SECONDS) {
      this.timeSinceAutosave = 0;
      void this.saveProgress();
    }

    this.renderer.webgl.render(this.scene, this.camera);
  }

  private async saveProgress(): Promise<void> {
    const pos = this.inVehicle ? this.vehicle.position : this.player.position;
    await this.saveSystem.save({
      playerPosition: { x: pos.x, y: pos.y, z: pos.z },
      gameHour: this.dayNight.gameHour,
      qualityTier: this.currentTier,
      money: this.money
    });
  }

  private toggleVehicle(): void {
    const dist = this.player.position.distanceTo(this.vehicle.position);
    if (!this.inVehicle && dist < 3.5) {
      this.inVehicle = true;
      this.player.mesh.visible = false;
      this.hud.showVehicleHUD(true);
    } else if (this.inVehicle) {
      this.inVehicle = false;
      this.player.mesh.visible = true;
      this.hud.showVehicleHUD(false);
    }
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.resize(window.innerWidth, window.innerHeight);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.renderer.dispose();
    this.sectors?.dispose();
    this.weather?.dispose();
    this.physics.dispose();
  }
}
