import { defineConfig } from 'eslint/config';

export default defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/.next-e2e/**',
      '**/out/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
    ],
  },
]);
