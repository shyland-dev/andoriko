# 0013: Instalar pela CLI, sem botão de deploy

- **Status:** substituído pelo [0014](0014-botao-de-deploy.md)
- **Data:** 2026-12-25

## Contexto

O plano previa um botão "Deploy to Cloudflare" na v0.1. Ele copia o repositório para a conta da pessoa, cria os recursos e publica. A [documentação](https://developers.cloudflare.com/workers/platform/deploy-buttons/) avisa que ele não suporta monorepo por completo: um subdiretório precisa estar isolado, com todas as dependências dentro dele. O Worker do Andoriko usa pacotes de fora da pasta dele e serve a interface de outra.

O botão também não gera as chaves de criptografia e das notificações: a pessoa teria de criar cada uma e colar em um formulário.

## Decisão

A instalação e a atualização são só pela CLI.

## Consequências

- Quem instala precisa de Git, Node e pnpm. O guia parte do zero.
- Há um caminho só para testar, e as chaves são sempre geradas da forma certa.
- Reavaliar se o Cloudflare passar a aceitar monorepos.
