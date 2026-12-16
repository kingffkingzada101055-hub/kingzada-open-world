import { defineConfig } from 'vite';

// Rapier3d-compat ships a WASM binary that Vite needs to treat as an asset,
// and the package itself must not be pre-bundled (esbuild chokes on top-level
// await inside the wasm init), so it's excluded from optimizeDeps.
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': '/src'
    }
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat']
  },
  assetsInclude: ['**/*.wasm', '**/*.glb', '**/*.gltf', '**/*.ktx2'],
  server: {
    host: true,
    port: 5173
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000
  }
});
