import {replaceSocialMetadata} from './scripts/social-meta.mjs';

/** @type {import('vite').UserConfig} */
export default {
  base: './',
  plugins:[{name:'jumping-takashi-social-meta',transformIndexHtml:html=>replaceSocialMetadata(html)}],
  server: { watch: { ignored: ['**/.browser-qa/**', '**/.npm-cache/**', '**/artifacts/**'] } },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
};
