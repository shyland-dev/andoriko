import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { I18n } from '../i18n/i18n';
import { HealthStatus } from './health-status';

describe('HealthStatus', () => {
  let fixture: ComponentFixture<HealthStatus>;
  let http: HttpTestingController;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    void TestBed.inject(I18n).setLocale('pt-BR');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HealthStatus);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  it('avisa que está carregando e depois mostra cada parte', async () => {
    expect(text()).toContain('Conferindo a instalação');

    http
      .expectOne('/api/health')
      .flush({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });
    await fixture.whenStable();

    expect(text()).toContain('Banco de dados');
    expect(text().match(/Funcionando/g)).toHaveLength(2);
  });

  it('diz qual parte falhou quando a API responde 503', async () => {
    http
      .expectOne('/api/health')
      .flush(
        { status: 'unavailable', checks: { database: 'unavailable', storage: 'ok' } },
        { status: 503, statusText: 'Service Unavailable' },
      );
    await fixture.whenStable();

    expect(text()).toContain('Indisponível');
    expect(text()).toContain('Funcionando');
  });

  it('mostra erro com nova tentativa quando não há resposta válida', async () => {
    http.expectOne('/api/health').flush('<html></html>');
    await fixture.whenStable();
    expect(text()).toContain('Não foi possível conferir a instalação');

    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    fixture.detectChanges();
    http
      .expectOne('/api/health')
      .flush({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });
    await fixture.whenStable();
    expect(text()).toContain('Funcionando');
  });
});
