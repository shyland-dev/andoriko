# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F2](fases/F2-receber.md).
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e PRs 1 a 8 da F2. O Worker recebe, lê, organiza e indexa as mensagens. A interface lista por pasta e por caixa, busca, seleciona, move, marca e desfaz, e abre a conversa com HTML isolado, imagens, anexos, texto citado, autenticação e original. O que chega aparece sem recarregar, e há atalhos, paleta de comandos e app instalável. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **Provado em uma conta real:** as filas e a regra criadas pela CLI, dois e-mails do Gmail com imagens, SPF, DKIM e DMARC lidos, e a resposta na mesma conversa. Tudo a partir do PR 4 ainda não foi instalado lá: a API, as telas, as migrations 0008 a 0010 e o Durable Object do tempo real.
- **Conferido no Chromium, com API simulada:** 5.000 conversas e uma mensagem hostil, que não executou nada nem buscou nada fora, em celular e desktop, nos dois temas. Falta testar com leitor de tela e no Safari.
- **Conferido com o Worker local (`wrangler dev`):** mensagem nova na tela em 2 segundos, resposta na conversa aberta, mudança refletida em outra aba e volta da sincronização depois de derrubar o Worker.
- **Aviso conhecido no console:** a lista virtual da lib avisa do `ResizeObserver` ao mudar de largura. Não afeta o uso.
- **Limite conhecido:** com busca ou filtro de não lidas, não dá para selecionar o que não foi carregado, até a API aceitar o mesmo filtro.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** gate da F2: atualizar a instalação real, com ok do dono, e testar com dois provedores no celular e no desktop.
