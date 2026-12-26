# F1: fundação

Objetivo: instalar do zero em uma conta Cloudflare, criar o dono e entrar, no celular e no desktop.

Recursos: S01, S02, S03, S05, P01, P04, P06, P07 e P08 de [02-funcionalidades.md](../02-funcionalidades.md).

## PRs

| #   | Branch                          | Entrega                                                                                                       | Pronto quando                                                                                      |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | `feature/f1-monorepo-e-ci`      | pnpm workspaces, TypeScript estrito, ESLint, Prettier, Vitest, CI com checagem de licenças e vulnerabilidades | Um PR com `any`, importação fora da direção ou dependência GPL falha no CI                         |
| 2   | `feature/f1-worker-e-banco`     | Worker com Hono, configuração validada, erros padronizados, Drizzle e primeira migration                      | `GET /api/health` confere D1 e R2; migration aplicada em banco vazio e em banco da versão anterior |
| 3   | `feature/f1-web-e-layout`       | Angular, `@shyland-dev/ui`, layout, temas, idiomas e checagem das regras de CSS                               | Layout conferido em 4 tamanhos e 2 temas; um `px` no SCSS falha no CI                              |
| 4   | `feature/f1-setup-e-senha`      | Primeira configuração com código de uso único, senha, sessão e limite de tentativas                           | Setup não abre duas vezes; testes de força bruta por conta e por IP                                |
| 5a  | `feature/f1-totp-e-recuperacao` | TOTP, códigos e chave de recuperação                                                                          | Código usado não vale de novo                                                                      |
| 5b  | `feature/f1-passkey`            | Passkey                                                                                                       | Entrar pelos três caminhos                                                                         |
| 6   | `feature/f1-conta-e-sessoes`    | Perfil, sessões ativas, sair de todas, confirmar identidade em ação sensível                                  | Sessão encerrada perde acesso na requisição seguinte                                               |
| 7   | `feature/f1-cli`                | CLI que cria os recursos, grava os secrets, aplica migrations e publica                                       | Rodar duas vezes não duplica nada; instalação completa só pelo guia                                |

A ordem é a da tabela. Os PRs 2 e 3 podem andar em paralelo depois do 1.

## Dependências

- F0 concluída: o algoritmo de senha vem dela.
- Versão de `@shyland-dev/ui` e `@shyland-dev/utils` com o campo de licença MIT publicada no npm. A checagem de licenças do PR 1 depende disso.

## Gate

O dono instala do zero, cria a conta, entra com passkey e com senha mais TOTP, troca tema e idioma e encerra uma sessão, no celular e no desktop.
