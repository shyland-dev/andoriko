# Migrar um domínio

[Read in English](migration.md)

Como trazer para o Andoriko um domínio que já recebe e-mail por outro sistema, e como voltar atrás. O domínio precisa estar no Cloudflare e o Andoriko, [instalado](instalacao.md).

> Migre um domínio por vez, do menos ao mais importante. Mantenha o sistema anterior funcionando até ter certeza de que não vai voltar.

O caminho depende de quem recebe hoje. Em **DNS > Records**, no painel do Cloudflare, veja os registros MX do domínio, que dizem qual servidor recebe:

| Os MX terminam em    | Quem recebe hoje                                                                               | O que muda na troca                                |
| -------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `mx.cloudflare.net`  | O Cloudflare, que entrega a um Worker (um programa na sua conta) ou encaminha a outro endereço | [As regras](#trocar-as-regras). O DNS não muda     |
| Qualquer outro final | Outro provedor, como o Google Workspace ou o Microsoft 365                                     | [Os registros MX](#trocar-os-registros-mx), no DNS |

Outros termos do guia: **SPF** e **DKIM** são os registros que provam quem pode enviar pelo domínio, o **DMARC** diz o que fazer com o que não passa neles, e o **TTL** é por quanto tempo a internet guarda um registro antigo.

## Preparar

Nada desta parte tira mensagens do sistema anterior.

### 1. Anotar como está hoje

A volta atrás depende destas anotações. Guarde-as fora do e-mail que vai migrar.

- **Endereços:** todos os que recebem, inclusive aliases, grupos e os que só existem pela regra geral (catch-all). Depois da troca, o que ficar de fora é recusado.
- **Etiquetas:** se `nome+etiqueta@` funciona hoje. No Cloudflare, é a opção **Subaddressing**.
- **Regras**, se o Cloudflare já recebe: em **Compute > Email Service > Email Routing**, no domínio, abra **Routing Rules** e anote de cada uma o nome, o endereço, a ação, o destino e se está ativa. Anote o mesmo da regra geral (**Catch-all rule**).
- **DNS:** em **DNS > Records**, copie os registros MX (nome, servidor, prioridade e TTL), o SPF (o TXT que começa por `v=spf1`) e o DMARC (o TXT em `_dmarc`). Se um deles não existe, anote isso também. Guarde também o arquivo de **Import and Export > Export**.
- **MTA-STS:** se existe um registro `_mta-sts`, o domínio diz aos outros servidores quais MX aceitar, e eles guardam essa resposta por dias ou semanas. Antes de trocar os MX, siga a [orientação do Cloudflare](https://developers.cloudflare.com/email-service/configuration/mta-sts/#change-mx-providers-with-mta-sts-enabled) para autorizar os dois provedores, e espere o prazo dela. Mantenha os dois autorizados até [encerrar](#encerrar).
- **Quem envia pelo domínio:** o sistema de e-mail, o site, a loja, a emissão de notas.

### 2. Guardar uma cópia do sistema anterior

Faça o backup dele e exporte as mensagens de cada caixa em `.mbox` ou `.eml`.

### 3. Criar as caixas e importar

1. O dono guarda em **Domínios** um [token do Cloudflare](uso.md#domínios) que alcance o domínio, se ainda não houver um.
2. Em **Gerenciar caixas**, crie cada caixa, inclua os endereços e quem vai acessar. Se o endereço já vai para outro sistema pelo Cloudflare, o Andoriko avisa e **não muda a regra**. Se não vai a lugar nenhum, ele ganha uma regra na hora.
3. Em **Importar mensagens**, traga os arquivos exportados. Só quem acessa a caixa importa para ela. Veja [o que fica de fora](uso.md#importar-mensagens).

### 4. Preparar o envio

1. **Veja o DMARC antes.** Se o domínio não tem um, ativar o envio cria um com `p=reject`, e o que outros sistemas enviam sem passar no SPF ou no DKIM do próprio domínio pode ser recusado. Para evitar isso, crie antes um registro TXT em `_dmarc` com `v=DMARC1; p=none`.
2. **Ative o envio** como na [instalação](instalacao.md#ativar-o-envio-em-um-domínio), ou escolha o Resend ou um servidor SMTP em **Envio**. Se outro provedor recebe hoje, use os passos do painel, ignore a exigência de Email Routing ativo que aparece lá e **não o ligue agora**: no Cloudflare, enviar e receber são ativados em separado.
3. **Não apague** o SPF nem o DKIM do sistema anterior. Ele precisa deles enquanto ainda envia e se você voltar.

Envie uma mensagem do Andoriko para um endereço seu no Gmail. Em **Mostrar original**, o DMARC deve aparecer como `PASS`. A resposta ainda vai para o sistema anterior.

### 5. Conferir antes da troca

- [ ] Todo endereço anotado está em uma caixa, e a pessoa certa a acessa.
- [ ] As mensagens antigas aparecem no Andoriko.
- [ ] O envio passou no teste.
- [ ] Você pediu um backup em **Backup**, e ele terminou.
- [ ] As anotações da etapa 1 estão à mão.

Escolha um horário de pouco movimento.

## Trocar as regras

Para o domínio que já recebe pelo Cloudflare. A regra de um endereço tem prioridade sobre a regra geral, então as duas precisam mudar.

Até encerrar, não renomeie, não apague nem publique de novo o Worker anterior: a volta atrás depende dele. Se era um encaminhamento, não apague o endereço de destino em **Destination Addresses**: o Cloudflare desliga as regras que o usam.

1. **Comece por um endereço pouco usado.** Em **Domínios**, abra o domínio, aperte **Resolver** no endereço, confira o destino de hoje e confirme em **Mudar no Cloudflare**.
2. **Teste.** De outro serviço, escreva para ele. A mensagem deve chegar ao Andoriko, e não ao sistema anterior.
3. **Troque os outros endereços**, um a um, do mesmo jeito.
4. **Troque a regra geral por último**, em **Mudar**, na mesma tela. A partir daí, o Andoriko recusa todo endereço que não está em uma caixa. As etiquetas não se perdem: `nome+etiqueta@` entra na caixa de `nome@`. Se a regra geral está desligada, não precisa mexer: o Cloudflare já recusa.

O destino anterior de cada troca fica em **Atividades**. Agora, [confira a troca](#depois-da-troca).

## Trocar os registros MX

Para o domínio que hoje recebe por outro provedor. O Cloudflare só começa a receber depois que os MX do outro provedor saem, e por alguns minutos o domínio fica sem nenhum. A maioria dos servidores tenta de novo mais tarde, mas uma mensagem enviada nesse intervalo pode atrasar meia hora ou mais, ou ser devolvida.

**Na véspera:**

1. Em **DNS > Records**, reduza o **TTL** dos MX atuais para 5 minutos. A redução só vale depois que o TTL antigo passa.
2. Se já existe um SPF no domínio, inclua nele `include:_spf.mx.cloudflare.net`, antes do `~all` ou `-all`. Por exemplo, `v=spf1 include:_spf.example.net ~all` vira `v=spf1 include:_spf.example.net include:_spf.mx.cloudflare.net ~all`. Não crie outro: só pode haver um. Se não existe nenhum, o Cloudflare cria o dele na troca.

**Na troca:**

1. Em **Domínios**, abra o domínio e confira se cada endereço diz "As mensagens chegam ao Andoriko". Isso confirma a regra. O recebimento e o MX ainda aparecem como problema. Se um endereço tiver o botão **Resolver**, use-o.
2. Deixe duas abas do painel do Cloudflare abertas: **DNS > Records**, no domínio, e **Compute > Email Service > Email Routing**.
3. Na primeira, apague só os registros MX do domínio que são do provedor anterior.
4. Na segunda, logo em seguida, aperte **Onboard Domain**, escolha o domínio, confira os registros e aperte **Done**. O botão **Ligar recebimento** do Andoriko faz o mesmo, mas pode demorar mais: ele espera a remoção dos MX antigos aparecer na internet.
5. Se o provedor anterior aceitava etiquetas, volte logo a **Domínios**, no domínio, e aperte **Ligar** no item **Etiquetas**. Desligadas, `nome+etiqueta@` é recusado se não houver regra geral.
6. Na mesma tela, confira de novo se todos os endereços continuam certos. Um endereço sem regra é recusado, e quem escreveu não tenta de novo.
7. De outro serviço, escreva para cada endereço.

Servidores que guardaram os MX antigos ainda entregam no provedor anterior por algum tempo. Mantenha a conta dele aberta e olhe as caixas de lá nos primeiros dias.

## Depois da troca

### No mesmo dia

1. Escreva para cada endereço de outro serviço e responda pelo Andoriko.
2. Em **Domínios**, nenhum item deve aparecer como **Problema**.
3. Exporte do sistema anterior o que chegou depois da primeira exportação e importe. Pode usar o arquivo inteiro: o que já está na caixa não duplica. Repita se mais mensagens chegarem lá.
4. Peça a quem usa para olhar também o spam.

### Nas duas primeiras semanas

Olhe a **Visão geral** todo dia. Uma mensagem recebida com falha não se perdeu: o original está guardado, e a tela permite tentar de novo.

**Procure endereços esquecidos.** No Cloudflare, em **Compute > Email Service > Email Routing**, no domínio, abra o **Activity log** e olhe as mensagens recusadas (**Rejected**) e descartadas (**Dropped**). Um endereço seu ali ficou de fora: inclua-o em uma caixa e confira a regra em **Domínios**.

**Compare as contagens** de cada dia, em UTC, a partir do primeiro dia completo depois da última troca:

1. **No Cloudflare:** no mesmo **Activity log**, conte as mensagens tratadas por um Worker (**Handled**) em um dia UTC. Se o painel mostrar a hora local, converta: no horário de Brasília, o dia vai das 21h da véspera às 21h.
2. **No Andoriko:** no terminal, na pasta da instalação, troque o domínio e rode:

    ```bash
    pnpm --filter @andoriko/worker exec wrangler d1 execute andoriko --config wrangler.install.json --remote --command "SELECT date(received_at / 1000, 'unixepoch') AS day, status, count(*) AS total FROM inbound_deliveries WHERE recipient LIKE '%@example.com' GROUP BY day, status ORDER BY day DESC, status"
    ```

    Se instalou pelo botão, rode só o `SELECT` na aba **Console** do banco `andoriko`, na página do **D1** no painel do Cloudflare.

O total do Cloudflare deve ser igual à soma de `processed` (na caixa), `duplicate` (repetida, já estava na caixa) e `failed` (com falha). A consulta só conta mensagens: não mostra remetente, assunto nem conteúdo. Ela não inclui os subdomínios nem o que foi importado.

- **`pending`** ainda está na fila. Se passar de 15 minutos, o Andoriko tenta de novo sozinho.
- **Uma diferença pequena perto da meia-noite UTC** pode ser uma mensagem contada no dia vizinho. Some os dois dias.
- **Uma diferença que continua** precisa de explicação antes de migrar o próximo domínio.

O Cloudflare guarda esses números por cerca de 30 dias.

### Encerrar

> Antes da v1.0, não use o Andoriko como o único lugar de um e-mail importante. Se encerrar mesmo assim, baixe uma cópia em **Backup** e guarde-a fora do Cloudflare.

Depois de duas semanas sem perda, o domínio está migrado. Encerrar o sistema anterior é opcional e não tem volta rápida. Se nada mais o usa:

1. exporte dele o que falta, importe no Andoriko e confira;
2. tire do SPF e do DNS o que era dele;
3. encerre a conta ou apague o sistema.

## Voltar atrás

Volte se as mensagens não chegam, se são recusadas ou se a contagem não fecha e você não acha o motivo. O que já chegou ao Andoriko continua nele.

**Não apague as caixas nem os endereços do Andoriko antes de terminar.** Enquanto uma regra apontar para ele, um endereço sem caixa é recusado.

### Se você trocou as regras

O Andoriko não desfaz a troca: use o painel do Cloudflare, em **Compute > Email Service > Email Routing > Routing Rules**, com as anotações da etapa 1.

1. **Regra geral:** devolva a ação e o destino. Se estava desligada, desligue.
2. **Endereço que tinha regra:** edite a regra, que agora se chama `Andoriko: endereço`, e devolva o nome, a ação e o destino. Se estava desligada, desligue de novo: a troca a ligou.
3. **Endereço que não tinha regra:** apague a que o Andoriko criou. Ele volta a seguir a regra geral.
4. **Etiquetas:** se você as mudou, volte como estavam.

A mudança vale para as mensagens novas. Siga para [os dois casos](#nos-dois-casos).

### Se você trocou os registros MX

O recebimento do Cloudflare fica ligado até o fim, para nenhuma mensagem encontrar a porta fechada. Se o domínio usa MTA-STS e só autoriza o Cloudflare, resolva isso antes, como em [Anotar como está hoje](#1-anotar-como-está-hoje).

1. No domínio, em **Email Routing > Settings > DNS records**, aperte **Unlock** nos registros.
2. Em **DNS > Records**, crie de novo os MX do provedor anterior, com o servidor e a prioridade anotados. Não edite os do Cloudflare para isso: eles seriam apagados na etapa 6 desta lista.
3. Apague os três MX do domínio que terminam em `mx.cloudflare.net`. Não mexa nos de `cf-bounce`, que são do envio.
4. Espere pelo menos o TTL deles, que é de 5 minutos em **Auto**. Até lá, uma mensagem pode chegar a qualquer um dos dois.
5. De outro serviço, escreva para um endereço. Só continue quando a mensagem chegar ao sistema anterior.
6. Tenha à mão o SPF anotado. Em **Email Routing > Settings**, aperte **Disable Email Routing**, que pode apagar o SPF do domínio.
7. Em **DNS > Records**, deixe o SPF como estava nas anotações: se sumiu, crie-o de novo; se ficou, tire o `include:_spf.mx.cloudflare.net` da véspera; se o domínio não tinha nenhum, apague o que o Cloudflare criou.

### Nos dois casos

1. De outro serviço, escreva para cada endereço. A mensagem deve chegar ao sistema anterior.
2. **Antes de enviar por ele, veja o DMARC.** Se o registro foi criado com `p=reject` e o sistema anterior não passa nele, mude para `p=none` e espere o TTL. Os outros registros de envio do Andoriko, em `cf-bounce`, não atrapalham.
3. Em **Agendados**, cancele o que ainda não saiu do Andoriko e agende no sistema anterior.
4. Em **Visão geral**, tente de novo as mensagens recebidas com falha. As que não entram em uma caixa não vão na exportação.
5. Espere 15 minutos. Quem acessa cada caixa a baixa em **Exportar mensagens** e importa no sistema anterior. O arquivo traz a caixa inteira, com o que foi importado: se o outro sistema não reconhece repetidas, use uma pasta separada. Veja [o que fica de fora](uso.md#exportar-mensagens).

Para tentar de novo, corrija a causa e recomece em [Conferir antes da troca](#5-conferir-antes-da-troca). As caixas e as mensagens importadas continuam lá.
