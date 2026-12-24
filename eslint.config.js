import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const ARCHITECTURE = 'Direção das dependências: docs/03-arquitetura.md.';

/** Impede chegar a outro pacote por caminho relativo, o que burlaria as regras abaixo. */
const otherPackageByPath = {
  regex: '^(\\.\\./)+(apps|packages|core|contracts|cli|worker|web)(/|$)',
  message: `Importe outro pacote pelo nome. ${ARCHITECTURE}`,
};

function restrictImports(files, regex, options = {}) {
  return {
    files,
    ...options,
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [otherPackageByPath, { regex, message: ARCHITECTURE }] },
      ],
    },
  };
}

export default defineConfig(
  globalIgnores(['**/dist/', '**/coverage/', '**/.angular/', '**/.wrangler/', 'spikes/']),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  // core não importa nada de fora; contracts, só o Zod. Os testes ficam livres para usar o Vitest.
  restrictImports(['packages/core/**/*.ts'], '^[^.]', { ignores: ['**/*.test.ts'] }),
  restrictImports(['packages/contracts/**/*.ts'], '^(?!zod(/|$))[^.]', {
    ignores: ['**/*.test.ts'],
  }),
  restrictImports(['packages/cli/**/*.ts'], '^@andoriko/(?!contracts(/|$))'),
  restrictImports(
    ['apps/web/**/*.ts'],
    '^(@andoriko/(?!contracts(/|$))|hono|drizzle-orm|cloudflare:)',
  ),
  restrictImports(['apps/worker/**/*.ts'], '^(@andoriko/(?!(core|contracts)(/|$))|@angular/)'),
);
