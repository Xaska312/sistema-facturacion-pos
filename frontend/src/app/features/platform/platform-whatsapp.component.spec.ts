import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { WaDetail, WhatsAppApi } from '../../core/api/whatsapp.api';
import { PlatformWhatsAppComponent } from './platform-whatsapp.component';

describe('PlatformWhatsAppComponent (decisión 362)', () => {
  const conversation = {
    id: 'c1', channel: 'WHATSAPP' as const, phone: '573001112233', waUserId: null, profileName: 'Marta', status: 'HUMAN' as const, lastInboundAt: new Date().toISOString(),
    leadName: 'Marta', leadBusiness: 'Tienda Marta', leadCity: 'Ibagué', leadNeed: null, leadPhone: null,
    handoffReason: 'Quiere cotizar equipos', handoffAt: null, createdAt: '2026-11-17T10:00:00Z',
    updatedAt: '2026-11-17T10:05:00Z', lastMessage: 'Quiero cotizar', customerKind: 'CLIENT' as const, lastScore: 2,
  };
  const detail: WaDetail = {
    conversation, windowOpen: true,
    messages: [
      { id: 'm1', author: 'CUSTOMER', body: 'Quiero cotizar', createdAt: '2026-11-17T10:00:00Z' },
      { id: 'm2', author: 'BOT', body: 'Te paso con una persona', createdAt: '2026-11-17T10:01:00Z' },
    ],
    ratings: [{ id: 'r1', attendedBy: 'HUMAN', closedBy: 'IDLE', requestedAt: '2026-11-17T10:40:00Z', score: 2,
      ratedAt: '2026-11-17T10:41:00Z', comment: 'Tardaron' }],
  };
  let api: jasmine.SpyObj<WhatsAppApi>;

  beforeEach(() => {
    api = jasmine.createSpyObj<WhatsAppApi>('WhatsAppApi', ['state', 'conversations', 'detail', 'reply', 'action',
      'alerts', 'saveAlerts', 'testAlerts', 'attach']);
    api.alerts.and.returnValue(of({ prefs: { events: 'HANDOFF', email: false, whatsapp: false, whatsappPhone: null,
      quietFrom: null, quietTo: null }, template: 'xaska_aviso_atencion', sends: true }));
    api.state.and.returnValue(of({ receives: true, sends: true, ai: true }));
    api.conversations.and.returnValue(of([conversation]));
    api.detail.and.returnValue(of(detail));
    api.reply.and.returnValue(of(detail));
    api.attach.and.returnValue(of(detail));
    TestBed.configureTestingModule({
      imports: [PlatformWhatsAppComponent],
      providers: [provideRouter([]), { provide: WhatsAppApi, useValue: api }],
    });
  });

  it('lista las conversaciones, abre una y responde', () => {
    const fixture = TestBed.createComponent(PlatformWhatsAppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Con una persona');
    expect(el.textContent).toContain('Tienda Marta · Ibagué');
    // Decisión 375: si ya es cliente y cómo calificó la última atención.
    expect(el.textContent).toContain('Cliente');
    expect(el.textContent).toContain('★ 2');
    (el.querySelector('.wa-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.wa-msg').length).toBe(2);
    expect(el.textContent).toContain('Pasó a una persona: Quiere cotizar equipos');
    expect(el.querySelector('textarea')).not.toBeNull();
    (fixture.componentInstance as unknown as { draft: string }).draft = '  Hola Marta ';
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(api.reply).toHaveBeenCalledWith('c1', 'Hola Marta');
    fixture.destroy();
  });

  it('avisa cuando WhatsApp no está configurado', () => {
    api.state.and.returnValue(of({ receives: false, sends: false, ai: true }));
    const fixture = TestBed.createComponent(PlatformWhatsAppComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('WHATSAPP_');
    fixture.destroy();
  });

  it('opens the alerts panel and saves what to alert and where (decisión 391)', async () => {
    api.saveAlerts.and.callFake((prefs) => of({ prefs: { ...prefs, whatsappPhone: '573001234567' },
      template: 'xaska_aviso_atencion', sends: true }));
    const fixture = TestBed.createComponent(PlatformWhatsAppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const avisos = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Avisos'));
    avisos!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.textContent).toContain('Avisos de la línea');
    const all = el.querySelectorAll<HTMLInputElement>('input[type=radio]')[1];
    all.click();
    const whatsapp = Array.from(el.querySelectorAll('label')).find((l) => l.textContent?.includes('WhatsApp a mi celular'))
      ?.querySelector('input') as HTMLInputElement;
    whatsapp.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const phone = el.querySelector('input[inputmode=tel]') as HTMLInputElement;
    phone.value = '300 123 4567';
    phone.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const save = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Guardar avisos'));
    save!.click();
    expect(api.saveAlerts).toHaveBeenCalledWith(jasmine.objectContaining({ events: 'ALL', whatsapp: true,
      whatsappPhone: '300 123 4567' }));
    fixture.destroy();
  });

  it('attaches a PDF and sends it with what was written (decisión 392)', () => {
    const fixture = TestBed.createComponent(PlatformWhatsAppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.wa-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    const input = el.querySelector('input[type=file]') as HTMLInputElement;
    const pdf = new File(['%PDF-1.4'], 'Cotizacion.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Cotizacion.pdf');
    (fixture.componentInstance as unknown as { draft: string }).draft = 'Te envío la cotización';
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(api.attach).toHaveBeenCalledWith('c1', pdf, 'Te envío la cotización');
    expect(api.reply).not.toHaveBeenCalled();
    fixture.destroy();
  });
});
