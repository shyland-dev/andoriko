# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 a 4 da F2. O Worker recebe, lê, organiza e indexa as mensagens, e a API lista, abre, marca, move e baixa. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **Provado em uma conta real:** as filas e a regra criadas pela CLI, dois e-mails do Gmail com imagens, SPF, DKIM e DMARC lidos, e a resposta na mesma conversa. A API de mensagens ainda não foi instalada lá.
- **Ainda não faz:** mostrar mensagens na interface (PR 6 em diante) nem buscar (PR 5).
- **Para a tela:** o Gmail marca como `inline` a imagem colada no corpo. Ela também precisa aparecer na lista de anexos.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** PR 5 da F2 (`feature/f2-busca`).
