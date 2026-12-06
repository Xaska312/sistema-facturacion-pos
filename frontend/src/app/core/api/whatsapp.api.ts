import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Aska con quien escribe a XASKA, por WhatsApp (decisión 362) o por el chat de xaska.co (364). */
export type WaStatus = 'BOT' | 'HUMAN' | 'CLOSED';

export type WaChannel = 'WHATSAPP' | 'WEB';

export interface WaConversation {
  id: string;
  channel: WaChannel;
  /** Nulo en el chat de xaska.co y en WhatsApp para quien usa nombre de usuario (decisión 368). */
  phone: string | null;
  /** Identificador de usuario de WhatsApp (BSUID), cuando llegó. */
  waUserId: string | null;
  profileName: string | null;
  status: WaStatus;
  lastInboundAt: string | null;
  leadName: string | null;
  leadBusiness: string | null;
  leadCity: string | null;
  leadNeed: string | null;
  /** El WhatsApp que dejó quien escribió por la web. */
  leadPhone: string | null;
  handoffReason: string | null;
  handoffAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessage: string | null;
  /** Si ya usa XASKA POS (CLIENT) o lo está conociendo (NEW); nulo si Aska aún no lo sabe (decisión 375). */
  customerKind: 'CLIENT' | 'NEW' | null;
  /** La última calificación (1 a 5); nula si no calificó o no se le ha pedido. */
  lastScore: number | null;
}

/** Calificación pedida al cerrar la conversación (decisión 375). */
export interface WaRating {
  id: string;
  attendedBy: 'BOT' | 'HUMAN';
  closedBy: 'IDLE' | 'BOT' | 'XASKA';
  requestedAt: string;
  score: number | null;
  ratedAt: string | null;
  comment: string | null;
}

export interface WaMessage {
  id: string;
  author: 'CUSTOMER' | 'BOT' | 'HUMAN';
  body: string;
  createdAt: string;
}

export interface WaDetail {
  conversation: WaConversation;
  windowOpen: boolean;
  messages: WaMessage[];
  ratings: WaRating[];
}

export interface WaState {
  receives: boolean;
  sends: boolean;
  ai: boolean;
}

/** De qué avisar (decisión 391): nada, solo lo que necesita a una persona, o también cada conversación nueva. */
export type WaAlertEvents = 'OFF' | 'HANDOFF' | 'ALL';

export interface WaAlertPrefs {
  events: WaAlertEvents;
  email: boolean;
  whatsapp: boolean;
  /** Solo números con el 57 adelante (573001234567). */
  whatsappPhone: string | null;
  /** Horas de silencio para el WhatsApp (0 a 23), o nulas. */
  quietFrom: number | null;
  quietTo: number | null;
}

export interface WaAlertsView {
  prefs: WaAlertPrefs;
  /** La plantilla de Meta con que salen los avisos por WhatsApp. */
  template: string;
  sends: boolean;
}

@Injectable({ providedIn: 'root' })
export class WhatsAppApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/platform/whatsapp';

  state(): Observable<WaState> {
    return this.http.get<WaState>(`${this.base}/state`);
  }

  conversations(status: WaStatus | null): Observable<WaConversation[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<WaConversation[]>(`${this.base}/conversations`, { params });
  }

  detail(id: string): Observable<WaDetail> {
    return this.http.get<WaDetail>(`${this.base}/conversations/${id}`);
  }

  reply(id: string, text: string): Observable<WaDetail> {
    return this.http.post<WaDetail>(`${this.base}/conversations/${id}/reply`, { text });
  }

  /** XASKA le escribe primero con la plantilla de seguimiento aprobada en Meta (decisión 371). */
  followUp(phone: string, name: string, business: string): Observable<WaDetail> {
    return this.http.post<WaDetail>(`${this.base}/follow-up`, { phone, name, business });
  }

  followUpTemplate(): Observable<{ name: string; language: string; text: string }> {
    return this.http.get<{ name: string; language: string; text: string }>(`${this.base}/follow-up/template`);
  }

  /** take: la toma una persona · bot: vuelve al asistente · close: terminada. */
  action(id: string, action: 'take' | 'bot' | 'close'): Observable<WaDetail> {
    return this.http.post<WaDetail>(`${this.base}/conversations/${id}/${action}`, {});
  }

  /** Los avisos de la línea de quien entra (decisión 391). */
  alerts(): Observable<WaAlertsView> {
    return this.http.get<WaAlertsView>(`${this.base}/alerts`);
  }

  saveAlerts(prefs: WaAlertPrefs): Observable<WaAlertsView> {
    return this.http.put<WaAlertsView>(`${this.base}/alerts`, prefs);
  }

  testAlerts(): Observable<{ channels: string[]; problems: string[] }> {
    return this.http.post<{ channels: string[]; problems: string[] }>(`${this.base}/alerts/test`, {});
  }

  /** Un archivo con un texto opcional, por WhatsApp y dentro de las 24 horas (decisión 392). */
  attach(id: string, file: File, caption: string): Observable<WaDetail> {
    const form = new FormData();
    form.append('file', file, file.name);
    if (caption.trim()) {
      form.append('caption', caption.trim());
    }
    return this.http.post<WaDetail>(`${this.base}/conversations/${id}/attachment`, form);
  }
}
