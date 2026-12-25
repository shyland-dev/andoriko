import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BODY_IMAGE_TYPES, type DraftAttachmentId, type WrittenBody } from '@andoriko/contracts';
import {
  ButtonComponent,
  IconButtonComponent,
  IconComponent,
  InputComponent,
} from '@shyland-dev/ui';
import {
  baseKeymap,
  chainCommands,
  exitCode,
  lift,
  toggleMark,
  wrapIn,
} from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { inputRules, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import type { MarkType, Node, NodeType } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, NodeSelection, TextSelection, type Command } from 'prosemirror-state';
import { EditorView, type NodeView } from 'prosemirror-view';

import { I18n } from '../i18n/i18n';
import {
  editorSchema,
  keepImages,
  toBody,
  toDocument,
  toHref,
  type ImageAttributes,
} from './editor-schema';
import { readImage } from './read-image';

const { marks, nodes } = editorSchema;

const FORMATS = [
  { id: 'strong', icon: 'type-bold', keys: 'Mod-b' },
  { id: 'em', icon: 'type-italic', keys: 'Mod-i' },
  { id: 'underline', icon: 'type-underline', keys: 'Mod-u' },
  { id: 'strike', icon: 'type-strikethrough', keys: 'Mod-Shift-x' },
  { id: 'bullet_list', icon: 'list-ul', keys: 'Mod-Shift-8' },
  { id: 'ordered_list', icon: 'list-ol', keys: 'Mod-Shift-7' },
  { id: 'blockquote', icon: 'blockquote-left', keys: 'Mod-Shift-9' },
] as const;
type Format = (typeof FORMATS)[number]['id'];

const breakLine: Command = (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
  return true;
};

function isInside({ selection: { $from } }: EditorState, type: NodeType): boolean {
  return Array.from({ length: $from.depth }, (_, depth) => $from.node(depth + 1)).some(
    (node) => node.type === type,
  );
}

function hasMark({ doc, selection, storedMarks }: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = selection;
  if (empty) return type.isInSet(storedMarks ?? $from.marks()) !== undefined;
  return doc.rangeHasMark(from, to, type);
}

/** Liga ou desliga, e em uma lista troca o tipo dela. */
function commandOf(format: Format): Command {
  if (format === 'blockquote') {
    return (state, dispatch) =>
      isInside(state, nodes.blockquote)
        ? lift(state, dispatch)
        : wrapIn(nodes.blockquote)(state, dispatch);
  }
  if (format !== 'bullet_list' && format !== 'ordered_list') return toggleMark(marks[format]);
  return (state, dispatch) => {
    const { $from } = state.selection;
    for (let { depth } = $from; depth > 0; depth -= 1) {
      const { type } = $from.node(depth);
      if (type === nodes[format]) return liftListItem(nodes.list_item)(state, dispatch);
      if (type === nodes.bullet_list || type === nodes.ordered_list) {
        dispatch?.(state.tr.setNodeMarkup($from.before(depth), nodes[format]));
        return true;
      }
    }
    return wrapInList(nodes[format])(state, dispatch);
  };
}

/** Editor do corpo da mensagem. Só produz os elementos que a API aceita. */
@Component({
  selector: 'app-rich-text',
  imports: [ButtonComponent, IconButtonComponent, IconComponent, InputComponent],
  templateUrl: './rich-text.html',
  styleUrl: './rich-text.scss',
  // O ProseMirror cria os elementos dele, que não recebem o atributo de estilo do Angular.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'rich-text' },
})
export class RichText {
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly linkField = viewChild<string, ElementRef<HTMLInputElement>>('linkField', {
    read: ElementRef,
  });
  private view: EditorView | undefined;
  /** As que acabaram de entrar aparecem antes de subir. */
  private readonly localImages = new Map<DraftAttachmentId, string>();

  /** Só o valor inicial: depois, quem manda é o editor. */
  readonly initial = input.required<WrittenBody>();
  readonly label = input.required<string>();
  /** Guarda o arquivo de uma imagem do corpo. Sem a função, o texto não aceita imagens. */
  readonly addImage = input<(file: File) => DraftAttachmentId | undefined>();
  /** Sem valor, a imagem não é desta mensagem. */
  readonly imageUrl = input<(id: DraftAttachmentId) => string | undefined>(() => undefined);
  readonly changed = output<WrittenBody>();
  /** Arquivos colados ou soltos no texto que não vão no corpo. */
  readonly filesAdded = output<File[]>();
  readonly submitted = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly formats = FORMATS;
  protected readonly imageTypes = BODY_IMAGE_TYPES.join(',');
  private readonly state = signal<EditorState | undefined>(undefined);
  protected readonly active = computed(() => {
    const state = this.state();
    if (state === undefined) return new Set<string>();
    const ids = [...FORMATS.map(({ id }) => id), 'link' as const];
    return new Set<string>(
      ids.filter((id) =>
        id === 'bullet_list' || id === 'ordered_list' || id === 'blockquote'
          ? isInside(state, nodes[id])
          : hasMark(state, marks[id]),
      ),
    );
  });
  /** A imagem selecionada. */
  protected readonly image = computed(() => {
    const selection = this.state()?.selection;
    return selection instanceof NodeSelection && selection.node.type === nodes.image
      ? (selection.node.attrs as ImageAttributes)
      : undefined;
  });
  protected readonly isLinking = signal(false);
  protected readonly linkFailed = signal(false);

  constructor() {
    afterNextRender(() => {
      this.start();
    });
    inject(DestroyRef).onDestroy(() => this.view?.destroy());
  }

  focus(): void {
    this.view?.focus();
  }

  /** Tira do texto uma imagem que não vai sair. */
  removeImage(id: DraftAttachmentId): void {
    if (this.view === undefined) return;
    const change = this.view.state.tr;
    this.view.state.doc.descendants((node, position) => {
      if (node.type !== nodes.image || (node.attrs as ImageAttributes).attachmentId !== id) return;
      const start = change.mapping.map(position);
      change.delete(start, start + node.nodeSize);
    });
    if (change.docChanged) this.view.dispatch(change);
  }

  protected pickImages(event: Event): void {
    const field = event.target as HTMLInputElement;
    const files = [...(field.files ?? [])];
    // Para escolher o mesmo arquivo de novo valer.
    field.value = '';
    void this.addFiles(files);
  }

  protected describeImage(event: Event): void {
    const { view } = this;
    if (view === undefined || this.image() === undefined) return;
    const { value } = event.target as HTMLInputElement;
    view.dispatch(view.state.tr.setNodeAttribute(view.state.selection.from, 'alt', value));
  }

  protected leaveImage(event: Event): void {
    // O Escape daqui não fecha a mensagem.
    event.preventDefault();
    event.stopPropagation();
    this.focus();
  }

  private async addFiles(files: File[]): Promise<void> {
    const others: File[] = [];
    const addImage = this.addImage();
    for (const file of files) {
      const canShow = addImage !== undefined && BODY_IMAGE_TYPES.includes(file.type);
      const image = canShow ? await readImage(file) : undefined;
      if (addImage === undefined || image === undefined) {
        others.push(file);
        continue;
      }
      const attachmentId = addImage(file);
      if (attachmentId === undefined || this.view === undefined) continue;
      this.localImages.set(attachmentId, image.url);
      const node = nodes.image.create({ attachmentId, alt: '', width: image.width });
      this.view.dispatch(this.view.state.tr.replaceSelectionWith(node).scrollIntoView());
      this.view.focus();
    }
    if (others.length > 0) this.filesAdded.emit(others);
  }

  private showImage(node: Node): NodeView {
    const dom = document.createElement('img');
    const show = ({ attrs }: Node) => {
      const { attachmentId, alt, width } = attrs as ImageAttributes;
      dom.alt = alt;
      dom.width = width;
      return attachmentId;
    };
    const id = show(node);
    const url = this.localImages.get(id) ?? this.imageUrl()(id);
    if (url !== undefined) dom.src = url;
    return {
      dom,
      update: (next) => {
        if (next.type !== nodes.image) return false;
        if ((next.attrs as ImageAttributes).attachmentId !== id) return false;
        show(next);
        return true;
      },
    };
  }

  protected apply(format: Format): void {
    this.run(commandOf(format));
  }

  /** O toque no botão não pode tirar o cursor do texto nem fechar o teclado do celular. */
  protected keepFocus(event: Event): void {
    event.preventDefault();
  }

  protected toggleLink(): void {
    if (this.view === undefined) return;
    if (this.active().has('link')) {
      this.selectLink(this.view);
      this.run(toggleMark(marks.link));
      return;
    }
    this.linkFailed.set(false);
    this.isLinking.update((isOpen) => !isOpen);
    setTimeout(() => this.linkField()?.nativeElement.focus());
  }

  protected addLink(event: Event): void {
    event.preventDefault();
    const text = this.linkField()?.nativeElement.value ?? '';
    const { view } = this;
    if (view === undefined) return;
    const href = toHref(text);
    this.linkFailed.set(href === undefined);
    if (href === undefined) return;
    const mark = marks.link.create({ href });
    const { from, to, empty } = view.state.selection;
    const change = empty
      ? view.state.tr.replaceSelectionWith(editorSchema.text(text.trim(), [mark]), false)
      : view.state.tr.addMark(from, to, mark);
    view.dispatch(change);
    this.closeLink();
  }

  protected closeLink(event?: Event): void {
    // O Escape daqui não fecha a mensagem.
    event?.preventDefault();
    event?.stopPropagation();
    this.isLinking.set(false);
    this.focus();
  }

  /** Com o cursor parado no link, a ação vale para ele inteiro. */
  private selectLink(view: EditorView): void {
    const { $from, empty } = view.state.selection;
    if (!empty) return;
    const mark = marks.link.isInSet($from.marks());
    if (mark === undefined) return;
    let start = $from.start();
    let end = start;
    let position = start;
    $from.parent.forEach((node) => {
      const next = position + node.nodeSize;
      if (mark.isInSet(node.marks)) {
        if (end !== position) start = position;
        if (end < $from.pos) end = next;
      } else if (position < $from.pos) {
        start = next;
        end = next;
      }
      position = next;
    });
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start, end)));
  }

  private run(command: Command): void {
    if (this.view === undefined) return;
    command(this.view.state, this.view.dispatch, this.view);
    this.view.focus();
  }

  private start(): void {
    const { list_item: item } = nodes;
    const state = EditorState.create({
      doc: toDocument(this.initial()),
      plugins: [
        inputRules({
          rules: [
            wrappingInputRule(/^\s*[-*]\s$/, nodes.bullet_list),
            wrappingInputRule(/^1\.\s$/, nodes.ordered_list),
            wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
          ],
        }),
        // O Tab fica livre para sair do editor (WCAG 2.1.2).
        keymap({
          ...Object.fromEntries(FORMATS.map(({ id, keys }) => [keys, commandOf(id)])),
          'Mod-z': undo,
          'Mod-y': redo,
          'Mod-Shift-z': redo,
          'Mod-]': sinkListItem(item),
          'Mod-[': liftListItem(item),
          'Shift-Enter': chainCommands(exitCode, breakLine),
          'Mod-Enter': () => {
            this.submitted.emit();
            return true;
          },
          Enter: splitListItem(item),
        }),
        keymap(baseKeymap),
        history(),
      ],
    });
    this.view = new EditorView(this.surface().nativeElement, {
      state,
      attributes: () => ({
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': this.label(),
        class: 'rich-text-body',
      }),
      nodeViews: { image: (node) => this.showImage(node) },
      transformPasted: (slice) => keepImages(slice, (id) => this.imageUrl()(id) !== undefined),
      handlePaste: (_, { clipboardData }) => {
        // Uma planilha copia o texto e uma imagem dele: vale o texto.
        const files = [...(clipboardData?.files ?? [])];
        if (files.length === 0 || clipboardData?.getData('text/plain').trim()) return false;
        void this.addFiles(files);
        return true;
      },
      handleDrop: (view, { clientX, clientY, dataTransfer }, _, isMoved) => {
        const files = [...(dataTransfer?.files ?? [])];
        if (isMoved || files.length === 0) return false;
        const place = view.posAtCoords({ left: clientX, top: clientY });
        if (place !== null) {
          const position = view.state.doc.resolve(place.pos);
          view.dispatch(view.state.tr.setSelection(TextSelection.near(position)));
        }
        void this.addFiles(files);
        return true;
      },
      // O editor consumiria o Escape, que fecha a mensagem.
      handleDOMEvents: { keydown: (_, { key }) => key === 'Escape' },
      dispatchTransaction: (transaction) => {
        if (this.view === undefined) return;
        const next = this.view.state.apply(transaction);
        this.view.updateState(next);
        this.state.set(next);
        if (transaction.docChanged) this.changed.emit(toBody(next.doc));
      },
    });
    this.state.set(state);
  }
}
