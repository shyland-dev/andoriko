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
import type { WrittenBody } from '@andoriko/contracts';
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
import type { MarkType, NodeType } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

import { I18n } from '../i18n/i18n';
import { editorSchema, toBody, toDocument, toHref } from './editor-schema';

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

  /** Só o valor inicial: depois, quem manda é o editor. */
  readonly initial = input.required<WrittenBody>();
  readonly label = input.required<string>();
  readonly changed = output<WrittenBody>();
  readonly submitted = output();

  protected readonly messages = inject(I18n).messages;
  protected readonly formats = FORMATS;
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
