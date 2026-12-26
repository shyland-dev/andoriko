# 0014: Botão de deploy com um pacote por versão

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

O [0013](0013-sem-botao-de-deploy.md) descartou o botão "Deploy to Cloudflare", porque ele não suporta monorepo e não gera chaves. As duas limitações valem para o repositório como está, e não para um pacote já compilado.

## Decisão

- Cada publicação na `prod` grava o pacote na branch `deploy`, que só a automação altera. Ela não guarda código-fonte nem se mistura com o histórico das outras.
- O botão copia só a pasta `andoriko/` dessa branch: a configuração da instalação e um script. A cópia não muda depois.
- A cada build, o script baixa a pasta `app/` da branch `deploy` e a publica. **Atualizar é iniciar outro build**, com um commit na cópia: a pessoa troca a data no fim do `README.md`. O "Retry build" do painel não serve, porque o Cloudflare recusa repetir o primeiro build. Se não der para baixar, o build para: uma versão antiga não combinaria com o banco já atualizado.
- O script usa os mesmos módulos da CLI. Ele gera as chaves que faltam, nunca troca as que existem e mostra um código de configuração novo a cada build enquanto não há conta.
- Sem perguntas possíveis no build, ele para antes de alterar algo se o endereço já for usado, se o banco for de outra instalação ou se não souber quais chaves existem.
- Um Worker instalado pelo botão tem a variável `INSTALLED_BY`, para a tela explicar a atualização certa.

A CLI continua como alternativa.

## Consequências

- Instalar deixa de exigir Git, Node e pnpm no computador.
- Todas as filas aparecem no `wrangler.jsonc` da cópia com um binding, porque o botão só cria as que têm um. O Worker publicado não recebe os dois que não usa.
- O código de configuração fica no registro do build, que só quem acessa a conta lê. Ele deixa de valer com a primeira conta.
- O repositório cresce alguns MB por versão.
- Uma organização do GitHub que exige PR nas branches novas impede o Cloudflare de criar a cópia.
