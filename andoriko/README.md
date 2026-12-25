# Andoriko

Your own copy of [Andoriko](https://github.com/shyland-dev/andoriko), ready to publish on Cloudflare. Everything in `app/` is generated for each version: do not edit it.

[Guide in English](https://github.com/shyland-dev/andoriko/blob/prod/docs/installation.md) · [Guia em português](https://github.com/shyland-dev/andoriko/blob/prod/docs/instalacao.md)

## First access

Open the last build in Cloudflare (**Workers & Pages**, your Worker, **Deployments**). The end of the log has the address and the setup code for the first account. If you lost the code, retry the build: while there is no account, each build shows a new one.

## Your own address

Set `APP_DOMAIN` in `wrangler.jsonc` to a free subdomain of a domain in the same Cloudflare account, such as `mail.example.com`, and commit. Do it before creating passkeys: they only work on the address where they were created.

## Update

Run **Actions > Update Andoriko > Run workflow** in this repository. Cloudflare publishes the new version by itself.
