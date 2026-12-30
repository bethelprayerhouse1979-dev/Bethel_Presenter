import { defineConfig } from 'vite';

// The OBS browser source reuses the projector's announcement renderer under fixed file names.
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist/obs',
    emptyOutDir: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { announcement: 'src/obsAnnouncement.ts' },
      output: { entryFileNames: '[name].js', assetFileNames: '[name][extname]' },
    },
  },
});
