import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { App } from './app';
import { appConfig } from './app.config';
import { I18n } from './i18n/i18n';

async function open(url: string): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  TestBed.inject(I18n).setLocale('pt-BR');
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(Router).navigateByUrl(url);
  fixture.detectChanges();
  TestBed.inject(HttpTestingController)
    .match('/api/health')
    .forEach((request) => {
      request.flush({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });
    });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each([
    ['/', 'Início'],
    ['/settings/appearance', 'Aparência e idioma'],
    ['/nada', 'Página não encontrada'],
  ])('abre %s com título próprio', async (url, title) => {
    const element = await open(url);
    expect(document.title).toBe(`${title} · Andoriko`);
    expect(element.querySelector('main')?.textContent).toContain(title);
  });

  it('marca a página atual no menu', async () => {
    const element = await open('/settings/appearance');
    const current = element.querySelectorAll('nav [aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toContain('Aparência e idioma');
  });

  it('troca o idioma da página e do título na hora', async () => {
    const element = await open('/settings/appearance');
    element
      .querySelector<HTMLInputElement>(
        'shy-segmented input[value="en"], shy-segmented shy-segmented-item:last-child input',
      )
      ?.click();
    TestBed.tick();
    expect(element.querySelector('h1')?.textContent).toBe('Appearance and language');
    expect(document.title).toBe('Appearance and language · Andoriko');
  });

  it('troca o tema e guarda a escolha', async () => {
    const element = await open('/settings/appearance');
    element.querySelector<HTMLElement>('[data-mode="light"]')?.click();
    TestBed.tick();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('andoriko-theme')).toBe('light');
  });
});
