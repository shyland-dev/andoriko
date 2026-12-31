# Planejamento

> Estado: **aprovado em 2026-12-22**. Recursos e fases em [02-funcionalidades.md](02-funcionalidades.md), arquitetura em [03-arquitetura.md](03-arquitetura.md) e interface em [04-interface.md](04-interface.md).

## O que é

E-mail profissional nos seus próprios domínios, rodando na sua própria conta Cloudflare. Código aberto, licença MIT, da SHYLAND DEV.

**Promessa:** um e-mail self-hosted para quem tem vários domínios, simples de instalar, seguro por padrão e bom de usar no celular.

**Para quem:** devs, freelancers e pequenas empresas com um ou mais domínios no Cloudflare.

## Princípios

1. **E-mail primeiro.** Calendário, contatos e arquivos só entram depois da v1.0.
2. **Nada pago dentro do código.** Todo recurso é MIT, sem chave de licença nem limite de usuários.
3. **Menor privilégio.** O token usado em produção nunca pode editar Workers.
4. **Nenhuma mensagem se perde.** O original é gravado antes de qualquer processamento.
5. **Sem telemetria.** As únicas conexões externas são as que o admin liga.

## Fora do escopo

Envio em massa e marketing, servidor SMTP próprio, hospedagem gerenciada para terceiros e apps nativos. O app web instalável cobre o celular.

## Decisões

| Tema                  | Decisão                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Nome                  | Andoriko                                                                                       |
| Licença               | MIT, código original ([ADR 0001](adr/0001-licenca-e-origem-do-codigo.md))                      |
| Plataforma até a v1.0 | Só Cloudflare ([ADR 0002](adr/0002-plataforma-cloudflare.md))                                  |
| Plano oficial         | Workers Paid, obrigatório. O Free ficou fora: a [F0](provas.md) mediu CPU acima do limite dele |
| Linguagem e stack     | TypeScript em tudo, Angular no frontend ([ADR 0003](adr/0003-stack-typescript.md))             |
| Repositório           | Público desde o início, com aviso de "não usar em produção" até a v1.0                         |
| Escopo da v1.0        | F0 a F6, só e-mail                                                                             |

## Fases

Cada fase termina em um **gate**: o dono testa e aprova antes da próxima. Exceção, decidida em 2026-12-31: a F5.5 começa na `dev` enquanto o gate da v0.1 espera outra pessoa, e nenhuma versão é publicada antes dele.

| Fase                                          | Entrega                                                                                   | Gate                                                            | PRs       |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------- |
| [**F0 Provas**](fases/F0-provas.md)           | Medições e provas do que depende do Cloudflare                                            | Relatório com números e decisão sobre o plano Free              | 2         |
| [**F1 Fundação**](fases/F1-fundacao.md)       | Monorepo, CI, schema, instalação, login, layout, temas e idiomas                          | Instalar do zero e entrar                                       | 7         |
| [**F2 Receber**](fases/F2-receber.md)         | Entrada, conversas, pastas, busca, leitura segura, anexos, tempo real                     | Receber e ler e-mails reais em endereços de teste               | 8         |
| [**F3 Enviar**](fases/F3-enviar.md)           | Editor, respostas, rascunhos, assinaturas, agendar, desfazer, falha visível               | Conversar com Gmail e Outlook sem cair no spam                  | 9         |
| [**F3.5 App**](fases/F3.5-app.md)             | Notificações e abertura sem internet                                                      | Receber no celular o aviso de um e-mail real, com o app fechado | 2         |
| [**F4 Administrar**](fases/F4-administrar.md) | Domínios, DNS com diagnóstico e reparo, caixas, aliases, usuários, registro de atividades | Conectar um segundo domínio sem abrir o painel do Cloudflare    | 7         |
| [**F5 Confiar**](fases/F5-confiar.md)         | Backup e restauração, importar e exportar, spam, filtros, supressão                       | Restaurar um backup em instalação vazia                         | 8         |
| [**v0.1**](fases/v0.1.md)                     | Documentação, aviso de versão nova, demonstração                                          | Outra pessoa instala só pelo guia                               | 4         |
| [**F5.5 Conforto**](fases/F5.5-conforto.md)   | Fotos de perfil, adiar, pastas, modelos, resposta automática, mais provedores             | Trocar a foto no celular e vê-la na conversa de outra pessoa    | 15        |
| **F6 Produção**                               | Uso real em domínios de produção, um por vez                                              | 2 semanas sem perda em cada um. Vira **v1.0**                   | 3         |
| **F7 Integrar**                               | API com chaves, webhooks, MCP, assistente de IA opcional                                  | Um agente lê e prepara rascunhos com aprovação                  | 6 a 8     |
| **F8 Equipes**                                | Caixas compartilhadas, atribuição, notas internas, SSO                                    | Duas pessoas na mesma caixa sem conflito                        | 4 a 6     |
| **F9 Entregabilidade**                        | Relatórios DMARC e TLS, MTA-STS, BIMI, promoções                                          | Painel com dados reais                                          | 4 a 6     |
| **F10 Expandir**                              | Contatos, JMAP, calendário, CalDAV e CardDAV                                              | Decidir pela demanda real                                       | a definir |

O detalhe por PR é escrito só para a fase atual e a próxima. As demais são detalhadas no gate anterior, com o que se aprendeu até lá.

## Definição de pronto de cada PR

- Lint, tipos, testes e build verdes.
- Teste negativo de autorização, se tocar em dados.
- Interface conferida em celular e desktop, nos dois temas e nos dois idiomas.
- Documentação e changelog atualizados.

## Entrada em produção (F6)

A fase tem quatro etapas, nesta ordem:

1. **`feature/delivery-monitoring`:** uma entrega com falha avisa dono e admin. Hoje ela só aparece em **Visão geral**.
2. **`docs/migration-guide`:** a troca e a volta atrás, seguidas em um domínio de teste.
3. **Migrar os domínios, um por vez**, com 2 semanas sem perda em cada um. "Sem perda" é a conta do dia, em UTC e por domínio: o que o painel do Cloudflare mostra como encaminhado ao Worker é igual à soma de processadas, duplicadas e falhas.
4. **`chore/release-v1`:** todos os domínios aprovados e os avisos de "não usar em produção" removidos.

Vale para qualquer domínio que hoje receba e-mail por outro sistema:

1. Exportar os originais `.eml` e fazer backup do sistema atual.
2. Começar pelo domínio menos crítico.
3. Recriar caixas e aliases e importar as mensagens.
4. Trocar as regras de endereço **e** o catch-all: as regras de endereço têm prioridade sobre ele.
5. Testar recebimento e envio, com SPF, DKIM e DMARC.
6. Manter o sistema anterior instalado até o fim da F6. A volta atrás é reapontar as regras.

## Riscos

| Risco                                 | Impacto                   | Resposta                                                                          |
| ------------------------------------- | ------------------------- | --------------------------------------------------------------------------------- |
| Perda de mensagem                     | Crítico                   | Gravar o original primeiro, fila de falhas, alerta e teste de falha em cada etapa |
| Falha de segurança em projeto público | Alto                      | Testes de autorização, revisão por fase, canal privado                            |
| Escopo crescer demais                 | Projeto não termina       | Nada da F7 em diante antes da v1.0                                                |
| Dependência do Cloudflare             | Mudança de preço ou regra | `packages/core` independente e exportação completa                                |
| Manutenção contínua                   | Abandono                  | Escopo enxuto e atualização automática de dependências                            |

## Pendências fora do código

- Pesquisar a marca "Andoriko" no INPI.
