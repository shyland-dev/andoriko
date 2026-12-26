import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ThemeService } from '@shyland-dev/ui';

import { buildDocument, type CleanMessage } from '../mail/message-html';

/** Uma mensagem com altura que depende da própria altura cresceria sem fim. */
const MAX_RESIZES = 60;
/** Boletins têm largura fixa. Abaixo disto o texto ficaria pequeno demais, e a mensagem rola. */
const MIN_ZOOM = 0.55;

/**
 * Mostra o HTML já limpo em um iframe sem script. `allow-same-origin` serve só para medir a altura
 * e colocar as imagens: sem `allow-scripts`, nada dentro dele consegue usar essa permissão.
 */
@Component({
  selector: 'app-message-frame',
  templateUrl: './message-frame.html',
  styleUrl: './message-frame.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.paper]': 'message().hasOwnColors',
    '[style.color-scheme]': 'message().hasOwnColors ? "light" : theme.resolved()',
  },
})
export class MessageFrame {
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly theme = inject(ThemeService);
  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('frame');
  private observer: ResizeObserver | undefined;
  private fittedWidth = 0;

  readonly message = input.required<CleanMessage>();
  readonly label = input.required<string>();
  readonly showsQuote = input(false, { transform: booleanAttribute });
  /** Imagens já lidas, pela posição em `message().images`. */
  readonly images = input<ReadonlyMap<number, string>>(new Map());

  protected readonly source = computed(() => {
    // As cores vêm calculadas: ao trocar o tema, o documento é refeito.
    const colorScheme = this.theme.resolved();
    const style = this.document.defaultView?.getComputedStyle(this.host);
    // O HTML passou por `cleanMessage`, e o iframe tem sandbox e política próprios.
    return this.sanitizer.bypassSecurityTrustHtml(
      buildDocument(this.message(), {
        colorScheme,
        color: style?.color ?? '',
        linkColor: style?.outlineColor ?? '',
        fontSize: style?.fontSize ?? '',
        fontFamily: style?.fontFamily ?? '',
      }),
    );
  });

  constructor() {
    effect(() => {
      this.images();
      this.showsQuote();
      this.update();
    });
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());
  }

  protected onLoad(): void {
    this.update();
    this.observer?.disconnect();
    const root = this.frame().nativeElement.contentDocument?.documentElement;
    if (!root || typeof ResizeObserver === 'undefined') return;
    let resizes = 0;
    this.fittedWidth = 0;
    this.observer = new ResizeObserver(() => {
      resizes += 1;
      if (resizes > MAX_RESIZES) return;
      // Mudar a altura dentro do aviso o repetiria no mesmo quadro.
      requestAnimationFrame(() => {
        this.fit(root);
      });
    });
    this.observer.observe(root);
    this.fit(root);
  }

  private update(): void {
    const root = this.frame().nativeElement.contentDocument?.documentElement;
    if (!root) return;
    root.classList.toggle('show-quote', this.showsQuote());
    for (const [position, url] of this.images()) {
      const image = root.querySelector(`img[data-image="${position.toString()}"]`);
      if (image && !image.hasAttribute('src')) image.setAttribute('src', url);
    }
  }

  private fit(root: HTMLElement): void {
    const frame = this.frame().nativeElement;
    if (frame.clientWidth !== this.fittedWidth) {
      this.fittedWidth = frame.clientWidth;
      root.style.removeProperty('zoom');
      const zoom = root.clientWidth / root.scrollWidth;
      if (zoom < 1) root.style.setProperty('zoom', Math.max(zoom, MIN_ZOOM).toString());
    }
    // Quando o conteúdo é mais largo que a tela, a barra de rolagem também ocupa altura.
    const scrollbar = (frame.contentWindow?.innerHeight ?? 0) - root.clientHeight;
    const height = Math.ceil(root.getBoundingClientRect().height) + Math.max(0, scrollbar);
    frame.style.blockSize = `${height.toString()}px`;
  }
}
