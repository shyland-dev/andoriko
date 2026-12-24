# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PR 1 da F2. O Worker guarda o original no R2, avisa a fila e registra a entrega. A CLI cria as filas.
- **Ainda não faz:** ler a mensagem. As entregas ficam com o estado `pending`, e nenhum endereço é criado até o PR 3.
- **Falta provar:** a criação das filas pela CLI em uma conta real, no próximo `pnpm andoriko install`.
- **Próximo passo:** PR 2 da F2 (`feature/f2-mensagens`).
