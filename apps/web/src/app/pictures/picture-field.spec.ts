import { TestBed } from '@angular/core/testing';
import type { PictureId, User } from '@andoriko/contracts';
import { DialogService } from '@shyland-dev/ui';

import { openApp, USER } from '../../testing/open-app';
import type { Crop } from './crop';
import { PictureCanvas } from './picture-canvas';

const URL = '/api/account/picture';
const FIRST = '019b4d5e-0004-7000-8000-000000000001' as PictureId;
const SECOND = '019b4d5e-0004-7000-8000-000000000002' as PictureId;
const JPEG = new Blob(['x'], { type: 'image/jpeg' });

/** O jsdom não decodifica imagem nem desenha: o canvas é de mentira. */
async function open(picture: PictureId | null = null) {
  const user: User = { ...USER, picture };
  const app = await openApp('/settings/appearance', { status: 'signed_in', user });
  const canvas = TestBed.inject(PictureCanvas);
  const image = new Image();
  Object.defineProperties(image, { naturalWidth: { value: 400 }, naturalHeight: { value: 200 } });
  const read = vi.spyOn(canvas, 'read').mockResolvedValue(image);
  const drawPhoto = vi.spyOn(canvas, 'drawPhoto').mockReturnValue();
  const save = vi.spyOn(canvas, 'save').mockResolvedValue(JPEG);
  const avatar = vi.spyOn(canvas, 'avatar').mockResolvedValue(JPEG);
  void app.router.navigateByUrl('/settings/account');
  await vi.waitFor(() => {
    app.http.expectOne('/api/account/sessions').flush({ sessions: [] });
  });
  await app.settle();

  const field = app.element.querySelector<HTMLElement>('app-picture-field');
  if (field === null) throw new Error('A foto não apareceu');
  const dialog = () => document.querySelector<HTMLElement>('dialog[open]');
  const openDialog = async () => {
    await vi.waitFor(() => {
      expect(dialog()).not.toBeNull();
    });
    await app.settle();
  };
  const pick = async () => {
    const input = field.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error('Sem campo de arquivo');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['x'], 'a.png')],
    });
    input.dispatchEvent(new Event('change'));
    await app.settle();
  };
  const sent = (method: string) => vi.waitFor(() => app.http.expectOne({ method, url: URL }));
  const shown = () => field.querySelector('shy-avatar img')?.getAttribute('src');
  /** O último recorte desenhado. */
  const crop = (): Crop | undefined => drawPhoto.mock.lastCall?.[2];
  return { ...app, field, dialog, openDialog, pick, sent, shown, crop, read, save, avatar };
}

describe('PictureField', () => {
  // O jsdom tem o elemento, mas não os métodos.
  beforeEach(() => {
    const show = function (this: HTMLDialogElement) {
      this.open = true;
    };
    const close = function (this: HTMLDialogElement) {
      this.open = false;
    };
    Object.assign(HTMLDialogElement.prototype, { show, showModal: show, close });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sem foto, mostra as iniciais e não oferece remover', async () => {
    const app = await open();
    expect(app.shown()).toBeUndefined();
    expect(app.field.querySelector('shy-avatar')?.textContent).toContain('A');
    expect(app.field.textContent).not.toContain('Remover a foto');
  });

  it('ajusta, envia e mostra a foto nova', async () => {
    const app = await open(FIRST);
    expect(app.shown()).toBe(`/api/pictures/${FIRST}`);
    await app.pick();
    await app.openDialog();
    expect(app.crop()).toEqual({ left: 100, top: 0, side: 200 });

    const slider = app.dialog()?.querySelector<HTMLInputElement>('input[type="range"]');
    if (slider == null) throw new Error('Sem controle de aproximação');
    slider.value = '2';
    slider.dispatchEvent(new Event('input'));
    app
      .dialog()
      ?.querySelector('canvas')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await app.settle();
    expect(app.crop()).toEqual({ left: 145, top: 50, side: 100 });

    app.click('Salvar');
    const request = await app.sent('PUT');
    expect(request.request.body).toBe(JPEG);
    request.flush({ picture: SECOND });
    await app.settle();
    expect(app.shown()).toBe(`/api/pictures/${SECOND}`);
    expect(app.field.querySelector('[role="status"]')?.textContent).toBe('Foto salva.');
  });

  it('desistir do ajuste não envia nada', async () => {
    const app = await open();
    await app.pick();
    await app.openDialog();
    app.click('Cancelar');
    await app.settle();
    app.http.expectNone(URL);
  });

  it('explica o arquivo que não abre e o que a API recusou, e mantém a atual', async () => {
    const app = await open(FIRST);
    app.read.mockResolvedValueOnce(undefined);
    await app.pick();
    expect(app.field.querySelector('shy-alert')?.textContent).toContain('como imagem');
    expect(app.dialog()).toBeNull();

    await app.pick();
    await app.openDialog();
    expect(app.field.querySelector('shy-alert')).toBeNull();
    app.click('Salvar');
    (await app.sent('PUT')).flush(
      { error: { code: 'invalid_picture', message: 'x' } },
      { status: 400, statusText: 'Bad Request' },
    );
    await app.settle();
    expect(app.field.querySelector('shy-alert')?.textContent).toContain('não foi aceita');
    expect(app.shown()).toBe(`/api/pictures/${FIRST}`);
  });

  it('se o navegador não gera a imagem, avisa sem fechar o ajuste', async () => {
    const app = await open();
    app.save.mockRejectedValueOnce(new Error('x'));
    await app.pick();
    await app.openDialog();
    app.click('Salvar');
    await app.settle();
    expect(app.dialog()?.querySelector('shy-alert')?.textContent).toContain('gerar a imagem');
    app.click('Cancelar');
    await app.settle();
  });

  it('cria um avatar com o desenho e a cor escolhidos', async () => {
    const app = await open();
    app.click('Criar um avatar');
    await app.openDialog();
    for (const label of ['Gato', 'Terracota']) {
      app.dialog()?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.click();
    }
    await app.settle();
    app.click('Salvar');
    (await app.sent('PUT')).flush({ picture: FIRST });
    await app.settle();
    expect(app.avatar).toHaveBeenCalledWith('cat', 'terracotta');
    expect(app.shown()).toBe(`/api/pictures/${FIRST}`);
  });

  it('dois toques seguidos abrem um diálogo só', async () => {
    const app = await open();
    app.click('Criar um avatar');
    app.click('Criar um avatar');
    await app.openDialog();
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
    app.click('Cancelar');
    await app.settle();
  });

  it('sair da página fecha o ajuste e não envia nada', async () => {
    const app = await open();
    await app.pick();
    await app.openDialog();
    await app.router.navigateByUrl('/settings/appearance');
    await vi.waitFor(() => {
      expect(app.dialog()).toBeNull();
    });
    app.http.expectNone(URL);
  });

  it('remove depois de confirmar', async () => {
    const app = await open(FIRST);
    const confirm = vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);
    app.click('Remover a foto');
    await app.settle();
    app.http.expectNone(URL);
    confirm.mockResolvedValue(true);
    app.click('Remover a foto');
    (await app.sent('DELETE')).flush(null, { status: 204, statusText: 'No Content' });
    await app.settle();
    expect(app.shown()).toBeUndefined();
    expect(app.field.querySelector('[role="status"]')?.textContent).toBe('Foto removida.');
  });
});
