# ADR 0007: Resend, Amazon SES e SMTP, com cliente próprio

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

O Cloudflare é o provedor padrão, mas quem já tem outro, ou ainda não pode enviar por ele, precisa de uma alternativa. O Workers não abre conexão na porta 25, e as bibliotecas de SMTP mais usadas dependem de módulos do Node que ele só cobre em parte.

## Decisão

- O provedor é escolhido **por domínio**. Sem escolha, é o Cloudflare.
- O Resend é chamado direto pela API HTTP. O SMTP e a montagem da mensagem são código do projeto, sobre `cloudflare:sockets`, sem dependência nova.
- O Amazon SES também é chamado pela API HTTP (v2), com a assinatura da AWS feita com `crypto.subtle`. Ele recebe a mesma mensagem montada para o SMTP, gerada em pedaços enquanto sai, e pede uma chave de acesso permanente, com a região.
- **SMTP só em 465 e 587, sempre com TLS.** Na 587, sem `STARTTLS` a senha não é enviada.
- A credencial é cifrada com a `ENCRYPTION_KEY` e presa ao domínio. Ela nunca volta da API, e qualquer mudança pede que seja digitada de novo: se a guardada valesse para outro servidor, trocar o servidor bastaria para descobri-la.
- Antes de salvar, o Andoriko confere a credencial sem enviar nada.
- Só muda o provedor o dono, com a identidade confirmada há pouco ([ADR 0009](0009-papeis.md)).
- Um destinatário recusado no SMTP cancela o envio inteiro: entregar a uma parte pareceria um envio completo.

## Consequências

- No SMTP, a devolução chega como e-mail na caixa do remetente. No Resend, entregas e devoluções só aparecem no painel dele, até existir uma rota para os avisos.
- O Resend só informa o `Message-ID` a uma chave de acesso total. Com uma que só envia, a primeira resposta pode abrir outra conversa.
- O SES não tem chave de repetição. Se a conexão cai depois de o pedido inteiro sair, o envio fica em dúvida e não se repete. A devolução chega como e-mail na caixa do remetente, enquanto o encaminhamento de avisos do SES estiver ligado, que é o padrão.
- O SES troca o `Message-ID`. O Andoriko o monta com o id da resposta e o domínio da região, para ligar as respostas à conversa.
- A chave do SES precisa das permissões `ses:SendEmail` e `ses:SendRawEmail`, e elas podem valer só para o domínio.
- Se a `ENCRYPTION_KEY` mudar, os envios do domínio falham com motivo visível até a credencial ser digitada de novo. Nada sai por outro provedor sem a pessoa saber.
