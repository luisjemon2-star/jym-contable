import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __APP_REPO__: JSON.stringify(process.env.APP_REPO || 'OWNER/jym-contable') },
  build: { outDir: 'dist', target: 'es2020' },
});
