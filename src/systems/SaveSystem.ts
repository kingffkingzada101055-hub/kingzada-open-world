import { Preferences } from '@capacitor/preferences';
import type { QualityTier } from '../renderer/GraphicsSettings';

/**
 * SaveSystem — persistência real via `@capacitor/preferences`, que funciona
 * tanto no APK Android (armazenamento nativo via SharedPreferences) quanto
 * na versão web (o próprio pacote tem uma implementação web que usa
 * localStorage por baixo — não precisa de nenhuma configuração extra).
 *
 * Em volta de cada chamada há um fallback manual para `localStorage` puro:
 * isso não deveria ser necessário com o Capacitor, mas como este código
 * nunca rodou de fato neste ambiente de build (sem navegador/display), o
 * fallback existe para que o jogo NUNCA trave por causa de erro de save —
 * na pior hipótese, o progresso simplesmente não persiste, e um aviso vai
 * pro console.
 */

export interface SaveData {
  version: 1;
  playerPosition: { x: number; y: number; z: number };
  gameHour: number;
  qualityTier: QualityTier;
  money: number;
  savedAtISO: string;
}

const SAVE_KEY = 'kingzada_save_v1';
const SETTINGS_KEY = 'kingzada_settings_v1';

export class SaveSystem {
  async save(data: Omit<SaveData, 'version' | 'savedAtISO'>): Promise<void> {
    const full: SaveData = { ...data, version: 1, savedAtISO: new Date().toISOString() };
    const json = JSON.stringify(full);
    try {
      await Preferences.set({ key: SAVE_KEY, value: json });
    } catch (err) {
      console.warn('[SaveSystem] Capacitor Preferences indisponível, usando localStorage como fallback.', err);
      try {
        localStorage.setItem(SAVE_KEY, json);
      } catch (err2) {
        console.error('[SaveSystem] Não foi possível salvar o progresso (localStorage também falhou).', err2);
      }
    }
  }

  async load(): Promise<SaveData | null> {
    try {
      const { value } = await Preferences.get({ key: SAVE_KEY });
      if (value) return JSON.parse(value) as SaveData;
    } catch (err) {
      console.warn('[SaveSystem] Capacitor Preferences indisponível ao carregar, tentando localStorage.', err);
    }
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? (JSON.parse(raw) as SaveData) : null;
    } catch {
      return null;
    }
  }

  async clear(): Promise<void> {
    try { await Preferences.remove({ key: SAVE_KEY }); } catch { /* ignorado — ver fallback abaixo */ }
    try { localStorage.removeItem(SAVE_KEY); } catch { /* sem storage disponível; nada a fazer */ }
  }

  /** Configurações separadas do progresso (ex.: nível gráfico) — persistem mesmo sem um "jogo salvo". */
  async saveSettings(settings: { qualityTier: QualityTier }): Promise<void> {
    const json = JSON.stringify(settings);
    try {
      await Preferences.set({ key: SETTINGS_KEY, value: json });
    } catch {
      try { localStorage.setItem(SETTINGS_KEY, json); } catch { /* sem storage disponível */ }
    }
  }

  async loadSettings(): Promise<{ qualityTier: QualityTier } | null> {
    try {
      const { value } = await Preferences.get({ key: SETTINGS_KEY });
      if (value) return JSON.parse(value);
    } catch { /* tenta fallback abaixo */ }
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}
