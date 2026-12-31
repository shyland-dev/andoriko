# Andoriko

Self-hosted email for your own domains, running on your own Cloudflare account. Open source, MIT licensed.

[Leia em português](README.pt-BR.md)

> **Status: early.** You can install it and use it every day, but do not make it the only home of an important address before v1.0.

<p>
  <img src="docs/images/desktop-en.png" alt="A conversation open in Andoriko, on a desktop, dark theme" height="380" />
  <img src="docs/images/celular-en.png" alt="The inbox on a phone, light theme" height="380" />
</p>

## Goals

- Many domains and mailboxes in one place, with no user limits and no license keys.
- Secure by default: least-privilege tokens, remote images blocked, no telemetry.
- No lost messages: the original is stored before any processing.
- A fast interface on phones and desktops, in Portuguese and English.

## Requirements

A Cloudflare account on the Workers Paid plan and at least one domain on Cloudflare.

## Installation

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/shyland-dev/andoriko/tree/deploy/andoriko)

The button installs the latest published version on your account. See the [installation guide](docs/installation.md) first: it has what you need and how to install from a terminal.

Try it on your own computer, with made-up messages and no Cloudflare account. You need Git, Node 26.1 or newer and pnpm 12:

```bash
git clone --branch prod https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm andoriko demo
```

## Documentation

[Installation](docs/installation.md), [usage](docs/usage.md), [migrating a domain](docs/migration.md) and [changelog](CHANGELOG.md).

In Portuguese for now: [plan](docs/01-planejamento.md), [features](docs/02-funcionalidades.md), [architecture](docs/03-arquitetura.md) and [interface](docs/04-interface.md).

## License

[MIT](LICENSE) © SHYLAND DEV LTDA
