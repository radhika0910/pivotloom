import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: { index: 'src/react/index.ts', core: 'src/core/index.ts' },
      formats: ['es', 'cjs'],
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: {
        // Lets Next.js import the components straight from a server component.
        banner: (chunk) => (chunk.name === 'index' ? "'use client';" : ''),
      },
    },
    sourcemap: true,
    minify: false,
  },
});
