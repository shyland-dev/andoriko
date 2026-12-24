# Como contribuir

O projeto está no começo. A melhor ajuda agora é comentar o [planejamento](docs/01-planejamento.md) em uma issue. / The project is at an early stage. The best way to help now is to comment on the plan in an issue. English is welcome.

## Ambiente

Node na versão do `.nvmrc` e pnpm na versão do `package.json`.

```bash
pnpm install
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:licenses
pnpm check:audit
```

O CI roda os mesmos comandos.

Para rodar o Worker localmente, sem conta no Cloudflare:

```bash
cd apps/worker
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

`http://localhost:8787/api/health` deve responder `ok`. Quem muda `src/db/schema.ts` roda `pnpm db:generate` e envia a migration junto.

## Enviar uma mudança

1. Abra uma issue antes de mudanças grandes.
2. Crie a branch `feature/<issue>-<descricao>` a partir de `dev` e abra o PR para `dev`.
3. Escreva commits em pt-BR, no padrão Conventional Commits.
4. Siga a [arquitetura](docs/03-arquitetura.md) e as regras de [interface](docs/04-interface.md).
5. Envie só código seu. Ao contribuir, você concorda em licenciá-lo sob a [MIT](LICENSE).

Falha de segurança não vai em issue: veja [SECURITY.md](SECURITY.md).
