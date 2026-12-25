# Andoriko

Your installation of [Andoriko](https://github.com/shyland-dev/andoriko) on Cloudflare. Each build downloads the latest published version and deploys it to your account. Your settings are in `wrangler.jsonc`.

[Guide in English](https://github.com/shyland-dev/andoriko/blob/prod/docs/installation.md) · [Guia em português](https://github.com/shyland-dev/andoriko/blob/prod/docs/instalacao.md)

## First access

In Cloudflare, open **Workers & Pages**, your Worker, **Deployments** and the last build. The end of the log has the address and the setup code for the first account. If you lost the code, retry the build: while there is no account, each build shows a new one.

## Your own address

Set `APP_DOMAIN` in `wrangler.jsonc` to a free subdomain of a domain in the same Cloudflare account, such as `mail.example.com`, and commit. Do it before creating passkeys: they only work on the address where they were created.

## Update

In Cloudflare, open the last build and select **Retry build**. Nothing changes until you do.
