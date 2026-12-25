# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F3](fases/F3-enviar.md), planejada em 9 PRs.
- **Feito:** F0, F1 (gate aprovado em 2026-12-24) e F2 (PRs 1 a 8, gate aprovado em 2026-12-24). O Worker recebe, lê, organiza e indexa as mensagens. A interface lista por pasta e por caixa, busca, seleciona, move, marca e desfaz, e abre a conversa com HTML isolado, imagens, anexos, texto citado, autenticação e original. O que chega aparece sem recarregar, e há atalhos, paleta de comandos e app instalável. `pnpm andoriko address add` cria a caixa e a regra do endereço.
- **F3 em andamento:** PR 1 pronto. O Worker guarda a mensagem escrita, espera 10 segundos, envia uma vez só pelo Cloudflare e registra o resultado. `DELETE /api/outbox/:id` desfaz. A pasta Enviados existe na interface, e a conversa mostra falha e dúvida no envio. Ainda não há tela nem rota para enviar: chegam nos PRs 3 e 4.
- **Falta provar em uma conta real:** o envio. Nada saiu ainda. A próxima atualização da instalação cria a fila `andoriko-outbound`.
- **Provado em uma conta real:** as filas e a regra criadas pela CLI, dois e-mails do Gmail com imagens, SPF, DKIM e DMARC lidos, e a resposta na mesma conversa. A instalação está com a F2 completa e foi testada no navegador, no desktop: lista, conversa, busca, arquivar, desfazer, estrela, downloads, paleta e tempo real. Não foram testados lá um segundo provedor, dispensado pelo dono, nem o celular.
- **Conferido no Chromium, com API simulada:** 5.000 conversas e uma mensagem hostil, que não executou nada nem buscou nada fora, em celular e desktop, nos dois temas. Falta testar com leitor de tela e no Safari.
- **Conferido com o Worker local (`wrangler dev`):** mensagem nova na tela em 2 segundos, resposta na conversa aberta, mudança refletida em outra aba e volta da sincronização depois de derrubar o Worker.
- **Aviso conhecido no console:** a lista virtual da lib avisa do `ResizeObserver` ao mudar de largura. Não afeta o uso.
- **Limite conhecido:** com busca ou filtro de não lidas, não dá para selecionar o que não foi carregado, até a API aceitar o mesmo filtro.
- **Falta decidir na F4:** a tela para reprocessar entregas com falha. O original e o estado `failed` já ficam guardados.
- **Próximo passo:** PR 2 da F3 (`feature/f3-dominio-de-envio`).
