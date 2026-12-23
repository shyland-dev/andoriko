# Andoriko: instruções do projeto

E-mail self-hosted para domínios próprios, no Cloudflare. MIT, da SHYLAND DEV. Repositório **público**.

Ler antes de qualquer tarefa: `docs/state.md`, `docs/01-planejamento.md` e a fase atual em `docs/fases/`. Para código, `docs/03-arquitetura.md`. Para telas, `docs/04-interface.md`.

## Origem do código

- Todo o código é original (`docs/adr/0001-licenca-e-origem-do-codigo.md`). Não consultar nem copiar código-fonte de outros clientes ou servidores de e-mail.
- Dependência nova precisa de justificativa no PR e de licença permitida.

## Commits e GitHub

- Commits, PRs, issues, comentários, merges e tags saem só no nome do `dudushy`, author e committer. Sem trailers de nenhum tipo e sem menção a ferramentas de IA, inclusive em nomes de branch.
- Mensagens em pt-BR, Conventional Commits, título curto.
- Branches permanentes: `prod`, `staging` e `dev`. Trabalho em `feature/<issue>-<descricao>` ou `feature/<descricao>`, com PR para `dev`.
- Merge só com ok do dono. Nunca push direto nas permanentes nem force push.

## Arquitetura

- TypeScript estrito. Código em inglês; comentários e documentação em pt-BR.
- `core` não importa nada de plataforma. SQL só nos repositories. Entrada externa sempre validada com Zod.
- Toda rota que toca em mensagem usa a função única de acesso e tem teste negativo.
- Consulta com lista de IDs usa o helper que respeita o limite de 100 parâmetros do D1.
- Migration já publicada nunca é editada.
- Simples e legível: sem abstração, refactor ou dependência sem benefício concreto.
- Decisão de arquitetura nova vira ADR curto em `docs/adr/`.

## Interface

- `@shyland-dev/ui` antes de qualquer componente novo.
- Medida só com `calc(var(--shy-responsive-unit) * N)`. CSS sem shorthands. Cores, fontes e motion só por tokens `--shy-*`.
- Tema escuro por padrão, com claro. Textos em pt-BR e inglês.
- Celular: botões só com ícone e menu hambúrguer. Desktop: rótulos longos.

## Dados e segredos

- Nunca commitar segredo, token, `.dev.vars` ou e-mail real. Testes usam mensagens fictícias e domínios reservados (`example.com`).
- Nunca registrar em log corpo, assunto, endereço completo, token ou cookie.
- Nada é criado ou alterado em conta Cloudflare sem autorização explícita do dono.

## Fim de cada PR

Lint, tipos, testes e build verdes. Conferir celular e desktop nos dois temas. Atualizar a documentação e sobrescrever `docs/state.md`.
