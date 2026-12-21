import { HttpClient, HttpResponse, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Category,
  ImportReport,
  PageResponse,
  PriceList,
  Product,
  ProductInput,
  ProductModel,
  ProductModelInput,
  ProductModelRow,
  ProductModelUpdate,
  SizeScale,
  SizeScaleInput,
  Tax,
  TaxType,
  Unit,
} from './api.models';
import { SILENT_CLIENT_ERRORS } from '../errors/error.interceptor';
import { PageQuery, pageParams } from './organization.api';

export interface ProductQuery extends PageQuery {
  search?: string | null;
  categoryId?: string | null;
  includeInactive?: boolean;
  /** Falso en la lista de productos: las tallas se ven en su modelo (fase 8d). */
  includeVariants?: boolean;
  /** Solo lo que vende esa sucursal (Vender, decisión 378). */
  branchId?: string | null;
}

export interface ProductModelQuery extends PageQuery {
  search?: string | null;
  /** Solo los de esa categoría (pestañas del POS). */
  categoryId?: string | null;
  includeInactive?: boolean;
  /** Solo lo que vende esa sucursal (Vender, decisión 378). */
  branchId?: string | null;
}

/** Catálogo: productos, categorías, unidades, impuestos, listas de precios e importación. */
/** Producto por crear desde una línea de la factura: con {@code sizes}, {@code sku} es el prefijo del modelo. */
export interface InvoiceNewProduct {
  lineNo: number;
  sku: string;
  name: string;
  category: string | null;
  unitCode: string | null;
  taxCode: string;
  cost: number;
  price: number;
  barcode: string | null;
  sizeScaleId: string | null;
  color: string | null;
  sizes: { size: string; quantity: number }[];
  /** Decisión 403: se compra en este empaque (PAQ, CJ…) con tantas unidades y se vende por unidad. */
  packageUnitCode?: string;
  packageFactor?: number;
}

export interface InvoiceCreatedLine {
  lineNo: number;
  products: { productId: string; sku: string; name: string; unitId: string; size: string | null;
    quantity: number | null }[];
}

/** Producto por revisar en "Revisar costos con IVA" (decisión 349). */
export interface CostReviewRow {
  productId: string;
  sku: string;
  name: string;
  taxRate: number;
  cost: number;
  costWithoutTax: number;
  salePrice: number;
  marginNow: number | null;
  marginFixed: number | null;
  soldLines: number;
  /** Tiene compras registradas: esas ya traían el costo sin IVA. */
  purchased: boolean;
  /** Margen de ahora muy bajo (menos del 5 %) que con el costo sin IVA queda normal. */
  suspicious: boolean;
}

/** Lista de precios para imprimir (decisión 383). */
export interface PriceBookPresentation {
  unit: string;
  factor: number;
  price: number;
  listPrice: number | null;
}

export interface PriceBookRow {
  category: string | null;
  sku: string;
  name: string;
  unit: string;
  barcode: string | null;
  price: number;
  listPrice: number | null;
  openPrice: boolean;
  presentations: PriceBookPresentation[];
}

export interface PriceBook {
  listName: string | null;
  rows: PriceBookRow[];
}

@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly http = inject(HttpClient);

  products(query: ProductQuery): Observable<PageResponse<Product>> {
    return this.http.get<PageResponse<Product>>('/api/v1/products', {
      params: pageParams(query, {
        search: query.search,
        categoryId: query.categoryId,
        includeInactive: query.includeInactive ? 'true' : null,
        includeVariants: query.includeVariants === false ? 'false' : null,
        branchId: query.branchId,
      }),
    });
  }

  // ---------------------------------------------------------------- tallas y colores (fase 8d)

  sizeScales(): Observable<SizeScale[]> {
    return this.http.get<SizeScale[]>('/api/v1/size-scales');
  }

  saveSizeScale(id: string | null, input: SizeScaleInput): Observable<SizeScale> {
    return id ? this.http.put<SizeScale>(`/api/v1/size-scales/${id}`, input)
      : this.http.post<SizeScale>('/api/v1/size-scales', input);
  }

  productModels(query: ProductModelQuery): Observable<PageResponse<ProductModelRow>> {
    return this.http.get<PageResponse<ProductModelRow>>('/api/v1/product-models', {
      params: pageParams(query, {
        search: query.search,
        categoryId: query.categoryId,
        includeInactive: query.includeInactive ? 'true' : null,
        branchId: query.branchId,
      }),
    });
  }

  productModel(id: string): Observable<ProductModel> {
    return this.http.get<ProductModel>(`/api/v1/product-models/${id}`);
  }

  createProductModel(input: ProductModelInput): Observable<ProductModel> {
    return this.http.post<ProductModel>('/api/v1/product-models', input);
  }

  updateProductModel(id: string, input: ProductModelUpdate): Observable<ProductModel> {
    return this.http.put<ProductModel>(`/api/v1/product-models/${id}`, input);
  }

  addVariants(id: string, sizes: string[], colors: string[]): Observable<ProductModel> {
    return this.http.post<ProductModel>(`/api/v1/product-models/${id}/variants`, { sizes, colors });
  }

  /** {@code barcode} o {@code active} nulos = no cambian. */
  updateVariant(modelId: string, productId: string, barcode: string | null, active: boolean | null)
    : Observable<ProductModel> {
    return this.http.put<ProductModel>(`/api/v1/product-models/${modelId}/variants/${productId}`, { barcode, active });
  }

  setProductModelActive(id: string, active: boolean): Observable<ProductModel> {
    return this.http.post<ProductModel>(`/api/v1/product-models/${id}/${active ? 'activate' : 'deactivate'}`, null);
  }

  /** Con {@code silent}, un 4xx (p. ej. un favorito que ya no existe) no muestra el toast global. */
  /** Agrega una presentación (paca ×12, caja ×24) sin tocar lo demás del producto (decisión 403). */
  addPresentation(productId: string, unitId: string, factor: number): Observable<Product> {
    return this.http.post<Product>(`/api/v1/products/${productId}/presentations`, { unitId, factor });
  }

  product(id: string, silent = false): Observable<Product> {
    return this.http.get<Product>(`/api/v1/products/${id}`, {
      context: new HttpContext().set(SILENT_CLIENT_ERRORS, silent),
    });
  }

  createProduct(input: ProductInput): Observable<Product> {
    return this.http.post<Product>('/api/v1/products', input);
  }

  updateProduct(id: string, input: ProductInput): Observable<Product> {
    return this.http.put<Product>(`/api/v1/products/${id}`, input);
  }

  setProductActive(id: string, active: boolean): Observable<Product> {
    return this.http.post<Product>(`/api/v1/products/${id}/${active ? 'activate' : 'deactivate'}`, null);
  }

  internalBarcode(): Observable<{ barcode: string }> {
    return this.http.post<{ barcode: string }>('/api/v1/barcodes/internal', null);
  }

  /** Plantilla de Excel (.xlsx) con las unidades e impuestos del negocio (fase 8f). */
  importTemplate(): Observable<HttpResponse<Blob>> {
    return this.http.get('/api/v1/products/import/template', { observe: 'response', responseType: 'blob' });
  }

  /** Todos los productos en el formato de la plantilla, con precios por lista y existencias (decisión 382). */
  exportProducts(): Observable<HttpResponse<Blob>> {
    return this.http.get('/api/v1/products/export', { observe: 'response', responseType: 'blob' });
  }

  /** Lista de precios para imprimir: por categoría, con presentaciones y otra lista opcional (decisión 383). */
  priceBook(priceListId: string | null, branchId: string | null): Observable<PriceBook> {
    let params = new HttpParams();
    if (priceListId) {
      params = params.set('priceListId', priceListId);
    }
    if (branchId) {
      params = params.set('branchId', branchId);
    }
    return this.http.get<PriceBook>('/api/v1/products/price-book', { params });
  }

  /** Productos con IVA y costo para revisar si el costo se escribió con IVA (decisión 349). */
  costReview(): Observable<CostReviewRow[]> {
    return this.http.get<CostReviewRow[]>('/api/v1/products/cost-review');
  }

  /** Le quita el IVA al costo de esos productos y al de sus ventas ya hechas (decisión 349). */
  removeCostTax(productIds: string[]): Observable<{ products: number; saleLines: number }> {
    return this.http.post<{ products: number; saleLines: number }>('/api/v1/products/cost-review/remove-tax', { productIds });
  }

  importProducts(file: File, dryRun: boolean): Observable<ImportReport> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ImportReport>('/api/v1/products/import', form, {
      params: new HttpParams().set('dryRun', dryRun),
    });
  }

  /** Crea de una vez lo que falta de la factura (decisión 301), simples o con tallas; todo o nada. */
  createFromInvoice(items: InvoiceNewProduct[]): Observable<{ lines: InvoiceCreatedLine[] }> {
    return this.http.post<{ lines: InvoiceCreatedLine[] }>('/api/v1/products/from-invoice', { items });
  }

  /** Decisión 314: oculto para siempre; el historial lo conserva. */
  deleteProduct(id: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/products/${id}`);
  }

  /** Decisión 314: solo si no tiene productos ni subcategorías. */
  deleteCategory(id: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/categories/${id}`);
  }

  categories(): Observable<Category[]> {
    return this.http.get<Category[]>('/api/v1/categories');
  }

  saveCategory(id: string | null, name: string, parentId: string | null): Observable<Category> {
    const body = { name, parentId };
    return id ? this.http.put<Category>(`/api/v1/categories/${id}`, body) : this.http.post<Category>('/api/v1/categories', body);
  }

  units(): Observable<Unit[]> {
    return this.http.get<Unit[]>('/api/v1/units');
  }

  createUnit(code: string, name: string, allowsDecimals: boolean): Observable<Unit> {
    return this.http.post<Unit>('/api/v1/units', { code, name, allowsDecimals });
  }

  updateUnit(id: string, name: string, allowsDecimals: boolean): Observable<Unit> {
    return this.http.put<Unit>(`/api/v1/units/${id}`, { name, allowsDecimals });
  }

  taxes(): Observable<Tax[]> {
    return this.http.get<Tax[]>('/api/v1/taxes');
  }

  /**
   * Asistente del impuesto al consumo (Fase 12b-5): deja "INC 8 %" activo y lo asigna a los productos de esas
   * categorías (y sus subcategorías).
   */
  applyConsumptionTax(categoryIds: string[]): Observable<ConsumptionTaxResult> {
    return this.http.post<ConsumptionTaxResult>('/api/v1/taxes/consumption', { categoryIds });
  }

  createTax(code: string, name: string, type: TaxType, rate: number): Observable<Tax> {
    return this.http.post<Tax>('/api/v1/taxes', { code, name, type, rate });
  }

  updateTax(id: string, name: string, rate: number): Observable<Tax> {
    return this.http.put<Tax>(`/api/v1/taxes/${id}`, { name, rate });
  }

  priceLists(): Observable<PriceList[]> {
    return this.http.get<PriceList[]>('/api/v1/price-lists');
  }

  createPriceList(code: string, name: string): Observable<PriceList> {
    return this.http.post<PriceList>('/api/v1/price-lists', { code, name });
  }

  renamePriceList(id: string, name: string): Observable<PriceList> {
    return this.http.put<PriceList>(`/api/v1/price-lists/${id}`, { name });
  }

  /** Activa o desactiva una categoría, unidad, impuesto o lista de precios. */
  setActive(resource: 'categories' | 'units' | 'taxes' | 'price-lists', id: string, active: boolean): Observable<unknown> {
    return this.http.post(`/api/v1/${resource}/${id}/${active ? 'activate' : 'deactivate'}`, null);
  }
}

export interface ConsumptionTaxResult {
  taxId: string;
  taxName: string;
  categories: number;
  products: number;
}
