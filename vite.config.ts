import { defineConfig } from 'vite';

// Relative paths, so the built app can be hosted in any folder.
export default defineConfig({ base: './', server: { port: 5183 } });
