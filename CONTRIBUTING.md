# Como contribuir

A melhor ajuda agora é [instalar](docs/instalacao.md), usar e contar em uma issue o que não funcionou ou não ficou claro. / The best way to help now is to [install it](docs/installation.md), use it and tell us in an issue what failed or was unclear. English is welcome.

## Ambiente

Node na versão do `.nvmrc` e pnpm na versão do `package.json`.

```bash
pnpm install
pnpm format:check
pnpm lint
pnpm lint:styles
pnpm typecheck
pnpm build
pnpm test
pnpm test:web
pnpm check:licenses
pnpm check:audit
```

O CI roda os mesmos comandos.

Para rodar o Worker localmente, sem conta no Cloudflare:

```bash
pnpm build
cd apps/worker
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

A interface abre em `http://localhost:8787`. Para mudar as telas com recarga automática, deixe o Worker rodando e use `pnpm dev` em `apps/web`. Quem muda `src/db/schema.ts` roda `pnpm db:generate` e envia a migration junto.

## Enviar uma mudança

1. Abra uma issue antes de mudanças grandes.
2. Crie a branch `feature/<issue>-<descricao>` a partir de `dev` e abra o PR para `dev`.
3. Escreva commits em inglês, no padrão Conventional Commits.
4. Siga a [arquitetura](docs/03-arquitetura.md) e as regras de [interface](docs/04-interface.md).
5. Envie só código seu. Ao contribuir, você concorda em licenciá-lo sob a [MIT](LICENSE).

Falha de segurança não vai em issue: veja [SECURITY.md](SECURITY.md).
