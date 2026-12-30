import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Hub serves Q-Apps from the node without CORS headers. Vite marks its script
 * and style tags `crossorigin`, which makes the browser ask for those headers
 * and leaves a blank screen, so the attribute is taken off.
 */
function withoutCrossorigin(): Plugin {
  return {
    name: 'without-crossorigin',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(/\s+crossorigin(?:=[^\s>]*)?/gi, ''),
    },
  };
}

/** Outside Hub, `npm run dev` reads from a local node (QCV_NODE=http://host:port for another). */
const NODE = process.env.QCV_NODE || 'http://127.0.0.1:12391';
const NODE_PATHS = ['/addresses', '/arbitrary', '/groups', '/names', '/transactions'];

export default defineConfig({
  plugins: [react(), withoutCrossorigin()],
  // Relative: the app is served from /render/APP/<its name>/.
  base: '',
  build: { target: 'es2020' },
  server: { proxy: Object.fromEntries(NODE_PATHS.map((p) => [p, { target: NODE, changeOrigin: true }])) },
  preview: { proxy: Object.fromEntries(NODE_PATHS.map((p) => [p, { target: NODE, changeOrigin: true }])) },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
