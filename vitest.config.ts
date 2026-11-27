import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        // Integration suites share one Postgres database; run files one at a time
        fileParallelism: false,
        include: ['server/**/*.test.ts', 'shared/**/*.test.ts'],
    },
});
