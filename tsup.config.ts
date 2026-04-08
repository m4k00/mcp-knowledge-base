import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/cli.ts'],
  format: ['cjs'],
  target: 'node18',
  sourcemap: true,
  clean: true,
  shims: true,
});
