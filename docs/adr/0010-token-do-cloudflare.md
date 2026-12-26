# 0010: Token do Cloudflare

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

Diagnosticar e configurar domínios pela tela exige que o Worker fale com a API do Cloudflare.

## Decisão

- O token é opcional. Sem ele, tudo continua possível pela CLI.
- É um **token da conta**, criado por um link que já traz as permissões pelo id. No link de token de usuário, as permissões de e-mail não têm chave e somem sem aviso.
- Pede três permissões, todas limitadas aos domínios escolhidos: Zone Read, Zone Settings Write e Email Routing Rules Write.
- **Email Sending fica de fora.** No Cloudflare, ela só existe para a conta inteira: com ela, quem obtivesse o token enviaria por qualquer domínio da conta. Os registros de envio são conferidos no DNS público, e ativar o envio continua em `pnpm andoriko domain enable`.
- Só o dono guarda, troca ou remove, com a identidade confirmada, e cada mudança fica no registro de atividades. O valor é conferido antes de guardar, cifrado com a `ENCRYPTION_KEY`, e nenhuma rota o devolve.
- O Worker sabe o próprio nome por `WORKER_NAME`, gravado pela CLI, para reconhecer as regras que são desta instalação.

## Consequências

- Conectar um domínio novo ao envio ainda passa pela CLI.
- Ligar o recebimento cabe em Zone Settings Write: o próprio Cloudflare cria os registros. Trocar o MX ou o SPF de outro serviço exigiria editar o DNS, e continua no painel.
- Remover o token do Andoriko não o apaga no Cloudflare. A tela avisa.
