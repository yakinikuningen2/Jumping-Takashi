/** @type {import('vite').UserConfig} */
export default {
  base: './',
  server: { watch: { ignored: ['**/.browser-qa/**', '**/.npm-cache/**', '**/artifacts/**'] } },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
};
