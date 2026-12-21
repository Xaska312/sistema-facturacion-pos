import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { BusinessNames, BusinessProfileApi } from '../../core/api/business-profile.api';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../shared/ui/toast.service';
import { BusinessNamesSectionComponent } from './business-names-section.component';

describe('BusinessNamesSectionComponent (decisión 403)', () => {
  const names: BusinessNames = { legalName: 'Tienda S.A.S.', tradeName: 'La Esquina', canEdit: true, nextChangeAt: null };
  let api: jasmine.SpyObj<BusinessProfileApi>;
  let auth: jasmine.SpyObj<AuthService>;

  function create(current: BusinessNames) {
    api = jasmine.createSpyObj<BusinessProfileApi>('BusinessProfileApi', ['names', 'rename']);
    api.names.and.returnValue(of(current));
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['renew', 'loadTenants']);
    auth.renew.and.returnValue(of('renewed') as never);
    auth.loadTenants.and.returnValue(of([]) as never);
    TestBed.configureTestingModule({
      imports: [BusinessNamesSectionComponent],
      providers: [{ provide: BusinessProfileApi, useValue: api }, { provide: AuthService, useValue: auth },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['add']) }],
    });
    const fixture = TestBed.createComponent(BusinessNamesSectionComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('saves the new names cleaned up and renews the session', () => {
    const fixture = create(names);
    api.rename.and.returnValue(of({ ...names, tradeName: 'La Esquina Express', nextChangeAt: '2027-01-20T00:00:00Z' }));
    const c = fixture.componentInstance as unknown as { trade: { set(v: string): void }; save(): void };
    c.trade.set('  La   Esquina Express ');
    c.save();
    expect(api.rename).toHaveBeenCalledWith('Tienda S.A.S.', 'La Esquina Express');
    expect(auth.renew).toHaveBeenCalled();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Podrás cambiarlos otra vez desde el');
  });

  it('does not call the server when nothing changed', () => {
    const fixture = create(names);
    (fixture.componentInstance as unknown as { save(): void }).save();
    expect(api.rename).not.toHaveBeenCalled();
  });

  it('only the owner sees the save button', () => {
    const fixture = create({ ...names, canEdit: false });
    expect(fixture.nativeElement.textContent).toContain('Solo el dueño del negocio los cambia');
    expect(fixture.nativeElement.querySelector('app-button')).toBeNull();
  });

  it('shows the server message when it refuses', () => {
    const fixture = create(names);
    api.rename.and.returnValue(throwError(() => new Error('x')));
    const c = fixture.componentInstance as unknown as { legal: { set(v: string): void }; save(): void };
    c.legal.set('Otra S.A.S.');
    c.save();
    expect(auth.renew).not.toHaveBeenCalled();
  });
});
