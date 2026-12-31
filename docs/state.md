# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Publicado:** `v0.1.1`, em 2026-12-25. F0 a F5 entregues, com os gates aprovados.
- **Fase atual:** [F5.5](fases/F5.5-conforto.md), em 15 PRs, só na `dev`. O gate da [v0.1](fases/v0.1.md) continua aberto: outra pessoa instala só pelo guia. **Nenhuma versão sai antes dele.**
- **Na `dev`, sem versão:** PR 1 da F5.5, fotos de perfil e avatares prontos.
- **Próximo passo:** PR 2 da F5.5, `feature/unsubscribe`.
- **Depois:** F6, com os domínios migrados um por vez, e a v1.0 ([planejamento](01-planejamento.md)).

## Depende do dono

- **Para publicar a próxima versão:** a pessoa do gate da v0.1, com domínio no Cloudflare, Workers Paid e R2.
- **Para os PRs 12 a 14 da F5.5:** contas no Amazon SES, no Brevo e no Mailjet.
- **Para a F6:** a lista dos domínios, do menos ao mais crítico.
- **Para a v1.0:** pesquisar a marca no INPI.

## Falta provar

| O quê                                              | Antes de                           |
| -------------------------------------------------- | ---------------------------------- |
| Devolução real, com o aviso e a lista de supressão | F6                                 |
| Importação de um arquivo real do Google Takeout    | F6                                 |
| Troca de senha com um e-mail de verdade            | F6                                 |
| Telas do diagnóstico de domínios em uma conta real | F6                                 |
| Envio real pelo Resend e por SMTP                  | Migrar um domínio que use um deles |
| Foto escolhida em um celular de verdade            | Gate da F5.5                       |
| Zoom dos campos em um iPhone, e o app no Safari    | v1.0                               |
| Leitor de tela                                     | v1.0                               |
| Botão de instalar com domínio próprio              | v1.0                               |

## Limites conhecidos

- Com busca ou filtro de não lidas, não dá para selecionar o que não foi carregado, até a API aceitar o mesmo filtro. Fica para depois da v1.0.
- Os pontos do filtro de spam são uma estimativa. O ajuste vem com o uso real, na F6.
- A lista virtual da lib avisa do `ResizeObserver` no console ao mudar de largura. Não afeta o uso.
- Uma entrega com falha só aparece em **Visão geral**, sem aviso. A F6 resolve.
