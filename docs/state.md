# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 e 2 da F2. O Worker guarda o original, lê a mensagem, monta a conversa, separa anexos, descarta duplicadas, indexa a busca e recupera o que ficou parado.
- **Ainda não faz:** criar endereços (PR 3) nem mostrar mensagens (PR 4 em diante).
- **Falta provar com e-mail real, no PR 3:** a criação das filas pela CLI e a leitura de SPF, DKIM e DMARC, feita como a documentação do Cloudflare orienta.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** PR 3 da F2 (`feature/f2-endereco`).
