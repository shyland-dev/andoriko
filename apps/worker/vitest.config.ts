import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        d1Databases: { EMPTY_DB: 'empty', PREVIOUS_DB: 'previous' },
        bindings: {
          APP_URL: 'https://mail.example.com',
          ENCRYPTION_KEY: 'YW5kb3Jpa28tZGV2LWtleS1ub3QtZm9yLXByb2QtMDA=',
          PUSH_KEY:
            'BLZibxzOemjQ9KidpaZD0dNc4tWs-0bT5X7FGB7Bxnrry6PUC4OLVx2WgpXa5WglZsfMetdrdZzzSKpJQsacBhw.m34XLIegqaheKlY998hIZxnsaH7JGzghvU_wPFrZPDE',
          SETUP_CODE: 'TESTE-CODIGO-DE-USO-UNICO',
          MIGRATIONS: await readD1Migrations(`${import.meta.dirname}/migrations`),
        },
      },
    })),
  ],
  test: { name: 'worker', include: ['src/**/*.test.ts', 'test/**/*.test.ts'] },
});
