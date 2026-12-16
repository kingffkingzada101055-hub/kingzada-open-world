import type { InputManager } from '../input/InputManager';
import type { QualityTier } from '../renderer/GraphicsSettings';

/**
 * HUD — interface funcional mínima: minimapa (placeholder geométrico real,
 * não imagem estática), velocímetro, relógio do jogo, seletor de gráficos e
 * botões touch. Todo botão aqui dispara uma ação real no InputManager —
 * regra inegociável do briefing: nada de botão decorativo sem função.
 */
export class HUD {
  private root: HTMLDivElement;
  private speedEl!: HTMLDivElement;
  private clockEl!: HTMLDivElement;
  private fpsEl!: HTMLDivElement;
  private minimapCanvas!: HTMLCanvasElement;
  private qualitySelect!: HTMLSelectElement;
  private vehiclePanel!: HTMLDivElement;

  constructor(
    container: HTMLElement,
    private input: InputManager,
    private onQualityChange: (tier: QualityTier) => void
  ) {
    this.root = document.createElement('div');
    this.root.style.cssText = `
      position: absolute; inset: 0; pointer-events: none;
      font-family: 'Segoe UI', system-ui, sans-serif; color: #fff; user-select: none;
    `;
    container.appendChild(this.root);

    this.buildTopBar();
    this.buildMinimap();
    this.buildTouchControls();
    this.buildVehiclePanel();
  }

  private buildTopBar(): void {
    const bar = document.createElement('div');
    bar.style.cssText = `
      position: absolute; top: 12px; left: 12px; right: 12px;
      display: flex; justify-content: space-between; align-items: flex-start;
      font-size: 13px; text-shadow: 0 1px 3px rgba(0,0,0,0.8);
    `;

    this.clockEl = document.createElement('div');
    this.clockEl.style.cssText = 'background: rgba(0,0,0,0.35); padding: 6px 10px; border-radius: 6px;';
    this.clockEl.textContent = '07:30';
    bar.appendChild(this.clockEl);

    const right = document.createElement('div');
    right.style.cssText = 'display:flex; flex-direction:column; align-items:flex-end; gap:4px; pointer-events:auto;';

    this.fpsEl = document.createElement('div');
    this.fpsEl.style.cssText = 'background: rgba(0,0,0,0.35); padding: 4px 8px; border-radius: 6px; font-size: 11px; opacity: 0.8;';
    right.appendChild(this.fpsEl);

    this.qualitySelect = document.createElement('select');
    this.qualitySelect.style.cssText = 'background: rgba(0,0,0,0.55); color: #fff; border: 1px solid #444; border-radius: 6px; padding: 4px 6px; font-size: 12px;';
    const tiers: { value: QualityTier; label: string }[] = [
      { value: 'muito_baixo', label: 'Muito Baixo' },
      { value: 'baixo', label: 'Baixo' },
      { value: 'medio', label: 'Médio' },
      { value: 'alto', label: 'Alto' },
      { value: 'ultra', label: 'Ultra' }
    ];
    for (const t of tiers) {
      const opt = document.createElement('option');
      opt.value = t.value; opt.textContent = t.label;
      this.qualitySelect.appendChild(opt);
    }
    this.qualitySelect.addEventListener('change', () => this.onQualityChange(this.qualitySelect.value as QualityTier));
    right.appendChild(this.qualitySelect);

    bar.appendChild(right);
    this.root.appendChild(bar);
  }

  setQualityValue(tier: QualityTier): void {
    this.qualitySelect.value = tier;
  }

  private buildMinimap(): void {
    const wrap = document.createElement('div');
    wrap.style.cssText = `
      position: absolute; top: 56px; left: 12px; width: 120px; height: 120px;
      border-radius: 50%; overflow: hidden; border: 2px solid rgba(255,255,255,0.5);
      background: rgba(10,15,10,0.6);
    `;
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = 120; this.minimapCanvas.height = 120;
    wrap.appendChild(this.minimapCanvas);
    this.root.appendChild(wrap);
  }

  /** Desenha o minimapa de cima (posição do jogador + ruas do quarteirão atual). */
  updateMinimap(playerX: number, playerZ: number, facing: number, blockLength: number): void {
    const ctx = this.minimapCanvas.getContext('2d')!;
    const size = 120, scale = size / (blockLength * 1.3);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(20,30,20,0.9)';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-facing);
    ctx.translate(-playerX * scale, -playerZ * scale);

    // rua (faixa clara ao longo de x)
    ctx.fillStyle = '#555';
    ctx.fillRect(-blockLength * scale, -8, blockLength * 2 * scale, 16);

    ctx.restore();

    // seta do jogador sempre no centro, apontando pra frente
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(5, 6); ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  updateHUDValues(opts: { gameHour: number; fps: number; speedKmh?: number; grounded?: boolean }): void {
    const h = Math.floor(opts.gameHour);
    const m = Math.floor((opts.gameHour - h) * 60);
    this.clockEl.textContent = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    this.fpsEl.textContent = `${Math.round(opts.fps)} fps`;
  }

  private buildTouchControls(): void {
    if (!('ontouchstart' in window) && navigator.maxTouchPoints === 0) return;

    // joystick visual (lado esquerdo) — o input real já é lido por toque bruto no InputManager;
    // aqui só desenhamos o indicador visual acompanhando esse mesmo estado.
    const joyBase = document.createElement('div');
    joyBase.style.cssText = `
      position: absolute; left: 24px; bottom: 90px; width: 110px; height: 110px;
      border-radius: 50%; background: rgba(255,255,255,0.08); border: 2px solid rgba(255,255,255,0.25);
    `;
    this.root.appendChild(joyBase);

    const joyStick = document.createElement('div');
    joyStick.style.cssText = `
      position: absolute; left: 24px; bottom: 90px; width: 110px; height: 110px;
      pointer-events: none;
    `;
    const dot = document.createElement('div');
    dot.style.cssText = `
      position: absolute; left: 35px; top: 35px; width: 40px; height: 40px; border-radius: 50%;
      background: rgba(255,255,255,0.4);
    `;
    joyStick.appendChild(dot);
    this.root.appendChild(joyStick);

    const animateJoystick = () => {
      const v = this.input.joystickVisual;
      if (v.active) {
        const dx = v.current.x - v.origin.x, dy = v.current.y - v.origin.y;
        const len = Math.hypot(dx, dy) || 1;
        const clamped = Math.min(len, v.radius);
        dot.style.transform = `translate(${(dx / len) * clamped}px, ${(dy / len) * clamped}px)`;
      } else {
        dot.style.transform = 'translate(0,0)';
      }
      requestAnimationFrame(animateJoystick);
    };
    animateJoystick();

    const buttonStyle = `
      position: absolute; width: 64px; height: 64px; border-radius: 50%;
      background: rgba(255,255,255,0.12); border: 2px solid rgba(255,255,255,0.3);
      color: #fff; font-size: 11px; display: flex; align-items: center; justify-content: center;
      pointer-events: auto; text-align: center;
    `;

    const makeButton = (label: string, right: number, bottom: number, action: 'run' | 'jump' | 'interact' | 'vehicleToggle') => {
      const btn = document.createElement('div');
      btn.style.cssText = buttonStyle + `right: ${right}px; bottom: ${bottom}px;`;
      btn.textContent = label;
      btn.addEventListener('touchstart', (e) => { e.preventDefault(); this.input.setTouchButton(action, true); btn.style.background = 'rgba(255,255,255,0.35)'; });
      btn.addEventListener('touchend', (e) => { e.preventDefault(); this.input.setTouchButton(action, false); btn.style.background = 'rgba(255,255,255,0.12)'; });
      this.root.appendChild(btn);
      return btn;
    };

    makeButton('Pular', 24, 170, 'jump');
    makeButton('Correr', 100, 90, 'run');
    makeButton('Usar', 24, 90, 'interact');
    makeButton('Veículo', 160, 170, 'vehicleToggle');
  }

  private buildVehiclePanel(): void {
    this.vehiclePanel = document.createElement('div');
    this.vehiclePanel.style.cssText = `
      position: absolute; bottom: 24px; right: 24px; display: none;
      flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: none;
    `;
    const speed = document.createElement('div');
    speed.id = 'speed-readout';
    speed.style.cssText = 'font-size: 32px; font-weight: 300; text-shadow: 0 2px 6px rgba(0,0,0,0.8);';
    speed.textContent = '0 km/h';
    this.vehiclePanel.appendChild(speed);
    this.root.appendChild(this.vehiclePanel);
    this.speedEl = speed;
  }

  showVehicleHUD(show: boolean): void {
    this.vehiclePanel.style.display = show ? 'flex' : 'none';
  }

  setSpeed(kmh: number): void {
    this.speedEl.textContent = `${Math.max(0, Math.round(kmh))} km/h`;
  }

  hideBootScreen(): void {
    const boot = document.getElementById('boot-screen');
    if (boot) {
      boot.style.transition = 'opacity 0.5s ease';
      boot.style.opacity = '0';
      setTimeout(() => boot.remove(), 500);
    }
  }

  static setBootProgress(fraction: number, statusText: string): void {
    const fill = document.getElementById('boot-fill');
    const status = document.getElementById('boot-status');
    if (fill) fill.style.width = `${Math.round(fraction * 100)}%`;
    if (status) status.textContent = statusText;
  }
}
