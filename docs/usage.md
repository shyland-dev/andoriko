# Usage

[Leia em português](uso.md)

What is worth knowing after [installing](installation.md).

## Photos

In **Account**, each person uploads and adjusts their own photo or creates an avatar with Andoriko's drawings. Owners and admins do the same for a mailbox, on its page in **Manage mailboxes**. The location and other data in the original file are not stored.

Only people on the same installation see the photo, next to the messages. The mailbox photo comes first; without one, the person's is shown, if only one person uses the mailbox. An email does not carry a photo: people on another service see whatever that service has.

## Backup

Andoriko makes one copy a day in the `andoriko-backup` bucket and keeps it for 7 days. In **Backup**, the owner and admins see each one and can ask for another right away. If one fails, the screen says why, and whoever turned on notifications gets a notice. The copies stay in the same Cloudflare account: they do not protect you from losing it.

To protect yourself from that, the owner downloads a copy with the **Download** button and keeps the file somewhere else. It has every message of every mailbox, unencrypted, and anyone who has it can read everything.

### Restore

A downloaded copy goes back into a new installation, before the first account is created:

```bash
pnpm andoriko install --domain mail.example.com
pnpm andoriko restore andoriko-2026-12-25T12-00.tar --domain mail.example.com
```

The command checks the whole file, shows what is in it, asks for the setup code shown by the installation and sends everything. If the connection drops, run it again with the same file: it continues. At the end, sign in with the same email and password as before.

- **The version must be the same.** If Andoriko changed since the copy, install the version it was made with, restore, and only then update.
- **Not restored:** two-step verification, the Resend and SMTP credentials and the Cloudflare token. Passkeys only work if the address is the same.
- **Scheduled messages come back as not sent**, so they do not go out twice. Open each one and send it again, if you still want to.
- **The receiving rules do not change.** On another Cloudflare account, turn on each domain and address again, as in the [installation](installation.md#receive-at-an-address).

## Spam filter

The filter is on by default, at the normal level. In **Spam filter**, each person changes the level of the mailboxes they can open, or turns it off. Every message in spam says why it is there, and **Not spam** brings the message back and teaches the filter. Check the folder during the first days.

## Filters and blocking

In **Filters and blocking**, each person says what the mailboxes they can open do by themselves with what arrives: archive, delete, mark as read or star. Before saving, the screen shows which messages already received match, and you can change those too. A filter applies to everyone who can open the mailbox.

A blocked address or domain goes straight to spam. You can also block with the button in the details of a message.

## Automatic cleanup

Nothing leaves the trash or spam by itself until someone picks a period in **Automatic cleanup**: 7, 30 or 90 days, per mailbox and per folder. If there are messages past the period already, the screen says how many before saving. The period applies to everyone who can open the mailbox, and what is deleted only comes back from a backup.

## Import messages

In **Import messages**, each person brings `.mbox` and `.eml` files into a mailbox they can open. To leave Gmail, ask only for "Mail" in [Google Takeout](https://takeout.google.com), extract the compressed file and choose the `.mbox` inside it. From Outlook, convert to `.mbox` first.

The tab must stay open. If the import stops, choose the same file in the same browser to continue. Messages over 35 MB, or that are not valid emails, are left out, and the screen says which ones.

## Export messages

In **Export messages**, each person downloads the mailboxes they can open as an `.mbox` file, which Thunderbird, Apple Mail and other programs open. It has received and sent messages, with attachments, including the ones in spam and trash. Drafts, scheduled messages and blind copy recipients are left out.

## Domains

In **Domains**, the owner can save a Cloudflare token. The button opens its creation with the permissions already selected: change "All Domains" to "Specified Domains" and pick only the ones Andoriko will use. The screen shows what each one is missing, without changing anything.

If receiving is off or a record is missing, the **Fix** button shows what Cloudflare will create in the DNS. Nothing changes until you press **Turn on receiving**. If another service receives for the domain today, the screen says which one and stops: the token does not edit the DNS, so its records are removed in the Cloudflare dashboard.

On the same screen, an address or the general rule that goes to another system today can move to Andoriko. The question shows where it goes now, and the previous destination is kept in **Activity**. Tags (`name+tag@`) apply to the whole domain, including addresses of other systems.
