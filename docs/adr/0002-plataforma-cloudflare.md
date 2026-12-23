# ADR 0002: só Cloudflare até a v1.0

- **Estado:** aceito
- **Data:** 2026-12-22

## Contexto

Receber e-mail em servidor próprio exige IP com reputação, porta 25 aberta e manutenção constante. O Cloudflare entrega recebimento, envio, banco, arquivos e filas na mesma conta.

## Decisão

- Até a v1.0, o único ambiente suportado é o Cloudflare, no plano Workers Paid.
- O backend roda no runtime do Workers, e não em Node. O Node fica para a CLI, o build e os testes.
- `packages/core` não conhece o Cloudflare. Não criar outras abstrações para um segundo ambiente que ainda não existe.

## Consequências

Uma instalação, um deploy e um caminho para testar. A dependência de um fornecedor é real; a exportação completa dos dados (F5) garante a saída.
