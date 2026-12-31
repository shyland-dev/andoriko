# Andoriko

E-mail self-hosted nos seus próprios domínios, rodando na sua própria conta Cloudflare. Código aberto, licença MIT.

[Read in English](README.md)

> **Estado: no começo.** Já dá para instalar e usar no dia a dia, mas não faça dele o único lugar de um endereço importante antes da v1.0.

<p>
  <img src="docs/images/desktop-pt-BR.png" alt="Uma conversa aberta no Andoriko, no desktop, tema escuro" height="380" />
  <img src="docs/images/celular-pt-BR.png" alt="A caixa de entrada no celular, tema claro" height="380" />
</p>

## Objetivos

- Vários domínios e caixas em um só lugar, sem limite de usuários nem chave de licença.
- Seguro por padrão: tokens com o mínimo de permissão, imagens remotas bloqueadas e sem telemetria.
- Nenhuma mensagem perdida: o original é gravado antes de qualquer processamento.
- Interface rápida no celular e no desktop, em português e inglês.

## Requisitos

Uma conta Cloudflare no plano Workers Paid e pelo menos um domínio no Cloudflare.

## Instalação

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/shyland-dev/andoriko/tree/deploy/andoriko)

O botão instala na sua conta a última versão publicada. Antes, veja o [guia de instalação](docs/instalacao.md): ele diz o que é preciso ter e como instalar pelo terminal.

Experimente no próprio computador, com mensagens fictícias e sem conta no Cloudflare. É preciso ter Git, Node 26.1 ou mais novo e pnpm 12:

```bash
git clone --branch prod https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm andoriko demo
```

## Documentação

[Instalação](docs/instalacao.md), [uso](docs/uso.md), [migrar um domínio](docs/migracao.md), [mudanças](CHANGELOG.md), [planejamento](docs/01-planejamento.md), [funcionalidades](docs/02-funcionalidades.md), [arquitetura](docs/03-arquitetura.md) e [interface](docs/04-interface.md).

## Licença

[MIT](LICENSE) © SHYLAND DEV LTDA
