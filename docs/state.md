# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 a 6 da F2. O Worker recebe, lê, organiza e indexa as mensagens. A interface lista por pasta e por caixa, busca, seleciona, move, marca e desfaz. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **Provado em uma conta real:** as filas e a regra criadas pela CLI, dois e-mails do Gmail com imagens, SPF, DKIM e DMARC lidos, e a resposta na mesma conversa. A API de mensagens, a busca e a lista ainda não foram instaladas lá.
- **Conferido no Chromium, com API simulada:** 5.000 conversas, celular e desktop, nos dois temas. Falta testar com leitor de tela e no Safari.
- **Ainda não faz:** abrir uma conversa. Até o PR 7, tocar na linha ou apertar Enter seleciona.
- **Para o PR 7:** o Gmail marca como `inline` a imagem colada no corpo. Ela também precisa aparecer na lista de anexos.
- **Para o PR 8:** as contagens só mudam ao abrir uma lista, atualizar ou agir.
- **Limite conhecido:** com busca ou filtro de não lidas, não dá para selecionar o que não foi carregado, até a API aceitar o mesmo filtro.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** PR 7 da F2 (`feature/f2-leitura`).
