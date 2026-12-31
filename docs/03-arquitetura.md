# Arquitetura

## Visão geral

```text
Remetente -> Email Routing -> Worker email() -> R2 (original) -> Queue inbound -> consumidor
                                                                                     |
Navegador <- Durable Object (tempo real) <------------------------------ D1 (índice e texto)

Navegador -> API -> D1 (outbox) -> Queue outbound -> provedor de envio
```

Um único Worker atende HTTP, `email()`, filas e cron. O Angular é servido como static assets do mesmo Worker, então a API e a interface têm a mesma origem e não há CORS.

## Stack

| Parte            | Escolha                                                                        | Por quê                                                        |
| ---------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Linguagem        | TypeScript estrito                                                             | Um só conjunto de tipos, do banco à tela                       |
| Backend          | Worker com Hono e Zod                                                          | Pequeno, testável, um só deploy                                |
| Banco            | D1 com Drizzle                                                                 | Tipos do schema até a API, migrations em SQL                   |
| Busca            | FTS5 no D1                                                                     | Sem serviço extra                                              |
| Arquivos         | R2 por binding                                                                 | Sem chave S3 guardada                                          |
| Filas            | Queues `inbound`, com fila de falhas, `outbound`, `outbound-events` e `backup` | Nova tentativa sem perder nada                                 |
| Tempo real       | Durable Object com WebSocket hibernável                                        | Mensagens novas sem polling                                    |
| Leitura de MIME  | `postal-mime`                                                                  | Feito para rodar em Workers                                    |
| Frontend         | Angular 22, standalone, signals, zoneless                                      | Padrão da SHYLAND DEV                                          |
| UI               | `@shyland-dev/ui` e `@shyland-dev/utils`                                       | Design System próprio                                          |
| Editor           | ProseMirror atrás de um componente próprio                                     | Trocar o editor não afeta o resto                              |
| HTML recebido    | `dompurify`, iframe com sandbox e CSP                                          | Três barreiras independentes                                   |
| App sem internet | `@angular/service-worker`                                                      | Oficial do Angular; guarda e troca a versão inteira de uma vez |
| Testes           | Vitest no runtime do Workers e Playwright                                      | Testa no ambiente real                                         |
| Monorepo         | pnpm workspaces                                                                | Sem ferramenta extra                                           |

**Versões que travam entre si** (consultadas em 2026-12-22): o Angular 22 aceita TypeScript `>=6.0 <6.1`, então não subir para o TypeScript 7 antes que ele aceite. Os testes do Worker usam o `@cloudflare/vitest-plugin`, que substituiu o `@cloudflare/vitest-pool-workers` e aceita Vitest 4.1 e 5.

## Monorepo

```text
apps/
  worker/       API, email(), filas, cron e Durable Object
  web/          Angular
packages/
  core/         regras puras: conversas, filtros, endereços, busca, permissões
  contracts/    schemas Zod e tipos usados pela API e pela interface
  cli/          instalação e atualização
docs/
```

### Direção das dependências

```text
web -> contracts
worker -> core, contracts
cli -> contracts
core -> (nada)
```

- `core` não importa Cloudflare, Hono, Drizzle nem Angular. Recebe dados e devolve dados.
- `contracts` só depende do Zod.
- `web` nunca importa de `worker`.
- O lint barra importações fora dessa direção.

### Dentro do Worker

Um módulo por contexto: `auth`, `domains`, `mailboxes`, `messages`, `inbound`, `outbound`, `drafts`, `search`, `live`, `backup`, `audit`.

```text
modules/messages/
  messages.routes.ts        HTTP: valida, autoriza e chama o caso de uso
  messages.service.ts       caso de uso
  messages.repository.ts    único lugar com SQL deste contexto
  messages.test.ts
```

Interfaces só onde existe mais de uma implementação de verdade, como o provedor de envio. O restante é função ou classe direta.

### Tempo real

- Cada pessoa tem um Durable Object, que guarda as conexões das abas dela em `GET /api/live`. A rota exige sessão e o mesmo `Origin` da interface, porque WebSocket não passa pelo CORS.
- O aviso só diz que algo mudou, sem conteúdo. A interface lê de novo pela API, que confere o acesso como sempre.
- Mensagem recebida e mudança feita em outra aba avisam quem tem acesso à caixa. A aba que fez a mudança não é avisada.
- Um aviso perdido não perde mensagem: ao reconectar, a interface sempre sincroniza. Por isso, falha no aviso nunca derruba o recebimento.

### Notificações

- `GET`, `PUT` e `DELETE /api/push` cuidam só do aparelho da própria sessão ([ADR 0008](adr/0008-notificacoes.md)).
- Depois de gravar uma mensagem recebida, o Worker avisa os aparelhos de quem acessa a caixa, menos os que estão com o Andoriko na tela. Uma falha aqui não derruba o recebimento.
- O aviso leva remetente e assunto, ou só "Mensagem nova", conforme a escolha feita no aparelho. O clique abre a conversa.

## Convenções de TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` e `verbatimModuleSyntax`. `any` é erro de lint.
- Toda entrada externa (HTTP, fila, e-mail, ambiente) passa por um schema Zod na borda. Dentro, só tipos já validados.
- Tipos da API nascem do schema com `z.infer`. Não há tipo escrito duas vezes.
- IDs com tipo próprio (`MailboxId`, `MessageId`), para não trocar um pelo outro sem o compilador avisar.
- Estados como união discriminada, com `switch` exaustivo.
- Falha esperada é retorno tipado. Exceção é só para o inesperado.
- Datas em UTC, como inteiro em milissegundos. A conversão para o fuso fica na interface.
- Código em inglês. Comentários e documentação em pt-BR.

## Recebimento

1. `email()` confere se o endereço existe (se não, recusa), grava o original no R2, com uma chave única por tentativa, e publica só o id da entrega na fila. O destinatário e a hora ficam nos metadados do original.
2. Se a gravação ou a publicação falhar, o erro sobe. O Cloudflare responde com falha temporária e o remetente pode tentar de novo.
3. O consumidor lê o original, extrai cabeçalhos, texto e anexos, encontra a caixa e grava no D1 em um único `batch()`.
4. O consumidor é **idempotente**: a mesma entrega processada duas vezes gera uma mensagem só. A comparação usa destinatário, `Message-ID` e conteúdo, sem os cabeçalhos de trânsito. Na dúvida, guarda as duas.
5. Depois das tentativas, a mensagem vai para a fila de falhas e aparece para o admin, com opção de reprocessar.
6. A cada 15 minutos, um cron procura originais dos últimos 3 dias sem registro e entregas paradas, e os devolve para a fila. Se for sobra de uma tentativa que já deu certo, a checagem de duplicadas identifica e o original extra é apagado.

A conversa vem só dos cabeçalhos `Message-ID`, `In-Reply-To` e `References`, dentro da mesma caixa, em qualquer ordem de chegada. O assunto não junta mensagens, para não misturar pessoas diferentes.

SPF, DKIM e DMARC vêm do primeiro `Authentication-Results`, e só se ele for do servidor do Cloudflare: quem envia pode incluir um falso.

Leitura com erro nunca descarta: a mensagem aparece com o aviso e o original para baixar.

### Lista e ações

- A lista pagina por hora de recebimento e id, nunca por número de página: mensagem nova não repete nem pula linhas.
- Cada caixa entrega só as suas mais recentes, e a caixa unificada junta esses resultados. Abrir a lista não lê a caixa inteira.
- Uma ação altera até 5 mil mensagens por pedido e devolve o que precisa para desfazer.
- Anexo e original sempre baixam, com tipo seguro, e nunca abrem como página no endereço do Andoriko.

### Leitura

- O corpo só é lido quando a mensagem abre. O HTML vem como foi recebido, e a interface limpa.
- São três barreiras: `dompurify`, iframe sem permissão para scripts e uma política que só aceita estilo embutido e imagem `data:`.
- Imagem que veio na mensagem aparece sozinha. A de fora espera a pessoa liberar e é buscada pelo Worker ([ADR 0005](adr/0005-imagens-remotas-pelo-worker.md)).

### Busca

O texto buscado vai por `POST`, para não aparecer em endereço nem em log. Maiúsculas e acentos não importam. O que não for reconhecido vira texto, e nunca erro.

| Digitar                                | Encontra                                  |
| -------------------------------------- | ----------------------------------------- |
| `nota fiscal`                          | As duas palavras, em qualquer ordem       |
| `reun*`                                | Palavras que começam assim                |
| `"conta de luz"`                       | A frase exata                             |
| `-spam`                                | O que não tem a palavra ou o filtro       |
| `de:` `para:` `assunto:` `arquivo:`    | Só naquele campo                          |
| `from:` `to:` `subject:` `filename:`   | O mesmo, em inglês                        |
| `tem:anexo` `has:attachment`           | Com anexo                                 |
| `é:lida` `é:naolida` `é:estrela`       | Pelo estado                               |
| `is:read` `is:unread` `is:starred`     | O mesmo, em inglês                        |
| `antes:24/12/2026` `before:2026-12-24` | Antes do início do dia, no fuso da pessoa |
| `depois:24/12/2026` `after:2026-12-24` | Do início do dia em diante                |

## Envio

A mensagem entra em `messages` ao ser enviada, na pasta `sent`, ou em `scheduled` se tiver hora marcada, e a linha dela em `outbox` guarda o estado do envio:

| Estado      | Significado                                                                        |
| ----------- | ---------------------------------------------------------------------------------- |
| `scheduled` | Espera a hora de sair: a marcada, o fim do prazo de desfazer ou uma nova tentativa |
| `sending`   | Entregue ao provedor, sem resposta ainda                                           |
| `sent`      | O provedor aceitou. Ainda não significa entregue                                   |
| `failed`    | Não saiu, com motivo visível                                                       |
| `unknown`   | Sem resposta clara: pode ter saído. Não reenvia sozinha, para não duplicar         |

- **Uma vez só:** a passagem de `scheduled` para `sending` é um comando condicional, feito antes de chamar o provedor. A fila pode repetir o aviso à vontade.
- **Desfazer** apaga a mensagem, também em um comando condicional: ou ela é apagada, ou já saiu, e a API responde `already_sent`.
- **Erro temporário** volta para `scheduled` e tenta 8 vezes, com espera de 1 minuto que dobra a cada vez (cerca de 2 horas).
- **Agendar:** a hora fica em `outbox`. A fila só recebe na hora o que sai em até 20 minutos, porque ela guarda um aviso por no máximo um dia. O resto entra pelo cron, com o atraso exato. Ao sair ou falhar, a mensagem passa para `sent`, com a hora em que isso aconteceu. Uma agendada não vai para a lixeira: para ela não sair, é preciso cancelar.
- **Enviar agora ou de novo** (`POST /api/outbox/:id/send`) vale para o que está agendado, falhou ou ficou em dúvida, e só para quem enviou. Desfazer vale também para o que falhou, e assim o rascunho volta para ser editado.
- **Falha visível:** falha, dúvida e devolução deixam a mensagem não lida nos enviados, com uma etiqueta na lista. O menu conta as que ninguém abriu. A devolução de uma cópia oculta só aparece para quem enviou.
- **O cron de 15 minutos** põe na fila o que sai nos próximos 20 minutos ou já devia ter saído, marca como `unknown` o que ficou 20 minutos em `sending` e como `failed` o que está um dia atrasado. Por isso a fila de envio não tem fila de falhas.
- **Pastas:** uma enviada só vai para o spam ou a lixeira, e ao sair de lá volta para os enviados.
- **Cópia oculta** só aparece para quem enviou e fica fora da busca, porque outras pessoas podem acessar a caixa.

O `Message-ID` devolvido pelo provedor é gravado na mensagem enviada, porque o Cloudflare não mantém o nosso. É ele que liga a resposta à conversa.

Entrega e devolução chegam depois, por eventos na fila `outbound-events`, e são gravadas **por destinatário**: `delayed`, `delivered`, `bounced` ou `complained`.

- **Repetido ou fora de ordem:** um estado só dá lugar a outro mais adiante. O primeiro fim (entregue ou devolvida) vence, e só a reclamação de spam o substitui.
- **A mensagem é achada pelo id do provedor**, guardado em `outbox`. O aviso pode chegar antes desse registro: por 5 minutos ele volta para a fila, e depois é ignorado, porque outro sistema pode enviar pelo mesmo domínio.
- **Endereços suprimidos:** a devolução definitiva e a reclamação põem o endereço em `suppressed_addresses`, que vale para a instalação inteira. A devolução temporária e a recusa por política (`5.7`) não contam. Uma entrega tira quem devolveu, mas não quem reclamou. Enviar a um deles responde `recipients_suppressed`, com os endereços, até o pedido trazer `ignoreSuppressed`. O Cloudflare tem uma lista própria, por domínio, e pode recusar mesmo assim: a recusa aparece como falha de envio.
- **A assinatura dos eventos** é criada por domínio, com `pnpm andoriko domain enable`.

O provedor é uma interface com `send()`, que classifica o erro em temporário, definitivo ou sem resposta clara. `openProvider` escolhe pelo domínio do remetente, na hora de enviar, e o resto do código não sabe qual é ([ADR 0007](adr/0007-provedores-de-envio.md)):

| Provedor   | Uma vez só                                                     | Entrega e devolução             |
| ---------- | -------------------------------------------------------------- | ------------------------------- |
| Cloudflare | Sem resposta, fica em dúvida                                   | Avisos na fila                  |
| Resend     | O id da mensagem vai como `Idempotency-Key`, e dá para repetir | Só no painel dele               |
| SMTP       | Sem resposta depois de mandar tudo, fica em dúvida             | E-mail de devolução do servidor |

`GET` e `PUT /api/sending-domains` leem e trocam a escolha, só para o dono. A credencial é conferida antes de ser guardada.

## Rascunhos

- **Privados:** só quem escreve vê o rascunho, mesmo em uma caixa compartilhada.
- **Duas abas:** cada gravação diz qual revisão leu. Se outra aba salvou depois, a API responde `draft_changed` e não grava nada.
- **Sem duplicar:** o id nasce na interface, e repetir uma gravação cuja resposta se perdeu dá o mesmo resultado.
- **Corpo estruturado:** o editor manda uma lista fechada de elementos, e não HTML. O Worker monta dela o HTML e o texto da mensagem, então nada que venha do navegador vai direto para quem recebe.
- **Enviar** (`POST /api/drafts/:id/send`) cria a mensagem e esconde o rascunho. Desfazer apaga a mensagem, e o rascunho volta sozinho. Ele só é apagado quando o provedor aceita o envio. Repetir o pedido devolve a mesma mensagem.
- **Anexos** ficam em `drafts/<rascunho>/<anexo>` no R2, até 18 MiB somados. O arquivo é guardado antes do registro, então um anexo listado sempre existe.
- **Imagens no corpo** são anexos marcados como `is_inline`. O corpo guarda só o id, e o Worker troca por `cid:` ao enviar. A que o corpo não usa mais não sai. O id é criado pela tela e só não se repete no mesmo rascunho: separar um rascunho de outro copia os anexos sem mexer no corpo.
- **Arquivos grandes** ficam em `shared/<rascunho>/<arquivo>` e em `shared_files`, passam direto para o R2 sem ficar na memória e saem como link ([ADR 0006](adr/0006-link-para-arquivo-grande.md)). O registro sobrevive ao rascunho e some quando vence.
- **Assinatura** fica em `mailbox_members`, uma por pessoa em cada caixa. O rascunho só guarda se ela vai (`has_signature`): o Worker lê o texto ao enviar, pela caixa do remetente, e o põe entre o texto e a citação.
- **Sugestão de destinatários** (`GET /api/correspondents`) junta as 1.000 mensagens mais recentes da entrada, das arquivadas e das enviadas de cada caixa da pessoa. Spam e lixeira ficam de fora, e a cópia oculta só aparece para quem a enviou. Não há tabela de contatos até a F10.

## Modelo de dados

| Tabela                                                                           | Guarda                                                |
| -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `invites`                                                                        | Convites em aberto, só com o hash do token            |
| `users`, `passkeys`, `totp_secrets`, `recovery_codes`, `email_links`, `sessions` | Conta e acesso                                        |
| `push_devices`                                                                   | Aparelhos com notificações, um por sessão             |
| `access_attempts`                                                                | Tentativas de acesso recentes, por conta e por rede   |
| `domains`                                                                        | Zona, estado do DNS e do envio                        |
| `mailboxes`, `addresses`                                                         | Caixas e os endereços que chegam nelas                |
| `mailbox_members`                                                                | Quem acessa cada caixa, e a assinatura de cada um     |
| `inbound_deliveries`                                                             | Cada entrega recebida, seu original e o resultado     |
| `messages`, `message_recipients`, `message_references`                           | Mensagens, com a conversa de cada uma                 |
| `spam_lessons`                                                                   | O que cada caixa aprendeu sobre spam                  |
| `filters`, `blocked_senders`                                                     | O que cada caixa faz sozinha com o que chega          |
| `trusted_senders`                                                                | Remetentes com imagens liberadas, por pessoa          |
| `attachments`                                                                    | Metadados; o arquivo fica no R2                       |
| `message_search`                                                                 | Índice FTS5                                           |
| `folders`, `labels`, `message_labels`                                            | Organização                                           |
| `drafts`, `draft_attachments`, `shared_files`, `outbox`                          | Escrita e envio                                       |
| `send_providers`                                                                 | Configuração, com credenciais cifradas                |
| `backups`, `backup_parts`, `backup_files`                                        | Cada backup, as partes dele e os arquivos já copiados |
| `audit_log`                                                                      | Ações de administração                                |
| `settings`                                                                       | Configuração da instalação                            |

- Cada cópia entregue pertence a **uma** caixa. Isso deixa a autorização simples: quem acessa a caixa acessa a mensagem.
- IDs são UUIDv7: ordenam por tempo sem expor contagem.
- Paginação por cursor, nunca por `OFFSET`.
- Migrations em duas etapas (adicionar, depois remover em versão futura): a versão nova funciona com o schema anterior e a volta atrás é possível.

## Limites do Cloudflare que moldam o código

Consultados em 2026-12-22.

| Limite                           | Free   | Paid                               | Consequência                                   |
| -------------------------------- | ------ | ---------------------------------- | ---------------------------------------------- |
| CPU por requisição               | 10 ms  | 30 s (padrão)                      | Processar e-mail na fila, fora do recebimento  |
| Consultas D1 por execução        | 50     | 1.000                              | Usar `batch()`                                 |
| Parâmetros por consulta          | 100    | 100                                | Helper que divide listas de IDs                |
| Tamanho do banco                 | 500 MB | 10 GB                              | Original e anexos no R2; no D1, índice e texto |
| Tamanho de linha                 | 2 MB   | 2 MB                               | Corpo grande vai para o R2                     |
| Mensagem na fila                 | 128 KB | 128 KB                             | A fila leva só a chave                         |
| Mensagem de e-mail               | 25 MiB | 25 MiB                             | Acima disso no envio, link de download         |
| Envio para qualquer destinatário | Não    | 3.000/mês, depois US$ 0,35 por mil | No Free, outro provedor                        |

Fontes: [Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/limits/), [Queues](https://developers.cloudflare.com/queues/platform/limits/), [limites do Email Service](https://developers.cloudflare.com/email-service/platform/limits/) e [preços](https://developers.cloudflare.com/email-service/platform/pricing/).

## Backup

Uma cópia por dia vai para o bucket `andoriko-backup`, em passos pela fila `backup`. Ela lê o banco em partes, copia só os arquivos novos, confere tudo e só então grava o `manifest.json`. O ponto em que está fica em `backups`, as partes em `backup_parts` e os arquivos já copiados em `backup_files`. O cron começa a do dia, encerra a que parou há mais de uma hora e apaga as vencidas ([ADR 0011](adr/0011-backup.md)).

O dono, com a identidade confirmada, baixa uma cópia em `GET /api/backups/:id/download`: um `.tar` montado durante o envio, com o `manifest.json` por último. A restauração é feita pela CLI, em `/api/restore`, só em uma instalação sem contas, com o código de configuração e o mesmo schema. Enquanto ela anda, o cron espera e ninguém cria a primeira conta ([ADR 0012](adr/0012-restaurar-backup.md)).

## Spam

A cada mensagem que chega, o Worker soma os pontos de cada motivo (`judgeSpam`, no `core`) e compara com o nível da caixa. A pontuação só escolhe a pasta, e os motivos ficam em `messages.spam_reasons`. O spam não avisa os aparelhos.

- **Um motivo fraco não basta** no nível normal, nem o DMARC reprovado: listas de e-mail o quebram. Só o remetente que a pessoa já marcou decide sozinho.
- **Conhecidos nunca vão:** quem já recebeu mensagem da caixa, ou foi tirado do spam. Só vale com DMARC aprovado, porque o endereço pode ser forjado.
- **Aprende com o gesto da pessoa:** marcar como spam, tirar do spam e arquivar. Vale o último gesto, inclusive o de desfazer. A lixeira não ensina.
- **`spam_lessons`** guarda o remetente e um resumo de até 60 palavras, sem o texto e sem ligação com a mensagem: o spam é apagado, e o ensinamento fica. As palavras só contam com 5 exemplos de cada lado, e o Worker lê os 150 mais recentes de cada um.
- **O nível é da caixa,** e não da pessoa: em uma compartilhada, vale para todos. A mudança fica em Atividades.
- **Remetente bloqueado** vai para o spam antes da pontuação, com o motivo `blocked`, mesmo com o nível desligado. Um domínio alcança os subdomínios.

## Filtros

Um filtro tem condições (de, para, assunto, texto e anexo) e ações (arquivar ou excluir, marcar como lida, marcar com estrela). Ele pertence a uma caixa e só mexe na mensagem dentro dela: não encaminha nem leva a outra caixa, então nunca dá acesso a quem não tinha.

- **Usa o índice da busca** (`isCaughtBy`), na prévia e na chegada. A prévia mostra o mesmo que o filtro faria, e as regras de palavra e acento são as da busca.
- **Na chegada**, todos os filtros da caixa viram um comando só, no lote que grava a mensagem (`applyFilters`). Ela nunca aparece antes no lugar errado, e repetir a entrega não refaz a mudança.
- **A ordem não importa:** as ações se somam. Se um arquiva e outro exclui, ela é arquivada, porque a lixeira se esvazia.
- **O spam fica de fora.** Um filtro não tira nada de lá: o endereço do remetente pode ser forjado.
- **Aplicar ao que já chegou** usa a mesma rota das outras mudanças, com o filtro como alvo e com desfazer. Isso não ensina o filtro de spam.
- **Atividades** registra a caixa e quem mudou, sem o que o filtro procura nem quem foi bloqueado: quem administra não lê as mensagens.

## Limpeza da lixeira e do spam

Cada caixa pode ter um prazo para cada uma das duas pastas (`trash_days` e `spam_days`). Sem prazo, que é o padrão, nada é apagado.

- **O prazo conta de `moved_at`**, a hora em que a mensagem entrou na pasta. Dois gatilhos do banco a preenchem, então vale para qualquer caminho: gesto da pessoa, filtro, spam e importação. O que já estava nas pastas antes da migration 0029 conta a partir dela.
- **O cron apaga até 500 mensagens por passada** e decide na hora de apagar: a que alguém acabou de tirar da pasta fica. Uma caixa em exclusão não perde nada, porque ainda pode voltar.
- **A linha sai antes dos arquivos.** No mesmo lote, as chaves dos arquivos vão para `removed_files`, de onde só saem depois de apagadas do R2. As fotos trocadas, removidas ou de contas e caixas excluídas saem pelo mesmo caminho.
- **A prévia** (`POST /api/mailboxes/:id/retention-preview`) diz quantas já passaram do prazo, e a tela pergunta antes de salvar.

## Importar

O navegador lê o `.mbox` no computador da pessoa e envia cada mensagem em `POST /api/mailboxes/:id/messages`, até 4 por vez. Assim, o tamanho do arquivo não importa, e uma mensagem ruim não para as outras. O Worker guarda o original e grava a mensagem na hora, sem passar pela fila de entrada nem avisar os aparelhos.

- **Repetir não duplica:** uma mensagem com o mesmo `Message-ID`, remetente e assunto na caixa, ou com o mesmo conteúdo, não entra de novo. O navegador guarda até onde foi, sem o nome do arquivo, e o mesmo arquivo continua dali.
- **Pasta, leitura e estrela** vêm do primeiro `X-Gmail-Labels`, em português ou inglês. Sem ele, a pessoa escolhe a pasta, e o que saiu de um endereço da caixa vai para os enviados. Rascunhos ficam de fora.
- **Uma importada nunca aparece como verificada.** O resultado de SPF, DKIM e DMARC que ela traz pode ter sido escrito por quem a enviou.
- O registro em `inbound_deliveries` fica como `imported`: não conta nas recebidas do dia, e o cron não a entrega de novo.

## Exportar

`GET /api/mailboxes/:id/export` escreve a caixa em um `.mbox` durante o envio, da mais antiga à mais nova. Só quem acessa a caixa exporta, com a identidade confirmada, e isso fica em **Atividades**. As recebidas saem do original, sem mudança. As enviadas não têm original e são montadas do banco e do R2, como no envio por SMTP. Cada uma leva a pasta, a estrela e o estado de leitura em `X-Gmail-Labels`, como no Google Takeout. O formato é o `mboxrd`, que marca com `>` as linhas que começam com `From `. Se algo falha, a resposta é cortada, e o navegador mostra que o arquivo não veio inteiro.

## Segurança

- **Token do Cloudflare:** opcional, cifrado com a `ENCRYPTION_KEY` na tabela `settings`, e nenhuma rota o devolve. Só alcança as zonas escolhidas, com Zone Read, Zone Settings Edit e Email Routing Rules Edit ([ADR 0010](adr/0010-token-do-cloudflare.md)). Banco, arquivos, filas e envio usam bindings.
- **Diagnóstico de domínio:** `GET /api/domains/:domain`, só para o dono, lê as regras no Cloudflare e o MX, SPF, DKIM e DMARC no DNS público, por HTTPS. Uma falha de leitura sobe como erro, e nunca vira diagnóstico.
- **Ligar o recebimento:** `GET /api/domains/:domain/receiving` mostra os registros que o Cloudflare vai criar e o que impede, sem mudar nada. O `POST` exige a identidade confirmada e a versão da prévia: se o que vai mudar já é outro, ele recusa. O pedido vai para o registro de atividades antes de sair, porque o Cloudflare pode mudar sem responder. Depois de uma falha, repetir faz só o que falta.
- **Regra do endereço:** incluir um endereço em uma caixa cria a regra dele, inclusive quando é um admin, mas só se hoje ele não vai a lugar nenhum. Uma falha não desfaz a inclusão. Para tirar um endereço ou a regra geral de outro sistema, o dono usa `POST /api/domains/:domain/route`, que leva o destino que ele viu e recusa se já for outro. O registro de atividades guarda o destino anterior.
- **Etiquetas:** `nome+etiqueta@` é da caixa de `nome@`. No Cloudflare, a opção vale para o domínio inteiro e muda em `PUT /api/domains/:domain/subaddressing`. A entrega guarda o endereço como veio.
- **Segredos:** chave de criptografia gerada pela CLI e gravada como secret do Worker. Credenciais de provedores em AES-GCM.
- **Primeira configuração:** só abre enquanto não existe nenhuma conta e exige o `SETUP_CODE`, gerado na instalação. A criação do dono é um comando único no banco, então dois pedidos simultâneos não criam duas contas.
- **Login:** passkey como caminho principal, senha com TOTP como alternativa. Hash em scrypt (N=2^15, r=8, p=3), com os parâmetros gravados junto para poder aumentar depois. Limite de tentativas por conta **e** por IP, inclusive no segundo fator: em 15 minutos, 10 por conta e 30 por rede (no IPv6, por /64). A tentativa é contada antes da conferência. Quem errar de propósito consegue bloquear a senha de uma conta por até 15 minutos; a passkey não entra nesse limite. A passkey exige biometria ou PIN, por isso vale por dois fatores e não pede TOTP. Ela fica presa ao domínio de `APP_URL`: trocar o domínio exige cadastrar de novo.
- **Segundo fator:** TOTP opcional, com o segredo cifrado (AES-GCM) pela `ENCRYPTION_KEY` e 10 códigos de recuperação. Código do aplicativo e de recuperação valem uma vez. São 20 tentativas por dia, porque são só 6 dígitos.
- **Chave de recuperação:** mostrada uma vez ao criar a conta. Com ela e o e-mail, a pessoa define outra senha; o segundo fator é removido, todas as sessões terminam e a chave é trocada.
- **Ações sensíveis:** mudar a segurança da conta exige ter entrado há menos de 15 minutos.
- **Sessão:** cookie `HttpOnly`, `Secure` e `SameSite`, com checagem de origem em toda escrita. Dura 30 dias. No banco, só o hash. A sessão é lida a cada requisição, então encerrar vale na hora. Guarda navegador, sistema e último uso (gravado no máximo uma vez por hora), sem endereço IP.
- **Confirmação de identidade:** mudar o acesso à conta (e-mail, senha, passkey, TOTP, códigos e chave) exige ter provado quem é nos últimos 15 minutos. Passado o prazo, a interface pede senha, com TOTP se ativo, ou passkey, e repete a ação. Vale só para a sessão que confirmou.
- **Papéis:** membro, admin e dono, lidos do banco a cada pedido. Administrar não dá acesso a mensagem ([ADR 0009](adr/0009-papeis.md)).
- **Pessoas:** `/api/people` lista, muda papel e situação e cria convites, para dono e admin. `/api/invitation` abre e aceita um convite, sem conta. Uma conta desativada não entra por senha, passkey nem chave de recuperação.
- **Caixas:** `/api/managed-mailboxes` cria, renomeia, fecha e reabre caixas e muda endereços e quem acessa, para dono e admin, sem mostrar mensagem. Só o dono usa um domínio que a instalação ainda não tem.
- **Exclusão de caixa:** com `deletes_at`, a caixa some para todos na hora e recusa e-mail. O que já tinha sido aceito ainda é guardado nela. Depois de 30 dias, o cron apaga os arquivos e as mensagens, 200 por vez, e por fim a caixa. Uma caixa com mensagem agendada ou saindo não pode ser excluída.
- **Registro de atividades:** cada ação de administração grava quem, o quê e quando no mesmo lote da mudança. `GET /api/activities` lê, para dono e admin, e nenhuma rota altera ou apaga.
- **Autorização:** toda leitura ou escrita de mensagem passa por uma única função de acesso, com teste negativo para cada rota.
- **Trocar a senha por e-mail:** o link vai a um e-mail de recuperação que a pessoa confirmou, e que não pode ser um endereço da instalação. Vale 30 minutos e uma vez, com só o hash no banco e o token depois do `#`. É montado com a `APP_URL`, nunca com o cabeçalho `Host`. O pedido responde igual exista ou não a conta, e o envio roda depois da resposta. A troca encerra as sessões e mantém o segundo fator e as passkeys. O e-mail sai de `no-reply@`, pelo primeiro domínio que conseguir enviar.
- **Requisições de saída:** só HTTPS e host público, com limite de tamanho, tempo e redirecionamentos.
- **Fotos:** cada pessoa muda a sua em `/api/account/picture`, e dono e admin mudam a da caixa em `/api/managed-mailboxes/:id/picture`, com a identidade confirmada e registro em **Atividades**. O navegador recorta e refaz a imagem em um JPEG de 512 pontos. O Worker confere a estrutura e tira os metadados mesmo assim, porque quem chama a API pode não ser a tela. O arquivo fica em `pictures/<id>` no R2, com um id novo a cada troca, e `GET /api/pictures/:id` só o abre para quem está logado. Na conversa, a foto só aparece se a mensagem saiu da instalação ou passou no DMARC: um remetente forjado fica com as iniciais.
- **Privacidade:** imagens remotas bloqueadas por padrão. Liberadas, são buscadas pelo Worker, sem revelar o IP nem o navegador da pessoa.
- **Logs:** nunca corpo, assunto, endereço completo, token ou cookie. O erro do Drizzle traz os valores da consulta: usar `toLoggableError` antes de registrar.
- **Cadeia de suprimentos:** lockfile, Actions fixadas por SHA, checagem de vulnerabilidades e de licenças no CI.

## Testes

| Nível         | Cobre                                               | Onde            |
| ------------- | --------------------------------------------------- | --------------- |
| Unidade       | Regras puras                                        | `packages/core` |
| Integração    | Rotas, SQL, filas e autorização, com D1 e R2 locais | `apps/worker`   |
| Componente    | Telas e estados                                     | `apps/web`      |
| Ponta a ponta | Instalar, entrar, receber, responder e restaurar    | Playwright      |

As mensagens de teste são fictícias e escritas para o projeto. E-mail real nunca entra no repositório.
