import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], server: { watch: { ignored: ['**/.runtime/**', '**/release/**', '**/.playwright-cli/**'] } }, build: { rollupOptions: { output: { manualChunks: { math: ['katex'], ui: ['react', 'react-dom/client', 'lucide-react'] } } } } });
