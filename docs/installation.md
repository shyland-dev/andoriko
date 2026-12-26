# Installation

[Leia em português](instalacao.md)

After installing, see the [usage guide](usage.md).

> Before v1.0, do not use it as the only home of an important email address.

## Try it first

With Git, Node 26.1 or newer and pnpm 12, you can open Andoriko on your own computer, with no Cloudflare account:

```bash
git clone --branch prod https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm andoriko demo
```

The command shows the address, the email and the password to sign in. People and messages are made up, only this computer can open the page, and no email leaves it. Ctrl+C stops it and deletes everything.

## Before you start

- A Cloudflare account on the **Workers Paid** plan with **R2 turned on** (both ask for a card).
- A domain already on that account. Andoriko uses a free subdomain, such as `mail.example.com`.
- A GitHub or GitLab account, for the button. To install [from a terminal](#install-from-a-terminal) instead: Git, Node 26.1 or newer and pnpm 12.

Passkeys are tied to the address you choose. Changing it later means registering all of them again.

## Install with the button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/shyland-dev/andoriko/tree/deploy/andoriko)

1. Choose the Git account and turn on **Create private Git repository**. Cloudflare creates a small repository there, with only the settings of your installation.
2. Keep the suggested names. If this Cloudflare account already has an Andoriko, choose **Create new** for the database, the buckets and the queues, and use new names. The end of each queue name must stay the same, such as `-inbound`.
3. In `APP_DOMAIN`, type a free subdomain, such as `mail.example.com`. With `workers.dev`, the installation gets a free Cloudflare address.
4. Select **Deploy** and wait for the build, which takes about a minute.

**The end of the build log has the address and the setup code.** You need the code to create the first account. If you lose it, [start a new build](#update): while there is no account, each one shows a new code.

If the address is already in use, or the database belongs to another installation, the build stops without changing anything and says what to fix.

## Install from a terminal

```bash
git clone --branch prod https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm --filter @andoriko/worker exec wrangler login
pnpm andoriko install --domain mail.example.com
```

`wrangler login` opens the browser to authorize access. To grant fewer permissions, use a [token](#use-a-token).

The `prod` branch only has published versions. The installer shows what it will do and only continues after you confirm. It:

1. builds the interface;
2. creates the `andoriko` database (D1), the `andoriko-raw` and `andoriko-backup` buckets (R2) and five queues;
3. creates the tables;
4. generates the encryption key, the notification key and the setup code, and publishes the Worker at the address.

If the address already has a DNS record or another Worker, Wrangler asks before replacing it. When in doubt, refuse and choose another one.

**Save the setup code** shown at the end. You need it to create the first account.

## Create the account

1. Open the address. The certificate can take a few minutes the first time.
2. Enter the code, your name, an email and a password.
3. Save the recovery key. It gives you access back if you lose the password and the authenticator.
4. In **Security**, register a passkey or turn on two-step verification. After turning on sending, confirm there a recovery email from outside this installation.

## Receive at an address

The domain needs **Email Routing** turned on at Cloudflare. With the account created, save a token in **Domains** and add the address in **Manage mailboxes**: it gets its rule at Cloudflare, and the screen says if anything is missing.

From a terminal:

```bash
pnpm andoriko address add contact@example.com --mailbox "Contact"
```

The command shows what it will create and asks for confirmation. The other rules and the catch-all of the domain do not change. If the address already has a rule, it stops without changing anything.

## Turn on sending for a domain

The domain must be on Cloudflare with Email Routing on, and sending to any recipient requires the paid Workers plan.

In the Cloudflare dashboard:

1. in **Compute > Email Service > Email Sending**, select **Onboard Domain**, choose the domain and check the DNS records before confirming;
2. in **Queues**, open the queue that ends in `-outbound-events` and select **Subscriptions > Subscribe to events**. Choose **Email Sending**, the domain and all the events. Without this, Andoriko sends but does not show what happened to each recipient.

From a terminal, one command does both:

```bash
pnpm andoriko domain enable example.com
```

Before changing anything, the command shows the DNS records and asks for confirmation. It:

1. turns on Email Sending, which creates records at `cf-bounce.example.com` (MX, SPF and DKIM). The MX of the domain, which receives email, does not change;
2. subscribes to the Cloudflare delivery notices, to show what happened to each recipient.

**DMARC:** if the domain has none, Cloudflare creates one with `p=reject`. If another service sends from this domain without aligned SPF or DKIM, its email may start being refused. An existing DMARC does not change.

The command is safe to repeat. If sending was already on, it only subscribes to the notices. Notices from another system that sends from the same domain also reach the queue, and Andoriko ignores them.

To check everything, send a message from Andoriko to an address of yours at another service and reply to it from there.

## Update

**With the button:** open the repository that the button created, change the date at the end of `README.md` and commit to the main branch. This starts a build, which installs the latest published version. Follow it in the Cloudflare dashboard, in **Workers & Pages**, your Worker, **Deployments**.

**From a terminal:**

```bash
git pull
pnpm install
pnpm andoriko install
```

In **Overview**, the owner and admins see the installed version and whether there is a new one. To find out, the Worker reads a public file on GitHub, at most once a day, without sending anything about the installation. Nothing is updated by itself.

Both ways repeat the installation. Whatever exists is reused, and the secrets do not change. If the new version needs a secret that does not exist yet, it is created. In a terminal on another computer, pass `--domain` again.

## If something fails

Fix the cause and run the command again or start a new build: it continues from where it stopped.

| Problem                                                | What to do                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Publishing mentions a CPU limit                        | Turn on the Workers Paid plan                                                                                |
| The bucket is not created                              | Turn on R2 in the Cloudflare dashboard                                                                       |
| The domain is not found                                | Check that it is on the chosen account                                                                       |
| The address opens on mobile data but not at home       | Your network's DNS stored a "does not exist". Restart the DNS of the router or Pi-hole, or wait 30 minutes   |
| I lost the setup code                                  | Start a new build or, in a terminal, run with `--new-setup-code`. It only works while there is no account    |
| The button shows "internal error"                      | Reload the page and fill in the form again                                                                   |
| The button cannot create the repository                | An organization that requires pull requests blocks it. Choose your personal account                          |
| I forgot my password                                   | On the sign-in page, use **I cannot sign in**. The link goes to the recovery email confirmed in **Security** |
| I lost the password, the passkey and the authenticator | On the sign-in page, use **I cannot sign in** and choose **Use the recovery key**                            |

## Use a token

Create a token in the Cloudflare dashboard, limited to the account and the domain of the installation, with:

- Account: **Workers Scripts** (edit), **D1** (edit), **Workers R2 Storage** (edit) and **Queues** (edit). For `domain enable`, also **Email Sending** (edit).
- Zone: **Workers Routes** (edit), **Email Routing Rules** (edit) and **Zone** (read).

Set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` before installing, instead of using `wrangler login`.

## Remove

Nothing is deleted by itself. In the Cloudflare dashboard, in this order (if you chose other names, use them):

1. delete the email rules that point to the Worker, or change their destination;
2. delete the `andoriko` Worker, which takes the address with it;
3. delete the five queues that start with `andoriko-`;
4. empty and delete the `andoriko-raw` and `andoriko-backup` buckets;
5. delete the `andoriko` database;
6. if you used the button, delete the repository it created.

This deletes every message and cannot be undone. Before that, download a [backup](usage.md#backup) or export the mailboxes.
