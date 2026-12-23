# ADR 0003: TypeScript em todo o projeto

- **Estado:** aceito
- **Data:** 2026-12-22

## Decisão

- TypeScript estrito no Worker, no Angular, na CLI e nos pacotes.
- Contratos em Zod, em `packages/contracts`, usados pela API e pela interface.
- Hono no backend: é pequeno e feito para Workers. Um framework maior traria injeção de dependência e tempo de inicialização sem ganho para um único Worker.
- Angular com `@shyland-dev/ui` no frontend.
- pnpm workspaces, sem outra ferramenta de monorepo.

## Consequências

Um erro de contrato aparece na compilação. As versões de TypeScript e Vitest seguem o que o Angular e o runtime de testes do Workers aceitam, como descrito na [arquitetura](../03-arquitetura.md).
