import { Engine } from './core/Engine';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Elemento #app não encontrado em index.html — build inválido.');
}

const engine = new Engine(appRoot);

engine.boot().catch((err) => {
  console.error('Falha ao iniciar o KINGZADA: OPEN WORLD', err);
  const status = document.getElementById('boot-status');
  if (status) {
    status.textContent = 'Erro ao iniciar — veja o console (F12) para detalhes.';
    status.style.color = '#ff6b6b';
  }
});

// Exposto para depuração manual no console do navegador durante desenvolvimento.
(window as any).__KINGZADA_ENGINE__ = engine;
