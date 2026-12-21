import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AvailableOrder,
  DeliveryRoute,
  OrderDeliverPayment,
  OrderDeliverQuantity,
  PageResponse,
  RouteFilter,
  RouteInput,
  RouteRow,
} from './api.models';
import { PageQuery, pageParams } from './organization.api';

/** Rutas de entrega (decisión 401). */
@Injectable({ providedIn: 'root' })
export class RoutesApi {
  private readonly http = inject(HttpClient);

  list(query: PageQuery, filter: RouteFilter): Observable<PageResponse<RouteRow>> {
    return this.http.get<PageResponse<RouteRow>>('/api/v1/routes', { params: pageParams(query, { filter }) });
  }

  /** Pedidos abiertos que no van en otra ruta. */
  availableOrders(search: string | null): Observable<AvailableOrder[]> {
    const params: Record<string, string> = search ? { search } : {};
    return this.http.get<AvailableOrder[]>('/api/v1/routes/available-orders', { params });
  }

  get(id: string): Observable<DeliveryRoute> {
    return this.http.get<DeliveryRoute>(`/api/v1/routes/${id}`);
  }

  create(input: RouteInput): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>('/api/v1/routes', input);
  }

  update(id: string, input: RouteInput): Observable<DeliveryRoute> {
    return this.http.put<DeliveryRoute>(`/api/v1/routes/${id}`, input);
  }

  addOrders(id: string, orderIds: string[]): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>(`/api/v1/routes/${id}/orders`, { orderIds });
  }

  /** Todos los pedidos de la ruta en el nuevo orden. */
  reorder(id: string, orderIds: string[]): Observable<DeliveryRoute> {
    return this.http.put<DeliveryRoute>(`/api/v1/routes/${id}/orders`, { orderIds });
  }

  removeOrder(id: string, orderId: string): Observable<DeliveryRoute> {
    return this.http.delete<DeliveryRoute>(`/api/v1/routes/${id}/orders/${orderId}`);
  }

  /** Entrega de la parada como venta; la clave es la de la venta (reintentar no la duplica). */
  deliver(id: string, orderId: string, itemIds: string[], payments: OrderDeliverPayment[],
          quantities: OrderDeliverQuantity[], idempotencyKey: string): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>(`/api/v1/routes/${id}/orders/${orderId}/deliver`,
      { itemIds, payments, quantities }, { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) });
  }

  notDelivered(id: string, orderId: string, reason: string): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>(`/api/v1/routes/${id}/orders/${orderId}/not-delivered`, { reason });
  }

  unmark(id: string, orderId: string): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>(`/api/v1/routes/${id}/orders/${orderId}/unmark`, {});
  }

  close(id: string): Observable<DeliveryRoute> {
    return this.http.post<DeliveryRoute>(`/api/v1/routes/${id}/close`, {});
  }
}
