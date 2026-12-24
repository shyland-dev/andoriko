# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 a 3 da F2. O Worker recebe, lê, organiza e indexa as mensagens. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **Ainda não faz:** mostrar mensagens (PR 4 em diante).
- **Falta provar em uma conta real:** a criação das filas e da regra pela CLI, e a chegada de um e-mail real, com SPF, DKIM e DMARC lidos.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** teste com e-mail real e PR 4 da F2 (`feature/f2-api-mensagens`).
