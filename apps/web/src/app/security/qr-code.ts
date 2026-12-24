import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** Desenha um QR code em SVG. Sempre escuro sobre claro, para qualquer câmera ler. */
@Component({
  selector: 'app-qr-code',
  templateUrl: './qr-code.html',
  styleUrl: './qr-code.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrCode {
  readonly value = input.required<string>();
  /** Descrição para leitor de tela. */
  readonly label = input.required<string>();

  private readonly code = computed(() => encode(this.value(), { border: 4 }));
  protected readonly viewBox = computed(() => {
    const size = this.code().size.toString();
    return `0 0 ${size} ${size}`;
  });
  protected readonly path = computed(() =>
    this.code()
      .data.flatMap((row, y) =>
        row.map((dark, x) => (dark ? `M${x.toString()} ${y.toString()}h1v1h-1z` : '')),
      )
      .join(''),
  );
}
