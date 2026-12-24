# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 a 7 da F2. O Worker recebe, lê, organiza e indexa as mensagens. A interface lista por pasta e por caixa, busca, seleciona, move, marca e desfaz, e abre a conversa com HTML isolado, imagens, anexos, texto citado, autenticação e original. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **Provado em uma conta real:** as filas e a regra criadas pela CLI, dois e-mails do Gmail com imagens, SPF, DKIM e DMARC lidos, e a resposta na mesma conversa. A API de mensagens, a busca, a lista e a conversa ainda não foram instaladas lá, nem as migrations 0008 a 0010.
- **Conferido no Chromium, com API simulada:** 5.000 conversas e uma mensagem hostil, que não executou nada nem buscou nada fora, em celular e desktop, nos dois temas. Falta testar com leitor de tela e no Safari.
- **Avisos conhecidos no console:** o Zod testa `eval`, que a política bloqueia, e a lista virtual da lib avisa do `ResizeObserver` ao mudar de largura. Nenhum afeta o uso.
- **Para o PR 8:** as contagens só mudam ao abrir uma lista, atualizar ou agir.
- **Limite conhecido:** com busca ou filtro de não lidas, não dá para selecionar o que não foi carregado, até a API aceitar o mesmo filtro.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** PR 8 da F2 (`feature/f2-tempo-real-e-app`).
