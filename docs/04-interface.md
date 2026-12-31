# Interface

## Regras

- Toda a UI usa `@shyland-dev/ui`. Antes de criar um componente, conferir se a lib já tem.
- Componente genérico que falta nasce na lib, por PR próprio, e só depois é usado aqui.
- Toda medida usa `calc(var(--shy-responsive-unit) * N)`. Nunca `px`, `em`, `rem`, `ch`, `vh` ou `vw`. Exceções: `0`, `%`, `fr`, tempo, ângulo e os tokens `--shy-dynamic-*`.
- CSS só com longhands. Nada de `margin`, `padding`, `flex`, `border`, `background`, `font`, `gap`, `inset`, `overflow`, `transition` ou `animation`.
- Cores, fontes e motion só pelos tokens `--shy-*`. Variáveis próprias em kebab-case.
- `:hover` só dentro de `@media (hover: hover)`.
- Tema escuro por padrão, com opção de claro.
- O Stylelint confere no CI unidades, shorthands, cores literais, nomes depreciados e `:hover` (que só entra pelo mixin `shy-state(hover)` da lib).
- Só os ícones registrados em `app.config.ts` entram no bundle. Um ícone não registrado baixa o catálogo inteiro.
- Todo texto da tela fica em `apps/web/src/app/i18n/`. Falta de tradução é erro de compilação. Só o português entra na primeira carga; os outros idiomas são baixados quando alguém os usa.

## Identidade

Andorinha e correio aéreo, como decidido no [ADR 0004](adr/0004-identidade-visual.md).

- **Cores:** `apps/web/src/styles/palette.css`, o único arquivo com cor literal. As telas usam os tokens `--shy-color-*` e, para o destaque, `--andoriko-color-accent`.
- **Fonte:** M PLUS 1 na interface e JetBrains Mono em código, servidas pelo próprio Worker.
- **Faixa aérea:** `--andoriko-airmail`, só decorativa. Uma por tela.
- **Logo:** `apps/web/public/logo.svg`, também usado como favicon.

## Celular e desktop

|                   | Celular                                     | Desktop                                     |
| ----------------- | ------------------------------------------- | ------------------------------------------- |
| Navegação         | Menu hambúrguer com drawer                  | Barra lateral fixa                          |
| Botões            | Só ícone, com nome acessível                | Rótulo longo e descritivo                   |
| Leitura           | Uma tela por vez: lista, depois conversa    | Duas ou três colunas                        |
| Ações da mensagem | As principais visíveis, o resto no menu "⋯" | As principais com rótulo, o resto no "⋯"    |
| Escrever          | Tela inteira                                | Painel sobre a lista, com opção de expandir |

O modo compacto usa os mixins da lib ou `@media (max-aspect-ratio: 3/5)`.

## Telas da v1.0

| Área    | Telas                                                    | Fase |
| ------- | -------------------------------------------------------- | ---- |
| Entrada | Primeira configuração, login, segundo fator, recuperação | F1   |
| Conta   | Perfil, segurança, sessões, aparência e idioma           | F1   |
| E-mail  | Lista, conversa, busca                                   | F2   |
| Escrita | Editor, rascunhos, agendados, falhas de envio            | F3   |
| Admin   | Visão geral, domínios, caixas, usuários, atividades      | F4   |
| Dados   | Filtros, spam, importar, exportar, backup                | F5   |

## Padrões de uso

- **Desfazer em vez de confirmar.** Arquivar, mover e excluir agem na hora, com desfazer. Confirmação só no que não tem volta.
- **Todo estado tem tela:** carregando, vazio, erro com ação e sem conexão.
- **Falha de envio nunca é silenciosa.** Aparece na lista, na conversa e no menu.
- **Nada muda no DNS sem mostrar antes** o que será criado, alterado ou removido.
- **Texto da interface** curto, com o verbo da ação no botão. Mensagem de erro diz o que houve e o que fazer.
- **Teclado:** tudo alcançável, com atalhos para as ações frequentes e uma paleta de comandos.

## Lista de mensagens

- Cada pasta tem endereço (`/`, `/starred`, `/archive`, `/all`, `/spam`, `/trash`), e `?mailbox=` escolhe a caixa. O texto da busca nunca vai para o endereço nem para o histórico.
- A tela muda antes da resposta. Se a API recusar, a lista é lida de novo e um aviso diz o que houve.
- "Selecionar tudo" na pasta só aparece sem busca e sem filtro, porque a API muda a pasta inteira.
- Teclado: Tab entra na linha ativa e segue para os botões dela, setas movem, Enter abre, Espaço seleciona e Shift+Espaço seleciona o intervalo.
- O que chega entra sem mover a rolagem nem mudar a seleção. Os resultados de uma busca não mudam enquanto a pessoa lê.

## Conversa

- Abre em `?thread=`, ao lado da lista no desktop e no lugar dela no celular. "Voltar" fecha. A largura da lista fica guardada no navegador.
- Começam abertas a última mensagem e as não lidas. Abrir marca como lida, sem aviso.
- Resposta que chega com a conversa aberta aparece fechada, com o selo "Nova", e só vira lida ao ser aberta.
- Mensagem com cores próprias fica sobre fundo claro, nos dois temas. As demais seguem o tema.
- Boletim mais largo que a tela é reduzido até 55%. Além disso, rola para o lado.
- DMARC reprovado mostra um alerta. Aprovado mostra "Verificado", e sem resultado, "Não verificado".
- Ao lado de cada mensagem fica a foto da caixa que a enviou ou, sem ela, a da pessoa que usa a caixa sozinha. Sem foto, ou com o remetente não verificado, ficam as iniciais.
- Todo anexo aparece na lista, inclusive a imagem que já está no texto: alguns programas marcam assim o que a pessoa anexou.

## Escrever

- Uma mensagem por vez. O painel fica sobre a lista, e a página atrás continua em uso até ele ser expandido. No celular ocupa a tela inteira.
- Salva 800 ms depois da última tecla e ao esconder a aba. Sem conexão, mostra "Não salvo", tenta de novo sozinho e não deixa fechar. O navegador pergunta antes de fechar a aba com algo por salvar.
- Se outra aba salvou depois, nada é gravado até a pessoa escolher entre guardar o dela como novo e ver a outra versão.
- Enviar fecha o painel e oferece desfazer por 8 segundos, menos que o prazo do servidor. Desfazer reabre a mensagem.
- Excluir some na hora e só apaga do servidor quando o prazo de desfazer acaba.
- Se um destinatário já devolveu ou marcou como spam, a tela diz qual e por quê, e pergunta antes de enviar. Voltar deixa a mensagem aberta como estava.
- Endereço inválido continua no campo, marcado, e impede o envio.
- O editor só produz o que a API aceita. O que é colado perde o resto da formatação.
- Tab sai do texto, em vez de recuar (WCAG 2.1.2). Escape fecha guardando, e Ctrl+Enter envia.
- O painel e o editor são baixados na primeira vez que a pessoa escreve.

## Anexos e imagens

- O clipe anexa arquivos, e o botão de imagem as põe no texto. Também dá para colar e arrastar: uma imagem solta no texto entra nele, e o resto vira anexo.
- Os arquivos sobem um por vez, com a porcentagem ao lado, e seguem subindo se a mensagem for fechada. O que falha fica na lista, com "Tentar de novo".
- Só dá para enviar depois que tudo subiu. A mensagem leva até 18 MB, contando o que segue da original. O arquivo que passa disso vai como link, por 30 dias, e a lista diz isso antes do envio. O limite do link é de 95 MB.
- Quem recebe abre o link em uma página com nome, tamanho e validade, sem precisar de conta ([ADR 0006](adr/0006-link-para-arquivo-grande.md)).
- Tocar em uma imagem abre o campo da descrição, para quem não a vê. Ela sai com até 640 pontos de largura.
- Uma imagem tirada do texto não sai na mensagem, mas fica guardada para o desfazer, até faltar espaço.

## Fotos

- A da pessoa fica em **Conta**, e a da caixa, na página dela. As duas usam o mesmo campo: enviar, criar um avatar e remover, que pergunta antes.
- O ajuste mostra em um círculo o que os outros verão. Dá para arrastar, usar as setas e aproximar até 4 vezes. O arquivo guarda o quadrado inteiro.
- O avatar combina um desenho com uma cor da paleta e é guardado como foto. Não muda com o tema.

## Assinatura e sugestões

- A assinatura é de cada pessoa em cada caixa e fica em **Assinaturas**, com a mesma formatação do texto, sem imagens.
- Ao escrever, ela aparece abaixo do texto, fora do editor: trocar de remetente troca a assinatura sem mexer no que foi escrito. Dá para tirá-la de uma mensagem e incluir de novo.
- Os campos de destinatário sugerem até 8 pessoas, por nome ou endereço, sem diferenciar acento. Quem mais recebe mensagens da pessoa vem antes.
- O filtro acontece no navegador: o que a pessoa digita não vai para o servidor.

## Responder e encaminhar

- Os botões ficam no fim de cada mensagem aberta. "Responder a todos" só aparece quando inclui mais alguém.
- A resposta sai pelo endereço que recebeu a mensagem. Responder a todos deixa de fora todos os endereços da pessoa.
- Responder ao que a própria pessoa enviou continua com quem recebeu.
- O texto citado é montado pelo servidor, a partir da original, e não passa pelo editor: assim tabelas e imagens chegam inteiras. A pessoa pode ver ou tirar, mas não alterar.
- Encaminhar leva os anexos, que podem ser tirados um a um. As imagens do corpo seguem com o texto citado.
- Fechar uma resposta sem escrever nada não cria rascunho.

## Comandos e atalhos

- Ctrl+K (ou ⌘K) abre a paleta em qualquer tela, com pastas, caixas, páginas e as ações do momento. O menu tem o botão "Comandos", para quem usa toque.
- Teclas: `c` escreve, `r` responde, `a` responde a todos, `f` encaminha, `/` busca, `j` e `k` trocam de conversa, `e` arquiva, `#` exclui, `!` marca como spam, `i` move para a entrada, `u` alterna lida e não lida, Escape fecha e `?` mostra os comandos.
- Atalhos de uma tecla não valem em campo de texto e podem ser desligados em **Aparência e idioma** (WCAG 2.1.4).

## App instalável

- O manifesto e os ícones permitem instalar pelo navegador. "Instalar app" fica no menu e na paleta, só onde dá para instalar.
- Um convite aparece 4 segundos depois que o navegador permite, para quem já entrou. O botão dele abre a instalação do próprio navegador. No iPhone e no iPad, que não têm isso, mostra os passos.
- Quem recusa só vê o convite de novo depois de 14 dias. Ele sai da frente quando a pessoa começa a escrever ou abre o menu, e isso não conta como recusa.
- Depois que a pessoa entra, os arquivos da interface ficam guardados no aparelho, e o app abre sem internet. Mensagens e respostas de `/api` nunca são guardadas. Quem só abre um link de arquivo não recebe nada disso.
- Sem internet, o topo mostra o selo "Sem conexão". Aberto assim, o app explica por que não há mensagens e volta sozinho ao mesmo endereço quando a conexão volta.
- Versão nova avisa e espera: só troca quando a pessoa pede, no aviso, no menu ou na paleta. Com um rascunho por salvar ou um anexo subindo, não troca e diz por quê. O aviso sai da frente de quem escreve.
- **Notificações** são ligadas por aparelho, em **Conta**. A permissão só é pedida no clique. Quando não dá para ligar, a tela diz por quê: app não instalado no iPhone, permissão bloqueada, navegador sem suporte ou serviço desligado no Brave.
- O aviso mostra remetente e assunto. A pessoa pode trocar por só "Mensagem nova", porque ele aparece na tela bloqueada.

## Acessibilidade

Meta: WCAG 2.2 AA. Foco visível, alvo de toque adequado, leitura correta por leitor de tela, `prefers-reduced-motion` e cores forçadas respeitados. A lista de mensagens é navegável por teclado e anuncia seleção e itens novos.

## O que a lib já cobre

`app-shell`, `drawer`, `list`, `menu`, `dialog`, `tabs`, `segmented`, `table`, `form-field`, `input`, `combobox`, `chip-input`, `date-time-picker`, `file-dropzone`, `badge`, `avatar`, `skeleton`, `empty-state`, `snackbar`, `stepper`, `tooltip`, `scrollbar`, `theme-toggle`, `virtual-list`, `splitter` e paleta de comandos, entre outros.

## O que falta na lib

| O que                                       | Para quê                                                         | Fase |
| ------------------------------------------- | ---------------------------------------------------------------- | ---- |
| Entradas separadas por componente no pacote | Hoje o que só uma tela usa entra no primeiro carregamento do app | -    |

O editor de texto fica neste repositório, por ser específico de e-mail.
