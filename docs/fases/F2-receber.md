# F2: receber

Objetivo: receber e ler e-mails reais em endereços de teste, no celular e no desktop.

Recursos: R01 a R16, O01, O02, O03, O07 e P05 de [02-funcionalidades.md](../02-funcionalidades.md).

## PRs

| #   | Branch                        | Entrega                                                                                                              | Pronto quando                                                                                     |
| --- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1   | `feature/f2-entrada`          | Caixas, endereços e permissões no banco. `email()` grava o original no R2 e publica na fila, com fila de falhas      | Falha no R2 ou na fila vira erro temporário; endereço desconhecido é recusado; nada some          |
| 2   | `feature/f2-mensagens`        | Leitura do MIME, conversas, anexos, duplicadas, SPF, DKIM e DMARC, índice de busca. Cron que recupera originais      | A mesma entrega processada duas vezes gera uma mensagem; mensagem ilegível aparece com o original |
| 3   | `feature/f2-endereco`         | Comando da CLI que cria caixa e endereço e aponta a regra do Cloudflare para o Worker                                | Mostra a mudança antes; não toca em outra regra nem no catch-all; e-mail real chega ao banco      |
| 4   | `feature/f2-api-mensagens`    | Listar, ler, marcar, mover, excluir, ações em massa, anexos e original                                               | Toda rota tem teste negativo de acesso; ação em mais de 100 mensagens funciona                    |
| 5   | `feature/f2-busca`            | Busca por palavra, prefixo, frase e exclusão, com operadores                                                         | Consulta malformada não gera erro; a busca nunca mostra mensagem de caixa alheia                  |
| 6   | `feature/f2-lista`            | Tela da lista: pastas, caixa unificada, seleção, ações com desfazer e busca                                          | Lista longa rola sem travar; tudo alcançável pelo teclado                                         |
| 7   | `feature/f2-leitura`          | Tela da conversa: HTML isolado, imagens bloqueadas, anexos, texto citado, original e autenticação, em 2 ou 3 colunas | Mensagens hostis não executam script nem fazem requisição externa; legível nos dois temas         |
| 8   | `feature/f2-tempo-real-e-app` | Mensagem nova sem recarregar, atalhos, paleta de comandos e app instalável                                           | Mensagem aparece em segundos com a tela aberta e volta a sincronizar depois de uma queda          |

A ordem é a da tabela. O PR 5 pode andar em paralelo com o 6.

## Decisões da fase

- **Endereço por comando.** Domínios, caixas e usuários só ganham tela na F4. Até lá, a CLI cria um endereço por vez.
- **Recebimento separado da leitura.** O PR 1 só guarda e registra. Assim, um erro na leitura do MIME nunca afeta a garantia de não perder mensagem.
- **Exclusão na F2 é mover para a lixeira.** O prazo de retenção entra na F5.
- **Componentes que faltam** (lista virtual, painel redimensionável e paleta de comandos) nascem na `@shyland-dev/ui`, por PR próprio, antes das telas que os usam.

## Dependências

| Biblioteca    | Uso           | Licença               |
| ------------- | ------------- | --------------------- |
| `postal-mime` | Ler o MIME    | MIT-0                 |
| `dompurify`   | Limpar o HTML | MPL-2.0 ou Apache-2.0 |

## O que precisa do dono

- No PR 3: escolher o endereço de teste, atualizar a instalação e rodar o comando que cria a regra.
- Antes das telas: ok para publicar a versão nova da `@shyland-dev/ui`.

## Gate

O dono recebe mensagens reais de pelo menos dois provedores, com anexo, HTML e resposta na mesma conversa. Lê, busca, arquiva, desfaz e baixa o original, no celular e no desktop.
