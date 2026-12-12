import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __APP_BUILD__: JSON.stringify((process.env.GITHUB_SHA || 'local').slice(0, 7)), __APP_REPO__: JSON.stringify(process.env.APP_REPO || 'OWNER/jym-contable') },
  base: './', // rutas relativas: sirve igual en la app Android y en la web (GitHub Pages)
  build: { outDir: 'dist', target: 'es2020' },
});
