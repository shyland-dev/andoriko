import type { DraftSource, UserId } from '@andoriko/contracts';

import type { Env } from '../../env';
import { HttpError } from '../../http/errors';
import { findSource, type SourceMessage } from '../messages/message-detail.repository';
import { attachmentKeyOf, htmlKeyOf } from '../messages/message-files';
import type { OutgoingFile, ParentMessage } from '../outbound/outbound.service';
import { escapeHtml, keepSpaces, QUOTE_STYLE } from './render-body';

export interface Quote {
  text: string;
  html: string;
  files: OutgoingFile[];
  /** Vazio se a mensagem não continua uma conversa. */
  parent?: ParentMessage;
}

/** Executam algo, buscam algo ou mudariam a aparência do que a pessoa escreveu. */
const REMOVED = 'script, style, link, meta, base, title, iframe, frame, object, embed, applet';
const UNWRAPPED = 'html, head, form, noscript, frameset';
const CONTROLS = 'input, button, select, textarea';
const UNSAFE_URL = /^[\s\p{Cc}]*(javascript|vbscript|data:text)/iu;

const toHtml = (text: string) =>
  text
    .split('\n')
    .map((line) => keepSpaces(escapeHtml(line)))
    .join('<br>');

function readContentId(source: string): string {
  try {
    return decodeURIComponent(source.slice(4));
  } catch {
    return source.slice(4);
  }
}

/**
 * Prepara o HTML recebido para ir dentro de outra mensagem. Quem recebe ainda limpa por conta
 * própria: aqui só sai o que nenhuma citação precisa. Devolve também as imagens do corpo.
 */
export async function cleanQuote(html: string): Promise<{ html: string; contentIds: string[] }> {
  const contentIds: string[] = [];
  const clean = new HTMLRewriter()
    .onDocument({
      comments: (comment) => {
        comment.remove();
      },
    })
    .on(`${REMOVED}, ${CONTROLS}`, {
      element: (element) => {
        element.remove();
      },
    })
    .on(UNWRAPPED, {
      element: (element) => {
        element.removeAndKeepContent();
      },
    })
    .on('body', {
      element: (element) => {
        // Só pode haver um `body`, mas o estilo dele pode dar a cor de tudo o que está dentro.
        element.tagName = 'div';
      },
    })
    .on('*', {
      element: (element) => {
        for (const [name = '', value = ''] of [...element.attributes]) {
          if (/^on/i.test(name) || UNSAFE_URL.test(value)) element.removeAttribute(name);
          else if (/^cid:/i.test(value)) contentIds.push(readContentId(value));
        }
      },
    })
    .transform(new Response(html));
  const text = await clean.text();
  return { html: text.replace(/^\s*<!doctype[^>]*>/i, ''), contentIds };
}

async function readHtml(env: Env, { id, hasHtml, text }: SourceMessage) {
  const stored = hasHtml ? await env.RAW.get(htmlKeyOf(id)) : null;
  if (stored === null) return { html: toHtml(text.trimEnd()), contentIds: [] };
  return cleanQuote(await stored.text());
}

/** Monta a citação e junta os anexos que seguem com ela. */
export async function quoteSource(
  env: Env,
  userId: UserId,
  source: DraftSource | null,
): Promise<Quote> {
  if (source === null) return { text: '', html: '', files: [] };
  const { kind, heading, hasQuote } = source;
  const message = await findSource(env.DB, userId, source.messageId);
  if (message === undefined) {
    // Sem nada da original, a mensagem ainda pode sair, como uma nova.
    if (!hasQuote && source.attachments.length === 0) return { text: '', html: '', files: [] };
    throw new HttpError(409, 'source_missing', 'A mensagem original não está mais disponível');
  }
  const { mailboxId, threadId, rfcId, references } = message;
  const text = message.text.trimEnd();
  const body = hasQuote ? await readHtml(env, message) : { html: '', contentIds: [] };
  const files = message.attachments
    .filter(
      ({ position, contentId, isInline }) =>
        source.attachments.includes(position) ||
        (contentId !== null &&
          (body.contentIds.includes(contentId) || (hasQuote && kind === 'forward' && isInline))),
    )
    .map(({ position, contentId, ...file }) => {
      const isInline = contentId !== null && body.contentIds.includes(contentId);
      const key = attachmentKeyOf(message.id, position);
      return { ...file, key, isInline, contentId: isInline ? contentId : null };
    });
  const parent = {
    mailboxId,
    threadId,
    references: [...references.filter((id) => id !== rfcId), ...(rfcId === null ? [] : [rfcId])],
  };
  if (!hasQuote) return { text: '', html: '', files, parent };

  const isReply = kind === 'reply';
  const quoted = isReply
    ? text
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n')
    : `\n${text}`;
  const content = isReply
    ? `<blockquote type="cite" style="${QUOTE_STYLE}">${body.html}</blockquote>`
    : `<br>${body.html}`;
  return {
    text: `\n\n${heading}\n${quoted}`,
    // A classe é a que os programas de e-mail reconhecem para recolher a citação.
    html: `<br><div class="gmail_quote"><div>${toHtml(heading)}</div>${content}</div>`,
    files,
    parent,
  };
}
