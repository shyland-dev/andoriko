# Migrate a domain

[Leia em português](migracao.md)

How to bring to Andoriko a domain that already receives email through another system, and how to go back. The domain must be on Cloudflare and Andoriko must be [installed](installation.md).

> Migrate one domain at a time, from the least to the most important. Keep the previous system working until you are sure you will not go back.

The path depends on who receives today. In **DNS > Records**, in the Cloudflare dashboard, look at the MX records of the domain, which say which server receives:

| The MX records end in | Who receives today                                                                                  | What changes in the switch                              |
| --------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `mx.cloudflare.net`   | Cloudflare, which hands over to a Worker (a program in your account) or forwards to another address | [The rules](#switch-the-rules). The DNS does not change |
| Anything else         | Another provider, such as Google Workspace or Microsoft 365                                         | [The MX records](#switch-the-mx-records), in the DNS    |

Other terms in this guide: **SPF** and **DKIM** are the records that prove who may send from the domain, **DMARC** says what to do with what does not pass them, and **TTL** is how long the internet keeps an old record.

## Prepare

Nothing in this part takes messages away from the previous system.

### 1. Write down how it is today

Going back depends on these notes. Keep them outside the email you are migrating.

- **Addresses:** every one that receives, including aliases, groups and those that only exist through the general rule (catch-all). After the switch, whatever is left out is refused.
- **Tags:** whether `name+tag@` works today. On Cloudflare, it is the **Subaddressing** option.
- **Rules**, if Cloudflare already receives: in **Compute > Email Service > Email Routing**, in the domain, open **Routing Rules** and write down the name, the address, the action, the destination and whether each one is active. Do the same for the general rule (**Catch-all rule**).
- **DNS:** in **DNS > Records**, copy the MX records (name, server, priority and TTL), the SPF (the TXT that starts with `v=spf1`) and the DMARC (the TXT at `_dmarc`). If one of them does not exist, write that down too. Also keep the file from **Import and Export > Export**.
- **MTA-STS:** if there is a `_mta-sts` record, the domain tells other servers which MX to accept, and they keep that answer for days or weeks. Before switching the MX records, follow the [Cloudflare instructions](https://developers.cloudflare.com/email-service/configuration/mta-sts/#change-mx-providers-with-mta-sts-enabled) to authorize both providers, and wait for the period they give. Keep both authorized until you [shut down](#shut-down-the-previous-system) the previous one.
- **Who sends from the domain:** the email system, the website, the store, the invoicing tool.

### 2. Keep a copy of the previous system

Back it up and export the messages of each mailbox as `.mbox` or `.eml`.

### 3. Create the mailboxes and import

1. The owner saves in **Domains** a [Cloudflare token](usage.md#domains) that reaches the domain, if there is none yet.
2. In **Manage mailboxes**, create each mailbox and add its addresses and who can open it. If the address already goes to another system through Cloudflare, Andoriko says so and **does not change the rule**. If it goes nowhere, it gets a rule right away.
3. In **Import messages**, bring the exported files. Only people who can open the mailbox can import into it. See [what is left out](usage.md#import-messages).

### 4. Prepare sending

1. **Check the DMARC first.** If the domain has none, turning on sending creates one with `p=reject`, and what other systems send without passing the SPF or DKIM of the domain itself may be refused. To avoid that, first create a TXT record at `_dmarc` with `v=DMARC1; p=none`.
2. **Turn on sending** as in the [installation](installation.md#turn-on-sending-for-a-domain), or choose Resend or an SMTP server in **Sending**. If another provider receives today, use the dashboard steps, ignore the requirement there to have Email Routing on, and **do not turn it on now**: on Cloudflare, sending and receiving are turned on separately.
3. **Do not delete** the SPF or the DKIM of the previous system. It needs them while it still sends, and if you go back.

Send a message from Andoriko to an address of yours at Gmail. In **Show original**, DMARC should say `PASS`. The reply still goes to the previous system.

### 5. Check before the switch

- [ ] Every address you wrote down is in a mailbox, and the right person can open it.
- [ ] The old messages show up in Andoriko.
- [ ] The sending test passed.
- [ ] You asked for a backup in **Backup**, and it finished.
- [ ] The notes from step 1 are at hand.

Choose a quiet time.

## Switch the rules

For a domain that already receives through Cloudflare. The rule of an address takes priority over the general rule, so both need to change.

Until you shut it down, do not rename, delete or publish the previous Worker again: going back depends on it. If it was forwarding, do not delete the destination in **Destination Addresses**: Cloudflare turns off the rules that use it.

1. **Start with an address that is little used.** In **Domains**, open the domain, press **Fix** on the address, check where it goes today and confirm with **Change on Cloudflare**.
2. **Test it.** From another service, write to it. The message should reach Andoriko, and not the previous system.
3. **Switch the other addresses**, one by one, the same way.
4. **Switch the general rule last**, with **Change**, on the same screen. From then on, Andoriko refuses every address that is not in a mailbox. Tags are not lost: `name+tag@` goes into the mailbox of `name@`. If the general rule is off, leave it: Cloudflare already refuses.

The previous destination of each switch is kept in **Activity**. Now, [check the switch](#after-the-switch).

## Switch the MX records

For a domain that receives through another provider today. Cloudflare only starts receiving after the MX records of the other provider are gone, and for a few minutes the domain has none. Most servers try again later, but a message sent in that gap may be delayed by half an hour or more, or be returned.

**The day before:**

1. In **DNS > Records**, lower the **TTL** of the current MX records to 5 minutes. This only takes effect after the old TTL has passed.
2. If the domain already has an SPF, add `include:_spf.mx.cloudflare.net` to it, before the `~all` or `-all`. For example, `v=spf1 include:_spf.example.net ~all` becomes `v=spf1 include:_spf.example.net include:_spf.mx.cloudflare.net ~all`. Do not create another one: there can be only one. If there is none, Cloudflare creates its own during the switch.

**The switch:**

1. In **Domains**, open the domain and check that each address says "Messages reach Andoriko". This confirms the rule. Receiving and the MX still show as a problem. If an address has the **Fix** button, use it.
2. Keep two tabs of the Cloudflare dashboard open: **DNS > Records**, in the domain, and **Compute > Email Service > Email Routing**.
3. In the first one, delete only the MX records of the domain that belong to the previous provider.
4. In the second one, right after, press **Onboard Domain**, choose the domain, check the records and press **Done**. The **Turn on receiving** button in Andoriko does the same but may take longer: it waits for the removal of the old MX records to show on the internet.
5. If the previous provider accepted tags, go straight back to **Domains**, in the domain, and press **Turn on** in the **Tags** item. While they are off, `name+tag@` is refused if there is no general rule.
6. On the same screen, check again that every address is still right. An address without a rule is refused, and the sender does not try again.
7. From another service, write to each address.

Servers that kept the old MX records still deliver to the previous provider for some time. Keep that account open and look at its mailboxes during the first days.

## After the switch

### On the same day

1. Write to each address from another service and reply from Andoriko.
2. In **Domains**, no item should show as **Problem**.
3. Export from the previous system what arrived after the first export, and import it. You can use the whole file: what is already in the mailbox is not duplicated. Do it again if more messages arrive there.
4. Ask the people who use it to look at the spam folder too.

### In the first two weeks

Look at **Overview** every day. A received message that failed is not lost: the original is kept, and the screen lets you try again.

**Look for forgotten addresses.** On Cloudflare, in **Compute > Email Service > Email Routing**, in the domain, open the **Activity log** and look at the refused (**Rejected**) and discarded (**Dropped**) messages. An address of yours there was left out: add it to a mailbox and check the rule in **Domains**.

**Compare the counts** of each day, in UTC, from the first full day after the last switch:

1. **On Cloudflare:** in the same **Activity log**, count the messages handled by a Worker (**Handled**) in one UTC day. Convert it if the dashboard shows your local time.
2. **In Andoriko:** in a terminal, in the installation folder, replace the domain and run:

    ```bash
    pnpm --filter @andoriko/worker exec wrangler d1 execute andoriko --config wrangler.install.json --remote --command "SELECT date(received_at / 1000, 'unixepoch') AS day, status, count(*) AS total FROM inbound_deliveries WHERE recipient LIKE '%@example.com' GROUP BY day, status ORDER BY day DESC, status"
    ```

    If you installed with the button, run only the `SELECT` in the **Console** tab of the `andoriko` database, on the **D1** page of the Cloudflare dashboard.

The Cloudflare total should equal the sum of `processed` (in the mailbox), `duplicate` (repeated, already in the mailbox) and `failed`. The query only counts messages: it does not show the sender, the subject or the content. It does not include subdomains or what was imported.

- **`pending`** is still in the queue. After 15 minutes, Andoriko tries again by itself.
- **A small difference near midnight UTC** may be a message counted on the neighboring day. Add the two days together.
- **A difference that stays** needs an explanation before you migrate the next domain.

Cloudflare keeps these numbers for about 30 days.

### Shut down the previous system

> Before v1.0, do not use Andoriko as the only place for important email. If you shut down the previous system anyway, download a copy in **Backup** and keep it outside Cloudflare.

After two weeks without losses, the domain is migrated. Shutting down the previous system is optional, and there is no quick way back. If nothing else uses it:

1. export what is missing from it, import it into Andoriko and check;
2. remove what belonged to it from the SPF and the DNS;
3. close the account or delete the system.

## Go back

Go back if messages do not arrive, if they are refused, or if the counts do not match and you cannot find out why. What already reached Andoriko stays there.

**Do not delete the mailboxes or the addresses in Andoriko before you finish.** While a rule points to it, an address without a mailbox is refused.

### If you switched the rules

Andoriko does not undo the switch: use the Cloudflare dashboard, in **Compute > Email Service > Email Routing > Routing Rules**, with the notes from step 1.

1. **General rule:** restore the action and the destination. If it was off, turn it off.
2. **Address that had a rule:** edit the rule, now called `Andoriko: address`, and restore the name, the action and the destination. If it was off, turn it off again: the switch turned it on.
3. **Address that had no rule:** delete the one Andoriko created. It follows the general rule again.
4. **Tags:** if you changed them, put them back as they were.

The change applies to new messages. Continue in [both cases](#in-both-cases).

### If you switched the MX records

Receiving on Cloudflare stays on until the end, so that no message finds the door closed. If the domain uses MTA-STS and only authorizes Cloudflare, fix that first, as in [Write down how it is today](#1-write-down-how-it-is-today).

1. In the domain, in **Email Routing > Settings > DNS records**, press **Unlock** on the records.
2. In **DNS > Records**, create the MX records of the previous provider again, with the server and priority you wrote down. Do not edit the Cloudflare ones for this: they would be deleted in step 6 of this list.
3. Delete the three MX records of the domain that end in `mx.cloudflare.net`. Leave the ones at `cf-bounce`, which belong to sending.
4. Wait at least for their TTL, which is 5 minutes on **Auto**. Until then, a message may reach either of the two.
5. From another service, write to one address. Only continue when the message reaches the previous system.
6. Have the SPF you wrote down at hand. In **Email Routing > Settings**, press **Disable Email Routing**, which may delete the SPF of the domain.
7. In **DNS > Records**, put the SPF back as it was in your notes: if it is gone, create it again; if it is still there, remove the `include:_spf.mx.cloudflare.net` from the day before; if the domain had none, delete the one Cloudflare created.

### In both cases

1. From another service, write to each address. The message should reach the previous system.
2. **Before sending from it, check the DMARC.** If the record was created with `p=reject` and the previous system does not pass it, change it to `p=none` and wait for the TTL. The other sending records of Andoriko, at `cf-bounce`, do no harm.
3. In **Scheduled**, cancel what has not left Andoriko yet and schedule it in the previous system.
4. In **Overview**, try again the received messages that failed. The ones that do not get into a mailbox are not exported.
5. Wait 15 minutes. Whoever can open each mailbox downloads it in **Export messages** and imports it into the previous system. The file has the whole mailbox, including what was imported: if the other system does not recognize repeated messages, use a separate folder. See [what is left out](usage.md#export-messages).

To try again, fix the cause and start over from [Check before the switch](#5-check-before-the-switch). The mailboxes and the imported messages are still there.
