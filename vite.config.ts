import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@humanspeak/svelte-markdown')) return 'vendor-markdown';
          if (id.includes('node_modules/lucide-svelte')) return 'vendor-icons';
          if (id.includes('node_modules/svelte')) return 'vendor-svelte';
        },
      },
    },
  },
});
