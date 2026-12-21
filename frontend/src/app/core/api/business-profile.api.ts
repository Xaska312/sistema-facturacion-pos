import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { BusinessModule } from '../../shared/business-types';
import { BusinessType } from './api.models';

/** Tipo de negocio y módulos encendidos (Fase 12a, decisión 267). */
export interface BusinessProfile {
  businessType: BusinessType;
  modules: BusinessModule[];
  /** Solo el dueño los cambia. */
  canEdit: boolean;
  /** Módulos que incluye su plan con los extras (decisión 288); sin el dato, todos. */
  allowedModules?: BusinessModule[];
  planName?: string | null;
}

/** Nombre comercial y razón social (decisión 403). */
export interface BusinessNames {
  legalName: string;
  tradeName: string;
  /** Solo el dueño los cambia. */
  canEdit: boolean;
  /** Desde cuándo se pueden volver a cambiar (una vez cada 30 días); null si ya se puede. */
  nextChangeAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class BusinessProfileApi {
  private readonly http = inject(HttpClient);

  get(): Observable<BusinessProfile> {
    return this.http.get<BusinessProfile>('/api/v1/business-profile');
  }

  names(): Observable<BusinessNames> {
    return this.http.get<BusinessNames>('/api/v1/business-profile/names');
  }

  /** Después de guardar se renueva la sesión: el nombre del negocio viaja en ella. */
  rename(legalName: string, tradeName: string): Observable<BusinessNames> {
    return this.http.put<BusinessNames>('/api/v1/business-profile/names', { legalName, tradeName });
  }

  /** Después de guardar hay que renovar la sesión: los permisos de los módulos viajan en el token. */
  change(businessType: BusinessType, modules: readonly BusinessModule[]): Observable<BusinessProfile> {
    return this.http.put<BusinessProfile>('/api/v1/business-profile', { businessType, modules });
  }
}
