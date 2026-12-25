import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import type { WrittenBody } from '@andoriko/contracts';
import { DOMSerializer } from 'prosemirror-model';

import { editorSchema, toDocument } from './editor-schema';

const serializer = DOMSerializer.fromSchema(editorSchema);

/** A assinatura como vai sair. Só mostra os elementos da lista fechada do editor. */
@Component({
  selector: 'app-signature-view',
  templateUrl: './signature-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignatureView {
  /** Os estilos do texto são os do editor, que está na mesma tela. */
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');

  readonly body = input.required<WrittenBody>();

  constructor() {
    effect(() => {
      const { nativeElement } = this.text();
      const content = serializer.serializeFragment(toDocument(this.body()).content);
      nativeElement.replaceChildren(content);
      // Abrir um link aqui tiraria a pessoa da mensagem.
      nativeElement.querySelectorAll('a').forEach((link) => {
        link.target = '_blank';
      });
    });
  }
}
