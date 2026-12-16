/**
 * InputManager — unifica teclado+mouse (desktop/web) e touch (Android/mobile
 * web) numa única interface de leitura. Isso cobre os itens 30 e 32 do
 * briefing (controles touch: joystick virtual, câmera por arraste, botões) e
 * a versão web (teclado).
 */

export interface UnifiedInput {
  moveX: number;      // -1..1
  moveZ: number;      // -1..1
  run: boolean;
  jumpPressed: boolean;
  lookDeltaX: number;  // acumulado desde o último read()
  lookDeltaY: number;
  interactPressed: boolean;
  enterExitVehiclePressed: boolean;
  vehicleThrottle: number; // 0..1
  vehicleBrake: number;    // 0..1
  vehicleSteer: number;    // -1..1
  vehicleHandbrake: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private jumpQueued = false;
  private interactQueued = false;
  private vehicleToggleQueued = false;

  // estado de joystick virtual (touch)
  private joystickActive = false;
  private joystickId: number | null = null;
  private joystickOrigin = { x: 0, y: 0 };
  private joystickCurrent = { x: 0, y: 0 };
  private readonly joystickRadius = 60;

  private lookTouchId: number | null = null;
  private lastLookTouch = { x: 0, y: 0 };

  private touchButtons: Record<string, boolean> = { run: false, jump: false, interact: false, vehicleToggle: false };
  private touchVehicle = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  constructor(private root: HTMLElement) {
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    root.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === root) {
        this.lookDeltaX += e.movementX * 0.0025;
        this.lookDeltaY += e.movementY * 0.0025;
      }
    });
    root.addEventListener('click', () => {
      if (!this.isTouchDevice()) root.requestPointerLock?.();
    });

    if (this.isTouchDevice()) this.setupTouch();
  }

  private isTouchDevice(): boolean {
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  /** Cria a camada de touch: metade esquerda da tela = joystick de movimento, direita = olhar/câmera. */
  private setupTouch(): void {
    this.root.addEventListener('touchstart', (e) => {
      for (const touch of Array.from(e.changedTouches)) {
        const isLeftSide = touch.clientX < window.innerWidth / 2;
        if (isLeftSide && this.joystickId === null) {
          this.joystickId = touch.identifier;
          this.joystickActive = true;
          this.joystickOrigin = { x: touch.clientX, y: touch.clientY };
          this.joystickCurrent = { x: touch.clientX, y: touch.clientY };
        } else if (!isLeftSide && this.lookTouchId === null) {
          this.lookTouchId = touch.identifier;
          this.lastLookTouch = { x: touch.clientX, y: touch.clientY };
        }
      }
    }, { passive: true });

    this.root.addEventListener('touchmove', (e) => {
      for (const touch of Array.from(e.changedTouches)) {
        if (touch.identifier === this.joystickId) {
          this.joystickCurrent = { x: touch.clientX, y: touch.clientY };
        } else if (touch.identifier === this.lookTouchId) {
          const dx = touch.clientX - this.lastLookTouch.x;
          const dy = touch.clientY - this.lastLookTouch.y;
          this.lookDeltaX += dx * 0.0035;
          this.lookDeltaY += dy * 0.0035;
          this.lastLookTouch = { x: touch.clientX, y: touch.clientY };
        }
      }
    }, { passive: true });

    const clearTouch = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches)) {
        if (touch.identifier === this.joystickId) {
          this.joystickId = null;
          this.joystickActive = false;
          this.joystickCurrent = { ...this.joystickOrigin };
        }
        if (touch.identifier === this.lookTouchId) this.lookTouchId = null;
      }
    };
    this.root.addEventListener('touchend', clearTouch);
    this.root.addEventListener('touchcancel', clearTouch);
  }

  /** Chamado pela HUD quando os botões touch (correr/pular/interagir) são pressionados. */
  setTouchButton(name: 'run' | 'jump' | 'interact' | 'vehicleToggle', pressed: boolean): void {
    this.touchButtons[name] = pressed;
    if (name === 'jump' && pressed) this.jumpQueued = true;
    if (name === 'interact' && pressed) this.interactQueued = true;
    if (name === 'vehicleToggle' && pressed) this.vehicleToggleQueued = true;
  }

  setTouchVehicleControls(throttle: number, brake: number, steer: number, handbrake: boolean): void {
    this.touchVehicle = { throttle, brake, steer, handbrake };
  }

  private joystickVector(): { x: number; y: number } {
    if (!this.joystickActive) return { x: 0, y: 0 };
    let dx = this.joystickCurrent.x - this.joystickOrigin.x;
    let dy = this.joystickCurrent.y - this.joystickOrigin.y;
    const len = Math.hypot(dx, dy);
    if (len > this.joystickRadius) {
      dx = (dx / len) * this.joystickRadius;
      dy = (dy / len) * this.joystickRadius;
    }
    return { x: dx / this.joystickRadius, y: dy / this.joystickRadius };
  }

  /** Lê o estado atual e CONSOME os deltas acumulados (chamado uma vez por frame). */
  read(): UnifiedInput {
    const kb = {
      moveX: (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0),
      moveZ: (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0),
      run: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jump: this.keys.has('Space')
    };

    const joy = this.joystickVector();
    const moveX = kb.moveX !== 0 ? kb.moveX : joy.x;
    const moveZ = kb.moveZ !== 0 ? kb.moveZ : -joy.y;

    const result: UnifiedInput = {
      moveX,
      moveZ,
      run: kb.run || this.touchButtons.run,
      jumpPressed: this.jumpQueued || kb.jump,
      lookDeltaX: this.lookDeltaX,
      lookDeltaY: this.lookDeltaY,
      interactPressed: this.interactQueued || this.keys.has('KeyE'),
      enterExitVehiclePressed: this.vehicleToggleQueued || this.keys.has('KeyF'),
      vehicleThrottle: Math.max(kb.moveZ > 0 ? 1 : 0, this.touchVehicle.throttle),
      vehicleBrake: Math.max(kb.moveZ < 0 ? 1 : 0, this.touchVehicle.brake),
      vehicleSteer: kb.moveX !== 0 ? kb.moveX : this.touchVehicle.steer,
      vehicleHandbrake: this.keys.has('Space') || this.touchVehicle.handbrake
    };

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.jumpQueued = false;
    this.interactQueued = false;
    this.vehicleToggleQueued = false;

    return result;
  }

  get joystickVisual() {
    return { active: this.joystickActive, origin: this.joystickOrigin, current: this.joystickCurrent, radius: this.joystickRadius };
  }
}
