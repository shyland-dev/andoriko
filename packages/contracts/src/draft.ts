import * as z from 'zod';

import { draftIdSchema } from './draft-id';
import { attachmentSchema } from './message';
import { messageIdSchema } from './message-id';
import { draftAttachmentIdSchema, writtenBodySchema } from './written-body';
import './zod-config';

export { draftIdSchema, type DraftId } from './draft-id';

export const MAX_DRAFTS = 500;
export const MAX_DRAFT_ATTACHMENTS = 100;
/** A mensagem inteira tem até 25 MiB, e codificar os arquivos os aumenta em mais de um terço. */
export const MAX_ATTACHMENTS_SIZE = 18 * 1024 * 1024;

/** Uma quebra de linha criaria outro cabeçalho na mensagem. */
const headerText = (length: number) =>
  z
    .string()
    .max(length)
    .regex(/^[^\r\n]*$/);

/** Mensagem que está sendo respondida ou encaminhada. O servidor monta a citação ao enviar. */
export const draftSourceSchema = z.strictObject({
  kind: z.enum(['reply', 'forward']),
  messageId: messageIdSchema,
  /** Texto que apresenta a citação, no idioma e no fuso de quem escreve. */
  heading: z.string().max(10_000),
  hasQuote: z.boolean(),
  /** Posições dos anexos da original que seguem junto. As imagens do corpo vão com a citação. */
  attachments: z.array(z.int().min(0)).max(200),
});
export type DraftSource = z.infer<typeof draftSourceSchema>;

/** O endereço pode estar incompleto: a pessoa ainda está escrevendo. */
export const draftContentSchema = z.strictObject({
  /** Vazio enquanto a pessoa não escolhe. */
  from: headerText(320),
  recipients: z
    .array(
      z.strictObject({
        kind: z.enum(['to', 'cc', 'bcc']),
        name: headerText(200),
        address: headerText(320),
      }),
    )
    .max(200),
  subject: headerText(998),
  body: writtenBodySchema,
  source: draftSourceSchema.nullable().default(null),
  /** O texto da assinatura vem da caixa do remetente, ao enviar. */
  hasSignature: z.boolean().default(true),
});
export type DraftContent = z.infer<typeof draftContentSchema>;

/**
 * `PUT /api/drafts/:id`. `revision` é a última que a tela leu, ou 0 em um rascunho novo. Se outra
 * aba salvou depois, a resposta é `draft_changed` e nada é gravado.
 */
export const draftSaveRequestSchema = z.strictObject({
  revision: z.int().min(0),
  content: draftContentSchema,
});
export type DraftSaveRequest = z.infer<typeof draftSaveRequestSchema>;

export const draftSaveResultSchema = z.strictObject({ revision: z.int().min(1) });
export type DraftSaveResult = z.infer<typeof draftSaveResultSchema>;

/**
 * `PUT /api/drafts/:id/attachments/:attachmentId` anexa, e
 * `PUT /api/drafts/:id/shared-files/:attachmentId` guarda o que vai como link. Os dois recebem o
 * arquivo no corpo e o tipo em `Content-Type`. O id é criado pela interface: repetir um envio sem resposta não duplica o anexo.
 * O nome vai neste cabeçalho, com `encodeURIComponent`, para não aparecer em endereço nem em log.
 */
export const FILE_NAME_HEADER = 'Andoriko-File-Name';

export const draftAttachmentSchema = z.strictObject({
  id: draftAttachmentIdSchema,
  fileName: z.string(),
  contentType: z.string(),
  size: z.int().min(0),
  /** Fica no corpo, e não na lista de anexos. Só sai se o corpo ainda usar a imagem. */
  isInline: z.boolean(),
  /** Não vai na mensagem: ela leva um link, que vence. */
  isShared: z.boolean(),
});
export type DraftAttachment = z.infer<typeof draftAttachmentSchema>;

/** `PUT /api/drafts/:id/attachments/:attachmentId` */
export const draftAttachmentQuerySchema = z.strictObject({
  inline: z.enum(['true']).optional(),
});

/**
 * `POST /api/drafts/:id/attachments`: copia os anexos de outro rascunho da pessoa, com os mesmos
 * ids, para o corpo continuar apontando para as imagens certas.
 */
export const draftAttachmentCopySchema = z.strictObject({ from: draftIdSchema });
export type DraftAttachmentCopy = z.infer<typeof draftAttachmentCopySchema>;

export const draftAttachmentListSchema = z.strictObject({
  attachments: z.array(draftAttachmentSchema),
});
export type DraftAttachmentList = z.infer<typeof draftAttachmentListSchema>;

/** `GET /api/drafts/:id` */
export const draftSchema = z.strictObject({
  id: draftIdSchema,
  revision: z.int().min(1),
  updatedAt: z.int(),
  content: draftContentSchema,
  attachments: z.array(draftAttachmentSchema),
  /** Os da mensagem original, para mostrar quais seguem junto. */
  sourceAttachments: z.array(attachmentSchema),
});
export type Draft = z.infer<typeof draftSchema>;

/** O provedor aceita até este número, somando cópias. */
export const MAX_RECIPIENTS = 50;

/** O que falta para o endereço valer no envio. */
export const recipientAddressSchema = z.email().max(254);

/** Até quando dá para agendar. */
export const MAX_SCHEDULE_DAYS = 365;

/** `POST /api/drafts/:id/send`. Só sai a revisão que a pessoa está vendo. */
export const draftSendRequestSchema = z.strictObject({
  revision: z.int().min(1),
  /** Apresenta os links dos arquivos grandes, no idioma de quem escreve. */
  filesHeading: z.string().max(500).default(''),
  /** Quando sair. Sem ele, sai assim que acabar o prazo de desfazer. */
  sendAt: z.int().optional(),
  /** A pessoa já viu quem devolveu ou reclamou e quer enviar assim mesmo. */
  ignoreSuppressed: z.boolean().default(false),
});
export type DraftSendRequest = z.input<typeof draftSendRequestSchema>;

/** Com o id, `DELETE /api/outbox/:id` desfaz, e o rascunho volta. */
export const draftSendResultSchema = z.strictObject({ messageId: messageIdSchema });
export type DraftSendResult = z.infer<typeof draftSendResultSchema>;

/** `GET /api/drafts`: do mais recente ao mais antigo. */
export const draftListSchema = z.strictObject({
  drafts: z.array(
    z.strictObject({
      id: draftIdSchema,
      /** Nome ou endereço de quem vai receber. */
      people: z.array(z.string()),
      subject: z.string(),
      snippet: z.string(),
      updatedAt: z.int(),
      hasAttachments: z.boolean(),
    }),
  ),
});
export type DraftList = z.infer<typeof draftListSchema>;
