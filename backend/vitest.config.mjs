import { defineConfig } from 'vitest/config';

// Replaces the "jest" block in package.json, setting for setting:
//   testEnvironment: node  -> environment: 'node'
//   testTimeout: 20000     -> testTimeout and hookTimeout: 20000 (Jest applied it to hooks too)
//   --runInBand            -> fileParallelism: false (the files share one MongoDB database)
//   describe/test/expect   -> globals: true, so the test files stay exactly as they were
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
