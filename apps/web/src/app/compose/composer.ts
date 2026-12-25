import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import {
  apiErrorSchema,
  listBodyImages,
  MAX_ATTACHMENTS_SIZE,
  MAX_DRAFT_ATTACHMENTS,
  MAX_SHARED_FILE_SIZE,
  MAX_SHARED_FILES,
  SHARED_FILE_DAYS,
  type Draft,
  type DraftAttachment,
  type DraftAttachmentId,
  type DraftContent,
  type DraftId,
  type DraftSendRequest,
  type DraftSource,
  type Message,
  type MessageId,
  type SuppressedAddress,
} from '@andoriko/contracts';
import { DialogService, SnackbarService } from '@shyland-dev/ui';

import { Compact } from '../compact';
import { readRequestError } from '../forms/request-error';
import { I18n } from '../i18n/i18n';
import type { Messages } from '../i18n/pt-br';
import { describeMoment } from '../mail/describe-date';
import { Mailboxes } from '../mail/mailboxes';
import { createAnswer, isBodyImage, type AnswerKind } from './answer';
import { withoutImages } from './body-images';
import { attachmentUrl, DraftApi } from './draft-api';
import { newAttachmentId, newDraftId } from './new-draft-id';
import { isValidAddress } from './recipients';
import { Uploads, type Upload } from './uploads';

const SAVE_AFTER = 800;
const RETRY_AFTER = 5_000;
/** Menor que o prazo do servidor, para quem clica no fim ainda conseguir. */
const UNDO_FOR = 8_000;

const EMPTY: DraftContent = {
  from: '',
  recipients: [],
  subject: '',
  body: [],
  source: null,
  hasSignature: true,
};

type OpenDraft = Pick<Draft, 'id' | 'revision' | 'content' | 'attachments' | 'sourceAttachments'>;
/** `changed`: outra aba salvou depois. `missing`: foi apagado ou enviado em outra aba. */
type Conflict = 'changed' | 'missing';
type SendError = keyof Messages['compose']['errors'];

function isEmpty({ recipients, subject, body }: DraftContent): boolean {
  const isBlank = body.every(
    (block) => block.type === 'paragraph' && (block.content ?? []).length === 0,
  );
  return recipients.length === 0 && subject.trim() === '' && isBlank;
}

const sizeOf = (files: readonly { size: number }[]) =>
  files.reduce((total, { size }) => total + size, 0);

const SEND_ERRORS: Record<string, SendError> = {
  no_recipients: 'noRecipients',
  invalid_recipients: 'invalidRecipients',
  too_many_recipients: 'tooManyRecipients',
  sender_not_allowed: 'senderNotAllowed',
  attachments_too_large: 'tooLarge',
  attachment_missing: 'attachmentMissing',
  source_missing: 'sourceMissing',
  invalid_send_time: 'invalidSendTime',
};

/** Quem devolveu ou reclamou, se foi por isso que o envio parou. */
function readSuppressed(cause: unknown): SuppressedAddress[] {
  if (!(cause instanceof HttpErrorResponse)) return [];
  return apiErrorSchema.safeParse(cause.error).data?.error.suppressed ?? [];
}

/** A mensagem que está sendo escrita. Uma por vez, salva enquanto a pessoa digita. */
@Injectable({ providedIn: 'root' })
export class Composer {
  private readonly api = inject(DraftApi);
  private readonly dialog = inject(DialogService);
  private readonly document = inject(DOCUMENT);
  private readonly isCompact = inject(Compact).isCompact;
  private readonly i18n = inject(I18n);
  private readonly mailboxes = inject(Mailboxes);
  private readonly messages = this.i18n.messages;
  private readonly snackbar = inject(SnackbarService);
  private readonly allUploads = inject(Uploads);

  private readonly draft = signal<OpenDraft | undefined>(undefined);
  private readonly sessionState = signal(0);
  private readonly statusState = signal<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  private readonly conflictState = signal<Conflict | undefined>(undefined);
  private readonly sendingState = signal(false);
  private readonly errorState = signal<SendError | undefined>(undefined);
  private readonly fileErrorState = signal<string | undefined>(undefined);
  private readonly hiddenState = signal<ReadonlySet<DraftId>>(new Set());
  private readonly changesState = signal(0);

  private isDirty = false;
  private saving: Promise<boolean> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private returnFocus: HTMLElement | null = null;

  readonly content = computed(() => this.draft()?.content);
  /** Os anexos da mensagem original que seguem junto. */
  readonly keptAttachments = computed(() => {
    const kept = this.content()?.source?.attachments ?? [];
    return this.sourceAttachments().filter(({ position }) => kept.includes(position));
  });
  readonly sourceAttachments = computed(() => this.draft()?.sourceAttachments ?? []);
  readonly attachments = computed(() => this.draft()?.attachments ?? []);
  /** Arquivos desta mensagem que ainda não subiram. */
  readonly uploads = computed(() => {
    const id = this.draft()?.id;
    return id === undefined ? [] : this.allUploads.of(id);
  });
  /** A assinatura da caixa do remetente, mesmo que a pessoa a tenha tirado desta mensagem. */
  readonly signature = computed(() => {
    const from = this.content()?.from;
    const mailbox = this.mailboxes.all()?.find(({ addresses }) => addresses.includes(from ?? ''));
    return mailbox?.signature ?? [];
  });
  readonly isOpen = computed(() => this.draft() !== undefined);
  /** Muda a cada mensagem aberta: a tela começa de novo. */
  readonly session = this.sessionState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly conflict = this.conflictState.asReadonly();
  readonly isSending = this.sendingState.asReadonly();
  readonly error = computed(() => {
    const error = this.errorState();
    return error && this.messages().compose.errors[error];
  });
  /** Arquivos que não entraram. */
  readonly fileError = this.fileErrorState.asReadonly();
  readonly isExpanded = signal(false);
  /** Ocupa a tela inteira: o que está atrás não pode receber foco. */
  readonly coversPage = computed(() => this.isOpen() && (this.isCompact() || this.isExpanded()));
  /** Rascunhos excluídos que ainda dá para desfazer. */
  readonly hidden = this.hiddenState.asReadonly();
  /** Aumenta quando a lista de rascunhos muda por causa desta aba. */
  readonly changes = this.changesState.asReadonly();

  constructor() {
    const { defaultView } = this.document;
    const warn = (event: BeforeUnloadEvent) => {
      if (this.isDirty || this.saving !== undefined || this.allUploads.isActive())
        event.preventDefault();
    };
    const saveNow = () => {
      if (this.document.visibilityState === 'hidden') void this.flush();
    };
    defaultView?.addEventListener('beforeunload', warn);
    this.document.addEventListener('visibilitychange', saveNow);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      defaultView?.removeEventListener('beforeunload', warn);
      this.document.removeEventListener('visibilitychange', saveNow);
    });
  }

  /** Começa uma mensagem, ou volta para a que está aberta. */
  write(): void {
    if (this.isOpen()) {
      this.document.querySelector<HTMLElement>('app-composer-panel [data-start]')?.focus();
      return;
    }
    const id = newDraftId();
    this.show({ id, revision: 0, content: EMPTY, attachments: [], sourceAttachments: [] });
  }

  /** Responde ou encaminha. O que estava aberto é guardado antes. */
  async answer(kind: AnswerKind, message: Message): Promise<void> {
    if (this.mailboxes.all() === undefined) await this.mailboxes.refresh();
    const mailboxes = this.mailboxes.all();
    // Sem saber os endereços da pessoa, ela poderia responder a si mesma.
    if (mailboxes === undefined) {
      this.snackbar.show(this.messages().answers.failed, { intent: 'danger' });
      return;
    }
    if (!(await this.close())) return;
    const content = createAnswer(kind, message, {
      addresses: mailboxes.find(({ id }) => id === message.mailboxId)?.addresses ?? [],
      own: this.mailboxes.addresses(),
      texts: this.messages().compose.quote,
      locale: this.i18n.locale(),
    });
    const { attachments: sourceAttachments } = message;
    this.show({ id: newDraftId(), revision: 0, content, attachments: [], sourceAttachments });
  }

  /** O endereço da imagem ou do arquivo. Sem valor, ele não é desta mensagem. */
  attachmentUrl(id: DraftAttachmentId): string | undefined {
    const draftId = this.draft()?.id;
    const isKnown = [...this.attachments(), ...this.uploads()].some((file) => file.id === id);
    return draftId !== undefined && isKnown ? attachmentUrl(draftId, id) : undefined;
  }

  /**
   * Inclui os arquivos e diz quais não couberam. O que passa do limite da mensagem vai como link,
   * menos uma imagem do corpo. Devolve o id de cada um.
   */
  attach(files: readonly File[], isInline = false): (DraftAttachmentId | undefined)[] {
    this.fileErrorState.set(undefined);
    const refused: string[] = [];
    const ids = files.map((file) => {
      const draft = this.draft();
      if (draft === undefined) return undefined;
      if (!this.fits(file)) this.dropUnusedImages();
      const isShared = !this.fits(file);
      if (isShared && (isInline || !this.canShare(file))) {
        refused.push(file.name);
        return undefined;
      }
      const id = newAttachmentId();
      if (draft.revision === 0) this.isDirty = true;
      void this.upload(draft.id, { id, file, isInline, isShared });
      return id;
    });
    if (refused.length > 0) {
      const { imageTooLarge, tooLarge } = this.messages().compose.files;
      this.fileErrorState.set((isInline ? imageTooLarge : tooLarge)(refused));
    }
    return ids;
  }

  retryUpload(id: DraftAttachmentId): void {
    const upload = this.uploads().find((item) => item.id === id);
    if (upload !== undefined) void this.upload(upload.draftId, upload);
  }

  async removeAttachment(id: DraftAttachmentId): Promise<void> {
    this.errorState.set(undefined);
    this.fileErrorState.set(undefined);
    if (this.allUploads.has(id)) {
      this.allUploads.cancel(id);
      return;
    }
    const draftId = this.draft()?.id;
    const removed = this.attachments().find((file) => file.id === id);
    if (draftId === undefined || removed === undefined) return;
    this.setAttachments(draftId, (files) => files.filter((file) => file !== removed));
    try {
      await this.api.detach(draftId, id);
    } catch (cause) {
      if (readRequestError(cause).code === 'not_found') return;
      this.setAttachments(draftId, (files) => [...files, removed]);
      const { removeFailed } = this.messages().compose.files;
      this.snackbar.show(removeFailed(removed.fileName), { intent: 'danger' });
    }
  }

  /** Muda o que vai da mensagem original. */
  updateSource(change: Partial<Pick<DraftSource, 'hasQuote' | 'attachments'>>): void {
    const source = this.content()?.source;
    if (source) this.update({ source: { ...source, ...change } });
  }

  async open(id: DraftId): Promise<void> {
    if (this.draft()?.id === id || !(await this.close())) return;
    try {
      this.show(await this.api.read(id));
    } catch {
      this.snackbar.show(this.messages().compose.openFailed, { intent: 'danger' });
      this.notify();
    }
  }

  update(change: Partial<DraftContent>): void {
    this.errorState.set(undefined);
    this.draft.update((draft) => draft && { ...draft, content: { ...draft.content, ...change } });
    this.isDirty = true;
    this.schedule(SAVE_AFTER);
  }

  /** O endereço escolhido pela tela, e não pela pessoa, não cria um rascunho sozinho. */
  setDefaultFrom(from: string): void {
    this.draft.update((draft) => draft && { ...draft, content: { ...draft.content, from } });
  }

  /** Fecha guardando o rascunho. Devolve `false` se não deu para salvar: fechar perderia o texto. */
  async close(): Promise<boolean> {
    const draft = this.draft();
    if (draft === undefined) return true;
    if (this.sendingState()) return false;
    const wasEdited = this.isDirty || this.statusState() !== 'idle';
    if (!(await this.flush())) return false;
    // Outra ação pode ter fechado enquanto salvava.
    const saved = this.draft();
    if (saved?.id !== draft.id) return saved === undefined;
    this.hide();
    if (this.isBlank(saved)) {
      if (saved.revision > 0) await this.remove(saved.id);
    } else if (wasEdited) {
      this.snackbar.show(this.messages().compose.closed);
    }
    this.notify();
    return true;
  }

  /** Exclui o rascunho aberto. */
  async discard(): Promise<void> {
    const draft = this.draft();
    if (draft === undefined || this.sendingState()) return;
    clearTimeout(this.timer);
    await this.saving;
    const latest = this.draft() ?? draft;
    this.hide();
    if (this.isBlank(latest)) {
      if (latest.revision > 0) await this.remove(latest.id);
      this.notify();
      return;
    }
    await this.discardWithUndo(latest.id, latest.revision > 0, async () => {
      if (await this.close()) {
        this.show(latest);
        void this.refreshAttachments(latest);
        // O que não chegou a ser salvo antes de excluir.
        this.isDirty = true;
        this.schedule(SAVE_AFTER);
      }
    });
  }

  /** Exclui um rascunho da lista. Só sai do servidor quando o prazo de desfazer acaba. */
  async discardSaved(id: DraftId): Promise<void> {
    if (this.draft()?.id === id) await this.discard();
    else await this.discardWithUndo(id, true, () => undefined);
  }

  /** Continua com o que está na tela, em um rascunho novo. O outro fica como está. */
  async keepMine(): Promise<void> {
    const conflict = this.conflictState();
    if (conflict === undefined || this.sendingState()) return;
    this.sendingState.set(true);
    try {
      // Os que estão subindo vão para o rascunho antigo, e são copiados com os outros.
      if (this.uploads().length > 0) await this.allUploads.settle();
      const draft = this.draft();
      if (draft !== undefined) await this.separate(draft, conflict);
    } finally {
      this.sendingState.set(false);
    }
  }

  private async separate(draft: OpenDraft, conflict: Conflict): Promise<void> {
    const id = newDraftId();
    const goBack = () => {
      this.draft.set({ ...draft, content: this.content() ?? draft.content });
      this.conflictState.set(conflict);
      this.allUploads.move(id, draft.id);
    };
    this.draft.set({ ...draft, id, revision: 0 });
    this.allUploads.move(draft.id, id);
    this.conflictState.set(undefined);
    this.isDirty = true;
    const isSaved = await this.flush();
    if (draft.attachments.length === 0) return;
    if (!isSaved) {
      goBack();
      return;
    }
    try {
      const attachments = await this.api.copyAttachments(draft.id, id);
      this.setAttachments(id, () => attachments);
    } catch (cause) {
      const { code } = readRequestError(cause);
      if (code !== 'not_found' && code !== 'attachment_missing') {
        await this.remove(id);
        goBack();
        return;
      }
      // Os arquivos saíram junto com o outro rascunho. O texto continua.
      const saved = this.draft();
      if (saved === undefined) return;
      const body = withoutImages(saved.content.body);
      this.show({ ...saved, attachments: [], content: { ...saved.content, body } });
      this.fileErrorState.set(this.messages().compose.files.lost);
      this.isDirty = true;
      this.schedule(0);
    }
  }

  /** Troca o que está na tela pelo que a outra aba salvou. */
  async useOther(): Promise<void> {
    const draft = this.draft();
    if (draft === undefined) return;
    try {
      this.show(await this.api.read(draft.id));
    } catch {
      this.conflictState.set('missing');
    }
  }

  /** Com `sendAt`, agenda. */
  async send(sendAt?: Date): Promise<void> {
    if (this.canSend()) await this.sendSaved(sendAt);
  }

  /** Se falta algo para enviar, mostra o quê. */
  canSend(): boolean {
    const content = this.content();
    if (content === undefined || this.sendingState()) return false;
    const { recipients } = content;
    if (recipients.length === 0) this.errorState.set('noRecipients');
    else if (!recipients.every(({ address }) => isValidAddress(address))) {
      this.errorState.set('invalidRecipients');
    } else if (this.uploads().some(({ hasFailed }) => hasFailed)) {
      this.errorState.set('uploadFailed');
    } else if (this.uploads().length > 0) this.errorState.set('uploading');
    else return true;
    return false;
  }

  /** Cancela o envio do que não saiu e abre o rascunho dele. Devolve se deu certo. */
  async reopen(messageId: MessageId, draftId: DraftId): Promise<boolean> {
    if (!(await this.close())) return false;
    try {
      await this.api.undoSend(messageId);
    } catch (cause) {
      this.explainRefusal(cause, this.messages().sending.editFailed);
      return false;
    }
    this.notify();
    await this.open(draftId);
    return true;
  }

  /** Envia o que estava agendado, falhou ou ficou em dúvida. */
  async sendNow(messageId: MessageId): Promise<void> {
    const texts = this.messages().sending;
    try {
      await this.api.sendNow(messageId);
      this.snackbar.show(texts.requested);
    } catch (cause) {
      this.explainRefusal(cause, texts.requestFailed);
    }
  }

  private explainRefusal(cause: unknown, otherwise: string): void {
    const isLate = readRequestError(cause).code === 'already_sent';
    this.snackbar.show(isLate ? this.messages().sending.alreadySent : otherwise, {
      intent: 'danger',
    });
  }

  private async upload(
    draftId: DraftId,
    file: Pick<Upload, 'id' | 'file' | 'isInline' | 'isShared'>,
  ): Promise<void> {
    this.errorState.set(undefined);
    const attachment = await this.allUploads.send(draftId, file, () =>
      this.draft()?.id === draftId ? this.flush() : Promise.resolve(true),
    );
    const isOpen = this.draft()?.id === draftId;
    if (attachment !== undefined) {
      this.setAttachments(draftId, (files) => [...files, attachment]);
      if (this.errorState() === 'uploading') this.errorState.set(undefined);
      this.notify();
    } else if (!isOpen && this.allUploads.has(file.id) && !this.hidden().has(draftId)) {
      const { uploadFailed } = this.messages().compose.files;
      this.snackbar.show(uploadFailed(file.file.name), { intent: 'danger' });
    }
  }

  private setAttachments(
    draftId: DraftId,
    change: (files: readonly DraftAttachment[]) => DraftAttachment[],
  ): void {
    this.draft.update((draft) =>
      draft?.id === draftId ? { ...draft, attachments: change(draft.attachments) } : draft,
    );
  }

  /** O que subiu enquanto a mensagem estava fechada. */
  private async refreshAttachments({ id, revision }: OpenDraft): Promise<void> {
    if (revision === 0) return;
    try {
      const { attachments } = await this.api.read(id);
      this.setAttachments(id, () => attachments);
    } catch {
      // Fica a lista de antes.
    }
  }

  /** Conta também o que segue da mensagem original. */
  private fits(file: File): boolean {
    const source = this.content()?.source;
    const quoted = source?.hasQuote ? this.sourceAttachments().filter(isBodyImage) : [];
    const original = new Set([...this.keptAttachments(), ...quoted]);
    const attached = this.attachments().filter(({ isShared }) => !isShared);
    const uploading = this.uploads().filter(({ isShared }) => !isShared);
    const used =
      sizeOf(attached) + sizeOf([...original]) + sizeOf(uploading.map((item) => item.file));
    return (
      used + file.size <= MAX_ATTACHMENTS_SIZE &&
      attached.length + uploading.length < MAX_DRAFT_ATTACHMENTS
    );
  }

  private canShare({ size }: File): boolean {
    const shared = [...this.attachments(), ...this.uploads()].filter(({ isShared }) => isShared);
    return size <= MAX_SHARED_FILE_SIZE && shared.length < MAX_SHARED_FILES;
  }

  /** Apresenta os links na mensagem. */
  private filesHeading(files: readonly DraftAttachment[], sendAt = new Date()): string {
    if (!files.some(({ isShared }) => isShared)) return '';
    const date = new Date(sendAt);
    date.setDate(date.getDate() + SHARED_FILE_DAYS);
    const until = date.toLocaleDateString(this.i18n.locale(), { dateStyle: 'long' });
    return this.messages().compose.files.heading(until);
  }

  /** As imagens tiradas do corpo ficam guardadas para o desfazer, até faltar espaço. */
  private dropUnusedImages(): void {
    const used = new Set(listBodyImages(this.content()?.body ?? []));
    this.attachments()
      .filter(({ id, isInline }) => isInline && !used.has(id))
      .forEach(({ id }) => void this.removeAttachment(id));
  }

  private isBlank({ id, content, attachments }: OpenDraft): boolean {
    return isEmpty(content) && attachments.length === 0 && this.allUploads.of(id).length === 0;
  }

  /** Se alguém devolveu ou reclamou, pergunta antes. Sem resposta, a pessoa preferiu corrigir. */
  private async submit(id: DraftId, request: DraftSendRequest): Promise<MessageId | undefined> {
    try {
      return await this.api.send(id, request);
    } catch (cause) {
      const suppressed = readSuppressed(cause);
      if (suppressed.length === 0) throw cause;
      const texts = this.messages().compose.suppressed;
      const reasons = (['bounced', 'complained'] as const).flatMap((reason) => {
        const people = suppressed.filter((person) => person.reason === reason);
        return people.length === 0 ? [] : [texts[reason](people.map(({ address }) => address))];
      });
      const isAccepted = await this.dialog.confirm({
        title: texts.title,
        message: [...reasons, texts.risk].join(' '),
        confirmLabel: texts.confirm,
        cancelLabel: texts.cancel,
      });
      return isAccepted ? this.api.send(id, { ...request, ignoreSuppressed: true }) : undefined;
    }
  }

  private async sendSaved(sendAt: Date | undefined): Promise<void> {
    // Os campos ficam travados durante o envio, e se ele falhar o foco volta para onde estava.
    const focused = this.document.activeElement as HTMLElement | null;
    this.sendingState.set(true);
    this.errorState.set(undefined);
    let id: DraftId;
    let undo: () => Promise<void>;
    // Uma resposta pode sair sem mudança nenhuma, e só o que está guardado é enviado.
    if (this.draft()?.revision === 0) this.isDirty = true;
    try {
      if (!(await this.flush())) {
        if (this.conflictState() === undefined) this.errorState.set('unknown');
        return;
      }
      const draft = this.draft();
      if (draft === undefined) return;
      ({ id } = draft);
      const messageId = await this.submit(id, {
        revision: draft.revision,
        filesHeading: this.filesHeading(draft.attachments, sendAt),
        ...(sendAt && { sendAt: sendAt.getTime() }),
      });
      if (messageId === undefined) return;
      undo = () => this.api.undoSend(messageId);
      this.hide();
      this.notify();
    } catch (cause) {
      const { code } = readRequestError(cause);
      if (code === 'draft_changed') this.conflictState.set('changed');
      else if (code === 'not_found') this.conflictState.set('missing');
      else this.errorState.set(SEND_ERRORS[code] ?? 'unknown');
      return;
    } finally {
      this.sendingState.set(false);
      if (this.isOpen()) setTimeout(() => focused?.focus());
    }
    const texts = this.messages().compose;
    const options = { label: texts.undo, duration: UNDO_FOR };
    const done = sendAt
      ? texts.scheduled(describeMoment(sendAt.getTime(), this.i18n.locale()))
      : texts.sent;
    if ((await this.snackbar.undo(done, options)) !== 'undo') return;
    try {
      await undo();
      this.snackbar.show(texts.undone);
    } catch (cause) {
      const isLate = readRequestError(cause).code === 'already_sent';
      this.snackbar.show(isLate ? texts.undoLate : texts.undoFailed, { intent: 'danger' });
      return;
    }
    this.notify();
    await this.open(id);
  }

  private show(draft: OpenDraft): void {
    if (!this.isOpen()) this.returnFocus = this.document.activeElement as HTMLElement | null;
    clearTimeout(this.timer);
    const { id, revision, content, attachments, sourceAttachments } = draft;
    this.draft.set({ id, revision, content, attachments, sourceAttachments });
    // A resposta se perdeu, mas o arquivo chegou.
    attachments.forEach((file) => {
      this.allUploads.forget(file.id);
    });
    this.isDirty = false;
    this.statusState.set('idle');
    this.conflictState.set(undefined);
    this.errorState.set(undefined);
    this.fileErrorState.set(undefined);
    this.sessionState.update((session) => session + 1);
  }

  private hide(): void {
    clearTimeout(this.timer);
    this.draft.set(undefined);
    this.isDirty = false;
    this.isExpanded.set(false);
    const target = this.returnFocus;
    this.returnFocus = null;
    // Depois que a página deixar de estar inerte.
    setTimeout(() => {
      if (!this.isOpen() && target?.isConnected) target.focus();
    });
  }

  private notify(): void {
    this.changesState.update((changes) => changes + 1);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Salva o que falta. As gravações nunca se cruzam. Devolve se está tudo guardado. */
  private async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    for (;;) {
      while (this.saving !== undefined) await this.saving;
      const draft = this.draft();
      if (draft === undefined || !this.isDirty) return true;
      if (this.conflictState() !== undefined) return false;
      if (draft.revision === 0 && this.isBlank(draft)) {
        this.isDirty = false;
        return true;
      }
      this.saving = this.save(draft);
      const isSaved = await this.saving;
      if (!isSaved) return false;
    }
  }

  private async save({ id, revision, content }: OpenDraft): Promise<boolean> {
    this.isDirty = false;
    this.statusState.set('saving');
    try {
      const next = await this.api.save(id, { revision, content });
      this.draft.update((draft) => draft && { ...draft, revision: next });
      this.statusState.set('saved');
      if (revision === 0) this.notify();
      return true;
    } catch (cause) {
      this.isDirty = true;
      this.statusState.set('failed');
      const { code } = readRequestError(cause);
      if (code === 'draft_changed') this.conflictState.set('changed');
      else if (code === 'not_found') this.conflictState.set('missing');
      // Um pedido recusado pelo conteúdo não muda sozinho: espera a próxima edição.
      else if (!(cause instanceof HttpErrorResponse && cause.status === 400)) {
        this.schedule(RETRY_AFTER);
      }
      return false;
    } finally {
      this.saving = undefined;
    }
  }

  private async discardWithUndo(
    id: DraftId,
    isSaved: boolean,
    restore: () => void | Promise<void>,
  ): Promise<void> {
    this.hiddenState.update((ids) => new Set(ids).add(id));
    const texts = this.messages().compose;
    const answer = await this.snackbar.undo(texts.discarded, { label: texts.undo });
    if (answer === 'undo') await restore();
    else if (isSaved) await this.remove(id);
    this.hiddenState.update((ids) => new Set([...ids].filter((hidden) => hidden !== id)));
    this.notify();
  }

  private async remove(id: DraftId): Promise<void> {
    this.allUploads.of(id).forEach((upload) => {
      this.allUploads.cancel(upload.id);
    });
    try {
      await this.api.remove(id);
    } catch (cause) {
      if (readRequestError(cause).code === 'not_found') return;
      this.snackbar.show(this.messages().compose.discardFailed, { intent: 'danger' });
    }
  }
}
