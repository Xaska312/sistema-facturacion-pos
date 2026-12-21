# API (v1)

Base: `/api/v1`. Errores en `application/problem+json` (RFC 9457). **Dinero en pesos enteros** (Fase 7-6b): el total de cada línea de venta se redondea al peso; pagos, base de apertura, conteo y movimientos de caja con centavos → 400. Swagger UI en `/swagger-ui.html` con `OPENAPI_ENABLED=true`.

## Autenticación (plataforma)
| Método | Ruta | Token | Descripción |
|---|---|---|---|
| POST | `/auth/register` | — | Crea la cuenta. `{email, password, fullName, phone?, acceptTerms}` → 201 (`acceptTerms` debe ser `true`: acepta los Términos y la Política de datos; si no, 400). Guarda la prueba (versiones, fecha, IP) y envía el correo "Confirma tu correo" |
| POST | `/auth/login` | — | `{email, password}` → token de plataforma + cookie `pos_refresh` + `tenants[]`. 401 credenciales, 423 bloqueado |
| POST | `/auth/select-tenant` | cualquiera | `{tenantId}` → token de negocio + cookie. 403 sin membresía/negocio inactivo |
| POST | `/auth/refresh` | cookie | Rota la cookie y devuelve nuevo access token. 401 si expiró o fue reutilizada. Un token rotado hace menos de 30 s responde 401 sin cerrar las demás sesiones (otra pestaña); pasado ese margen se trata como robo |
| POST | `/auth/logout` | cookie | Revoca la cookie. 204 |
| POST | `/auth/sessions/revoke-others` | cualquiera + cookie | "Cerrar sesión en los otros equipos" (decisión 343): revoca los demás refresh tokens de la cuenta y deja el de la cookie → `{closed}`. 401 sin cookie, si es de otra cuenta o ya no sirve. Evento `OTHER_SESSIONS_REVOKED` |
| GET | `/auth/me` | cualquiera | Usuario, `tenantId` y permisos del token |
| GET | `/auth/legal` | cualquiera | `{accepted, termsVersion, privacyVersion}`: si ya aceptó los textos vigentes (si no, la app muestra "Aceptar términos") |
| POST | `/auth/legal/accept` | cualquiera | Acepta las versiones vigentes y guarda la prueba → `{accepted: true, …}` |
| POST | `/auth/verify-email` | — | `{token}` del enlace del correo → 204. 422 si no existe, venció (24 h) o ya se usó |
| POST | `/auth/verify-email/resend` | cualquiera | Reenvía el correo (el enlace anterior deja de servir) → 204; nada si ya está confirmado. 429 si se pidió hace menos de un minuto |
| POST | `/auth/password-reset/request` | — | `{email}` → 204 **siempre** (no revela si la cuenta existe). Si existe, envía el enlace (vence en 1 h; máx. uno por minuto) |
| POST | `/auth/password-reset/confirm` | — | `{token, password}` → 204. Cambia la contraseña, desbloquea la cuenta, da el correo por confirmado, **cierra todas las sesiones** y avisa por correo. 422 enlace inválido/vencido/usado, 400 contraseña débil |

Respuesta de sesión:
```json
{ "accessToken": "...", "tokenType": "Bearer", "expiresIn": 900,
  "user": {"id": "...", "email": "...", "fullName": "...", "platformAdmin": false, "emailVerified": true},
  "tenantId": null, "permissions": [], "tenants": [ ... ] }
```

## Negocios (plataforma)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/tenants` | Negocios donde soy miembro activo o dueño |
| POST | `/tenants` | `{slug, legalName, tradeName, businessType}` → 201. `businessType`: `RETAIL` (Comercio) o `SERVICES` (Servicios); `RESTAURANT` y `PHARMACY` → 422 ("Pronto", solo la consola de plataforma). El negocio nace con los módulos de su tipo (Fase 12a). **403 `code: EMAIL_NOT_VERIFIED`** si el dueño no ha confirmado su correo, 409 slug repetido, 503 falló el aprovisionamiento |
| POST | `/tenants/{id}/retry-provisioning` | Solo el dueño y solo si está `FAILED` (409 si no; 404 si no es suyo) |

## Invitaciones (lado del invitado)
El token viaja en el cuerpo, nunca en la URL de la API.
| Método | Ruta | Token | Descripción |
|---|---|---|---|
| POST | `/invitations/preview` | — (público) | `{token}` → `{tenantName, email, invitedByName, status, expired, expiresAt}`. 404 si no existe |
| POST | `/invitations/accept` | cualquiera | `{token}` → `{tenantId, tenantName}`. 403 si el correo de la sesión no coincide, 409 usada/revocada o ya miembro, 422 vencida. Aceptar **no** confirma el correo (el token también lo tiene quien invita) |

## Catálogo DIVIPOLA (cualquier sesión)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/locations/departments` | 33 departamentos |
| GET | `/locations/departments/{code}/cities` | Municipios del departamento |
| GET | `/locations/cities/{code}` | Municipio (404 si no existe) |

## Negocio (requiere token con `tid`; sin él → 403)
### Sucursales y cajas
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/branches?page=0&size=20&sort=code,asc` | `branches:read` | Sucursales paginadas |
| GET | `/branches/{id}` | `branches:read` | Detalle |
| POST | `/branches` | `branches:manage` | `{code, name, address?, cityCode?, phone?}` → 201. `cityCode` debe existir en DIVIPOLA (422) |
| POST | `/branches/setup` | `branches:manage` | Decisión 378, asistente: `{code, name, address?, cityCode?, phone?, registerName?, zoneName?, tables (0–60), menuCategoryIds[], sellsAll, saleCategoryIds[]}` → 201 `{branch, cashRegisterId, zoneId, tables, menuId, notes[]}`. Crea la sucursal, su caja (`CAJA-1`, compartida) si viene `registerName`, la zona (por defecto "Salón") con mesas 1..N si `tables` > 0 (422 sin `module:tables`), la carta con `menuCategoryIds` (solo con `plan:zone-registers` y caja; si no, una nota) y lo que vende. Todo o nada; 409 código repetido |
| GET | `/branches/{id}/sale-categories` | `products:read` | Decisión 378: `{branchId, sellsAll, categoryIds, allowedIds}`. `allowedIds` = elegidas con sus subcategorías, o null si vende todo (también si se borraron todas sus categorías) |
| PUT | `/branches/{id}/sale-categories` | `branches:manage` | `{sellsAll, categoryIds[]}`. 422 si `sellsAll` es falso sin categorías o alguna no existe |
| PUT | `/branches/{id}` | `branches:manage` | `{name, address?, cityCode?, phone?}` (el código no cambia) |
| POST | `/branches/{id}/deactivate` · `/activate` | `branches:manage` | 422 si es la última sucursal activa |
| GET | `/cash-registers?branchId=&page=&size=` | `branches:read` | Cajas (filtro opcional por sucursal) |
| GET | `/cash-registers/{id}` | `branches:read` | Detalle |
| POST | `/cash-registers` | `cash-registers:manage` | `{branchId, code, name}` → 201. 409 código repetido en la sucursal, 422 sucursal inexistente o inactiva |
| PUT | `/cash-registers/{id}` | `cash-registers:manage` | `{name}` |
| POST | `/cash-registers/{id}/deactivate` · `/activate` | `cash-registers:manage` | |

### Tipo de negocio y módulos (Fase 12a, decisión 267)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/business-profile` | cualquier miembro | `{businessType, modules: ["CREDIT","ORDERS","QUOTES","VARIANTS","SCALE"], canEdit}`; `canEdit` solo para el dueño |
| PUT | `/business-profile` | solo el dueño (403 si no) | `{businessType, modules}` → mismo cuerpo. Tipo `RETAIL`/`SERVICES` o el que ya tiene (422 si es otro "Pronto"). No borra datos. Auditoría `BUSINESS_PROFILE_CHANGED` y evento `TENANT_PROFILE_CHANGED`. La app renueva la sesión después |
| GET | `/business-profile/names` | cualquier miembro | `{legalName, tradeName, canEdit, nextChangeAt}` (decisión 403); `nextChangeAt` nulo si ya se pueden cambiar |
| PUT | `/business-profile/names` | solo el dueño (403 si no) | `{legalName, tradeName}` → mismo cuerpo. Una vez cada 30 días (422 con la fecha). Auditoría `BUSINESS_RENAMED` y evento `TENANT_RENAMED`. La app renueva la sesión |

Módulos en el token: los permisos de un módulo apagado (`credit:*`, `orders:*`, `quotes:*`) no van en `perms`, y cada módulo encendido agrega `module:credit`, `module:orders`, `module:quotes`, `module:variants` o `module:scale`. Vender a fiado exige `module:credit` (422 sin él); crear escalas de tallas, modelos o tallas exige `module:variants`; cambiar la báscula (ajustes y PLU) exige `module:scale`.

### Adiciones (Fase 12b-1, decisión 268; requieren `module:modifiers`)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/modifier-groups` | `products:read` | Grupos con opciones (`id, name, priceDelta, maxQuantity, active`) y a qué `products` y `categories` se aplican |
| GET | `/modifier-groups/pos` | `products:read` | `{groups: [activos con opciones activas], products: {productId: [groupId…]}}` (por producto, los suyos y los de su categoría; obligatorios primero) |
| POST / PUT | `/modifier-groups[/{id}]` | `modifiers:manage` | `{name, minSelect, maxSelect, active, options: [{id?, name, priceDelta, maxQuantity, active}], productIds, categoryIds}`. `minSelect` > 0 = obligatorio; `maxSelect` (1–20) cuenta unidades; `priceDelta` en pesos enteros (puede ser 0 o negativo); `maxQuantity` 1–10. Las opciones sin `id` se crean y las que no vienen se borran. 409 nombre repetido. Auditoría `MODIFIER_GROUP_CREATED/UPDATED` |
| GET | `/reports/modifiers?from&to&branchId&sellerId` | `reports:read` | Adiciones más vendidas: `{groupName, optionName, units, amount}` |

En `POST /sales` cada ítem acepta `modifiers: [{optionId, quantity}]` y `note` (máx. 140). `unitPrice` sigue siendo el precio del producto sin adiciones; el servidor suma las adiciones (nunca baja de 0) y valida grupos obligatorios y topes (422). Con el módulo apagado, enviar adiciones da 422. La venta devuelve en cada ítem `note` y `modifiers: [{groupName, optionName, quantity, unitPrice}]`; `unitPrice` del ítem ya incluye las adiciones.

### Mesas y cuentas abiertas (Fase 12b-2, decisión 269; requieren `module:tables`)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/dining/floor?branchId` | `tables:operate` | `{branchId, branches, zones: [{id, name, tables: [{id, name, seats, tab}]}], others}`: zonas y mesas activas con su cuenta abierta (`TabSummary`: `id, number, kind, label, tableId, openedAt, guests, customerName, total, items, openedByName`) y en `others` las de para llevar y domicilio. Sin `branchId`, la primera sucursal que atiende el usuario |
| GET | `/dining/zones?branchId` | `tables:operate` | Zonas con todas sus mesas (también inactivas) |
| POST / PUT | `/dining/zones[/{id}]` | `tables:manage` | `{branchId, name}` / `{name, position, active}`. Nombre único en la sucursal (409). No se desactiva con cuentas abiertas (409) |
| POST / PUT | `/dining/tables[/{id}]` | `tables:manage` | `{zoneId, name, seats?}` / `{zoneId, name, seats, position, active}`. Nombre único en la sucursal |
| DELETE | `/dining/tables/{id}` | `tables:manage` | Quita la mesa (decisión 370): `{removal: DELETED}` si nunca tuvo cuentas, `{removal: HIDDEN}` si ya tuvo (se esconde y libera el nombre); con cuenta abierta → 409 |
| POST | `/tabs` | `tables:operate` | `{kind: TABLE\|TAKEAWAY\|DELIVERY\|NAMED, tableId?, branchId?, guests?, customerName?, phone?, address?, notes?}` → 201 `TabView`. Mesa con cuenta abierta → 409; domicilio sin dirección o cuenta sin mesa (`NAMED`, decisión 369) sin nombre → 422 |
| GET / PUT | `/tabs/{id}` | `tables:operate` | `TabView`: `{id, number, kind, status (OPEN, CHARGED, CANCELLED, MERGED), label, branchId, tableId, tableName, zoneName, guests, customerName, phone, address, notes, openedAt, openedByName, closedAt, saleId, total, items}`; cada ítem con `unitPrice` (con adiciones, al pedir), `basePrice`, `openPrice`, `note`, `modifiers`, `addedByName`, `sentAt`, `ticketNumber`, `stationName`, `voided`, `voidReason`; y `tickets: [{id, number, stationName, sentAt, printCount, items}]` (Fase 12b-3). PUT cambia `{guests, customerName, phone, address, notes}` |
| POST | `/tabs/{id}/items` | `tables:operate` | `{items: [{productId, unitId?, quantity, unitPrice? (solo precio libre), modifiers?, note?}], send?}` (máx. 50 por vez, 200 por cuenta). Adiciones validadas como en la venta. `send: true` (Fase 12b-3) además los envía a cocina: necesita `kitchen:send` y `module:kitchen` (si no, 403/422) |
| POST | `/tabs/{id}/send` | `tables:operate` + `kitchen:send` | Envía a cocina lo que la cuenta tiene sin enviar (Fase 12b-3); sin nada pendiente → 422 |
| POST | `/tabs/{id}/items/{itemId}/void` | `tables:operate` | `{reason}`: queda tachado. Lo que ya salió a cocina (`sentAt`, Fase 12b-3) necesita `tables:void` |
| POST | `/tabs/{id}/move` · `/merge` | `tables:operate` | `{tableId}` (mesa libre de la sucursal) · `{fromTabId}` (sus productos pasan a esta; la otra queda `MERGED`) |
| POST | `/tabs/{id}/cancel` | `tables:operate` (+ `tables:void` si tiene productos) | `{reason}` |
| POST | `/tabs/{id}/charge` | `tables:operate` + `sales:create` | `Idempotency-Key` obligatoria. `{customerId?, payments, expectedTotal, items?, tip?}` → 201 con la venta (como `POST /sales`; precio vigente, adiciones, nota y `notes` = nombre de la cuenta). Sin `items` cobra todo lo pendiente; con `items: [{itemId, quantity}]` solo esa parte (Fase 12b-5; una cantidad menor parte la línea) y la cuenta sigue abierta hasta cobrar todo. `tip: {amount, paymentMethodId, suggestedPercent?}`: propina voluntaria aparte de la venta (sin impuestos), pagada con uno de los medios de los pagos, que cubren total + propina (422 si ningún pago de ese medio la alcanza; no se paga con fiado). Caja abierta de la misma sucursal (422). Ya cobrada → 409; repetir con la misma clave devuelve la misma venta Cartas por piso (decisión 294): cada línea va a la caja de su carta (si no, a la de la zona; si no, a la de quien cobra); si son dos cajas o más se registra una venta por caja con el pago repartido en proporción, y la propina y el cambio en la de quien cobra. La respuesta es la venta principal con `splitLabel` y `together` (todas las partes, en orden); `GET /sales/{id}` de cualquier parte trae lo mismo. Caja de una carta cerrada → 422 |

Lo ya cobrado (`saleId` en la línea) no se quita (409) y una cuenta con partes cobradas no se cancela (409); `TabView` trae `chargedTotal` y `saleIds`, y `total` es lo que falta por cobrar. La venta trae `tip: {amount, methodName, voided}`; anularla devuelve la propina en efectivo (`TIP_VOID`).

### Propinas e impuesto al consumo (Fase 12b-5, decisión 272)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/tips?branchId&from&to` | `tips:manage` | `{branchId, branches, from, to, collected, count, byMethod: [{methodName, amount, count}], pending, people: [{memberId, name}], payouts}`. Periodo máx. 31 días (por defecto, el mes en curso). `pending` = todo lo recogido en la sucursal menos lo repartido (mínimo 0); `overpaid` = lo repartido de más porque después se anuló una venta con propina ya repartida (decisión 277) |
| POST | `/tips/payouts` | `tips:manage` | `{branchId?, from, to, amount, memberIds, fromCash, notes?}` → 201. Partes iguales en pesos enteros (los que sobran, a los primeros). Más de lo pendiente → 422. `fromCash` sale de la caja abierta de quien reparte (`TIP_PAYOUT`). Inmutable; queda `TIP_PAYOUT_CREATED` |
| POST | `/taxes/consumption` | `settings:manage` + `products:manage` | `{categoryIds}` → `{taxId, taxName, categories, products}`: deja "INC 8 %" activo (lo crea si falta) y lo asigna a los productos de esas categorías y sus subcategorías. Queda `CONSUMPTION_TAX_APPLIED` |

Ajustes: `tipPercent` (0 a 20, por defecto 10) en `GET/PUT /settings` y en `GET /sales/config`. Caja: tipos `TIP`, `TIP_VOID`, `TIP_PAYOUT`; el informe trae `cash.tips` y `cash.tipPayouts`.

Todas las acciones de cuentas, zonas y mesas quedan en la auditoría (`TAB_*`, `DINING_ZONE_*`, `DINING_TABLE_*`).

### Cocina y comandas (Fase 12b-3, decisión 270; requieren `module:kitchen`, que necesita Mesas)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/kitchen/stations` | `kitchen:send` o `kitchen:manage` | `[{id, name, main, position, active, categories: [{id, name}], products: [{id, name}]}]`, la principal primero |
| POST / PUT | `/kitchen/stations[/{id}]` | `kitchen:manage` | `{name, main?, active?, position?, categoryIds?, productIds?}`. Nombre único (409); máx. 10 estaciones. Una categoría o un producto van a una sola estación (si estaban en otra, pasan a esta). La principal no se desactiva ni se desmarca: se marca otra como principal (422) |
| GET | `/kitchen/tickets?branchId&stationId&pending` | `kitchen:send` | Comandas de las últimas 12 h, la más nueva primero (máx. 80). `pending=true`: las no impresas de las últimas 2 h, la más vieja primero (impresora automática). `TicketView`: `{id, number, branchId, tabId, tabLabel, kind, guests, notes, stationId, stationName, sentAt, sentByName, status, printCount, items: [{id, name, quantity, note, voided, modifiers: [{groupName, name, quantity, highlight}]}]}`; `highlight`: elección de un grupo obligatorio de una sola opción (el término) |
| GET | `/kitchen/tickets/{id}` | `kitchen:send` | Una comanda |
| POST | `/kitchen/tickets/{id}/print` | `kitchen:send` | `{auto?}`: registra una impresión y devuelve la comanda. `auto: true` la reclama la impresora automática (409 si otro equipo ya la imprimió); a mano siempre, y si ya estaba impresa queda `KITCHEN_TICKET_REPRINTED` en la auditoría |

| GET | `/kitchen/board?branchId&stationId` | `kitchen:view` | Pantalla de cocina (Fase 12b-4): comandas por entregar (Nuevas, Preparando y Listas), la más vieja primero (máx. 100) |
| POST | `/kitchen/tickets/{id}/status` | `kitchen:view` o `kitchen:send` | `{status: NEW\|PREPARING\|READY\|DELIVERED}`. La cocina mueve un paso adelante (o Nueva → Lista) y uno atrás; con solo `kitchen:send` se marca Entregada lo que está Listo (403 si no). Salto no permitido → 422; aviso de anulación → 409. Queda `KITCHEN_TICKET_STATUS` |
| POST | `/kitchen/tickets/{id}/items/{itemId}/prepared` | `kitchen:view` | `{prepared: boolean}` (decisión 400). Marca o desmarca un producto de la comanda como listo. El primero pasa la comanda de Nueva a Preparando; con todos (sin los anulados) queda Lista y avisa a quien la envió; desmarcar uno de una Lista la devuelve a Preparando. Devuelve la comanda con `items[].prepared`. Producto de otra comanda → 404; anulado o comanda entregada → 422; aviso de anulación → 409. En `GET /tabs/{id}` cada línea trae `preparedAt` |
| GET | `/dining/events` | `tables:operate` o `kitchen:view` (+ `module:tables`) | Avisos en tiempo real (Server-Sent Events, Fase 12b-4). Primero `READY`; luego `TAB_CHANGED`, `TICKET_SENT`, `TICKET_STATUS`, `ITEM_VOIDED` con `{type, branchId, tabId, ticketId, number, stationId, label, status, userId}` (en `TICKET_STATUS` a `READY`, `userId` es quien envió la comanda). Solo del negocio del token y de las sucursales que atiende el usuario; comentario cada 25 s; se cierra a los 10 min (el cliente se reconecta con el token renovado). Se pide con `fetch` y `Authorization: Bearer`; `?client=` (8 a 64 letras, números o guiones) identifica la pestaña: su conexión nueva reemplaza en silencio a la anterior. Máximo 10 conexiones abiertas por persona y negocio: la que sobra cierra la más vieja, que antes recibe `REPLACED` y no debe reconectarse sola (decisiones 277 y 291). Límite propio de 30 conexiones por minuto (`RATE_LIMIT_EVENTS`), aparte del general |

Desde la 12b-4, `TicketView` trae además `sentById, type (ORDER\|VOID), voidOfNumber, preparingAt, readyAt`; `TicketSummary` trae `status`; y `TabSummary` del salón trae `ready` (comandas listas por llevar). Anular un producto ya enviado crea un aviso `VOID` (sale en `pending=true` para la impresora, no en la pantalla).

Enviar deja `KITCHEN_SENT` (cuenta, comandas y productos); las estaciones, `KITCHEN_STATION_CREATED/UPDATED`. Cada producto va a la estación que tenga él mismo, si no a la de su categoría y si no a la principal ("Cocina", que viene creada).

### Ajustes del negocio
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/settings` | `settings:read` | `{allowNegativeStock, pricesIncludeTax, timezone, currency, receiptHeader, receiptFooter, maxDiscountPercent, cashCloseEmail, quoteValidityDays, quoteTerms, tipPercent, expiryAlertMonths, creditReminder, costsIncludeTax, dayStartHour, categoryPanel}` |
| PUT | `/settings` | `settings:manage` | Mismo cuerpo. Sin dato se conservan `receiptHeader`, `cashCloseEmail`, `quoteValidityDays`, `quoteTerms`, `tipPercent`, `expiryAlertMonths`, `creditReminder`, `costsIncludeTax`, `dayStartHour` y `categoryPanel`. `categoryPanel` (decisión 402, por defecto `true`; también en `GET /sales/config`): categorías de Vender y Mesas con el botón "Todas las categorías"; `false` = la fila deslizable de antes. `costsIncludeTax` (decisión 348, por defecto `true`): los costos se escriben con IVA y la app se lo quita; el costo guardado siempre es sin IVA. `creditReminder` (decisión 344): mensaje del recordatorio de fiado por WhatsApp con `{cliente}`, `{saldo}`, `{negocio}`, `{desde}` y `{dias}`, hasta 500 caracteres (422); vacío = el mensaje de siempre. `receiptHeader` (decisión 331): encabezado libre de los documentos, un dato por renglón (se guardan sin espacios sobrantes ni renglones vacíos), hasta 500 caracteres y 8 renglones (422). 422 zona horaria inválida o moneda distinta de COP; 400 descuento fuera de 0–100 |

### Usuarios, roles e invitaciones
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/roles` | `roles:manage` o `members:read` | Roles con permisos y cantidad de usuarios |
| GET | `/permissions` | `roles:manage` o `members:read` | Catálogo de permisos (22) |
| POST | `/roles` | `roles:manage` | `{code, name, description?, permissions[]}` → 201. 409 código repetido, 422 permiso desconocido |
| PUT | `/roles/{id}` | `roles:manage` | `{name, description?, permissions[]}`. OWNER no se modifica (422) |
| DELETE | `/roles/{id}` | `roles:manage` | 204. 422 rol de sistema, 409 rol asignado |
| GET | `/members?search=&page=&size=` | `members:read` | Miembros con correo, roles, sucursales y marca `owner` |
| GET | `/members/{id}` | `members:read` | Detalle |
| PUT | `/members/{id}` | `members:manage` | `{roleIds[], branchIds[], defaultBranchId?}` |
| POST | `/members/{id}/deactivate` · `/activate` | `members:manage` | Desactivar revoca sus sesiones en el negocio, y su token de acceso deja de servir de inmediato: toda petición responde 401 "Tu acceso a este negocio fue desactivado" (decisión 277); también se cierran sus avisos en tiempo real |
| GET | `/members/invitations?pending=true` | `members:read` | Invitaciones (pendientes por defecto) |
| POST | `/members/invitations` | `members:manage` | `{email, roleIds[], branchIds[]}` → 201 `{invitation, token}`. Envía el correo de invitación; el token también se entrega **una sola vez** para compartir el enlace `<origen>/invitacion/<token>`. 409 si ya hay una pendiente o ya es miembro activo |
| POST | `/members/invitations/{id}/resend` | `members:manage` | → 200 `{invitation, token}`: revoca la invitación y crea otra igual (mismos roles y sucursales, 7 días más) con enlace nuevo, y la envía por correo. 409 si no está pendiente, **429** si se envió hace menos de un minuto. Auditoría `INVITATION_RESENT` |
| POST | `/members/invitations/{id}/revoke` | `members:manage` | 409 si no está pendiente |

Máximo **50 invitaciones** (nuevas o reenviadas) por negocio cada 24 horas: después, 429. Volver a invitar a un miembro desactivado exige poder gestionarlo (403 si tiene permisos que quien invita no tiene).

**Reglas anti-escalada** (403): nadie otorga, quita ni edita permisos que no tiene; el rol OWNER no se asigna;
el propietario no se modifica; nadie se modifica a sí mismo (422).

Paginación: `{ content, page, size, totalElements, totalPages }`.

## Permisos sembrados
`settings:read|manage`, `branches:read|manage`, `cash-registers:manage`, `members:read|manage`, `roles:manage`,
`products:read|manage`, `parties:read|manage`, `inventory:read|adjust|transfer`, `cash:operate|read|audit`,
`sales:create|read|void|discount|open-price`, `credit:read|collect|manage`, `reports:read`, `audit:read` (Fase 7-2: OWNER, ADMIN y ACCOUNTANT).
Roles: OWNER y ADMIN (todos), CASHIER, SELLER, WAREHOUSE, ACCOUNTANT (ver `db/tenant/V2__seed_access_and_organization.sql`).

## Catálogo (Fase 3)
Leer: `products:read`. Modificar: `products:manage`.
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/products?search=&categoryId=&includeInactive=&branchId=&page=&size=&sort=name,asc` | Busca por nombre, SKU o código exacto. Con `branchId` (Vender, decisión 378), solo lo que vende esa sucursal |
| GET | `/products/{id}` | Producto con presentaciones, códigos y precios por lista |
| POST | `/products` · PUT `/products/{id}` | Cuerpo completo (abajo). 409 SKU o código repetido; 422 referencias inválidas. Decisión 334: el costo se puede cambiar aunque el producto ya tenga movimientos (`costLocked`); el promedio sigue desde el nuevo y queda un movimiento `COST_CHANGE` en el kardex de cada sede con saldo. Con movimientos, la unidad base no cambia (422) |
| POST | `/products/{id}/presentations` | Decisión 403 (`products:manage`): `{unitId, factor > 1}` agrega una presentación sin tocar lo demás → el producto. Mismo factor: no cambia nada; otra presentación con esa unidad o la unidad base: 422 |
| POST | `/products/{id}/activate` · `/deactivate` | |
| DELETE | `/products/{id}` | Decisión 314: el producto queda oculto para siempre (fuera de listas, búsquedas, ventas y lecturas); su SKU pasa a `SKU~xxxxxxxx` y sus códigos de barras quedan libres. Las ventas, compras y reportes lo conservan. 204. Las tallas se eliminan desde su modelo |
| DELETE | `/categories/{id}` | Decisión 314: solo si no tiene productos (los eliminados la sueltan), subcategorías ni modelos activos (422); quita sus asignaciones a cartas, estaciones de cocina y adiciones. 204 |
| GET | `/products/lookup?code=&priceListId=&branchId=` | Código de barras o SKU → `{productId, sku, name, unitId, unitCode, factor, price, fromList, taxType, taxRate, trackInventory}`. 404 si no existe, 422 si está inactivo o si la sucursal `branchId` no lo vende (decisión 378) |
| POST | `/barcodes/internal` | `{barcode}` EAN-13 interno libre (prefijo 29) |
| POST | `/products/import?dryRun=true` (multipart `file`: plantilla de Excel `.xlsx` o CSV) | Reporte `{totalRows, toCreate, toUpdate, newCategories, errors[{row, message}], applied, newPriceLists}`. Columnas `precio_<lista>` (decisión 381): precio de esa lista para la unidad base; la lista se crea si no existe (`newPriceLists`), una celda vacía no lo cambia, `precio_general` o una lista inactiva dan 422. Con `dryRun=false` importa solo si no hay errores. Con la columna `costo`, también cambia el costo de los productos con movimientos (decisión 334, `COST_CHANGE` "por importación"); sin ella, se conserva. El Excel se reconoce por el contenido (zip) y se lee su primera hoja |
| POST | `/products/from-invoice` | Decisión 301 (`products:manage` y `purchases:receive`): crea de una vez lo que falta de la factura. `{items: [{lineNo, sku (o prefijo del modelo), name, category?, unitCode (simples), taxCode, cost, price, barcode?, sizeScaleId?, color?, sizes?: [{size, quantity}], packageUnitCode?, packageFactor?}] (1–200)}`; con `packageUnitCode` y `packageFactor` > 1 (decisión 403) el producto simple queda por su unidad con esa presentación, y el código de barras va en la presentación; con `sizes` crea (o completa, si ya existe el prefijo) un modelo con tallas (requiere `module:variants`). Todo o nada; la categoría se crea si no existe → `{lines: [{lineNo, products: [{productId, sku, name, unitId, size, quantity}]}]}`. 422 con el nombre de la línea que falló |
| GET | `/products/import/template` | Plantilla `plantilla-productos.xlsx`: hoja *Productos* (encabezados, 2 ejemplos, listas de unidad, impuesto y sí/no con los códigos activos del negocio) e *Instrucciones* (`products:manage`) |
| GET | `/products/export` | `productos.xlsx` (decisión 382): los productos activos en el formato de la plantilla, más una columna `precio_<lista>` por lista activa y la existencia por sede (solo para consultar; la importación la ignora). El costo sale con IVA si el negocio escribe los costos con IVA. Auditoría `PRODUCTS_EXPORTED` (`products:manage`) |
| GET | `/products/price-book?priceListId=&branchId=` | Lista de precios para imprimir (decisión 383): `{listName, rows[{category, sku, name, unit, barcode, price, listPrice, openPrice, presentations[{unit, factor, price, listPrice}]}]}`, productos activos por categoría y nombre, sin costos. `priceListId` agrega la segunda columna (la General o una inactiva dan 422); `branchId` deja solo lo que vende esa sede (`products:read`) |
| GET/POST | `/categories` · PUT `/categories/{id}` · POST `/{id}/activate`·`/deactivate` | Árbol con `parentId`; nombre único entre hermanas; sin ciclos |
| GET/POST | `/units` · PUT `/units/{id}` · activar/desactivar | Código 1–10 letras/números |
| GET/POST | `/taxes` · PUT `/taxes/{id}` · activar/desactivar | Tipos IVA, INC, EXEMPT, EXCLUDED (exento/excluido con tarifa 0) |
| GET/POST | `/price-lists` · PUT `/price-lists/{id}` · activar/desactivar | GET también con `parties:read`. La General no se desactiva |

Cuerpo de producto:
```json
{ "sku": "AGUA-600", "name": "Agua 600 ml", "description": null, "categoryId": null,
  "baseUnitId": "<UND>", "taxId": "<IVA19>", "cost": 800, "salePrice": 1500, "trackInventory": true,
  "conversions": [{ "unitId": "<CJ>", "factor": 24, "salePrice": 30000 }],
  "barcodes":   [{ "barcode": "7700000000017" }, { "barcode": "17700000000014", "unitId": "<CJ>" }],
  "listPrices": [{ "priceListId": "<MAYORISTA>", "unitId": null, "price": 1300 }] }
```
CSV de importación (separador `;` o `,`, UTF-8): `sku, nombre, codigo_barras, categoria, unidad, impuesto, costo, precio, controla_inventario, descripcion` (obligatorias: sku, nombre, impuesto, precio). Números en formato colombiano o inglés: `2.500` = 2500, `2,5` = 2.5.

## Terceros (Fase 3)
Leer: `parties:read`. Modificar: `parties:manage`.
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/customers?search=&includeInactive=&page=&size=` | Busca por nombre o documento; *Consumidor final* primero |
| GET | `/customers/{id}` | |
| POST | `/customers` · PUT `/customers/{id}` | Datos del tercero + `priceListId`, `creditLimit` (cupo de fiado; en PUT, nulo lo conserva; asignarlo o cambiarlo exige `credit:manage`, si no 403). 409 documento ya registrado como cliente |
| POST | `/customers/{id}/activate` · `/deactivate` | El tercero del sistema no se modifica (422) |
| GET/POST/PUT | `/suppliers` … | Igual, sin lista ni cupo |

Datos del tercero: `{personType: NATURAL|LEGAL, documentType: CC|CE|NIT|PASSPORT|TI|PEP|PPT|TE|RC|NUIP|FOREIGN_ID|FOREIGN_NIT, documentNumber, verificationDigit (solo NIT), firstNames, lastNames | businessName, email, phone, address, cityCode}`. Persona jurídica = NIT o FOREIGN_NIT (NIT de otro país, sin DV); FOREIGN_NIT no sirve para persona natural (422). El DV se valida con el algoritmo de la DIAN (422 indicando el DV correcto).

## Inventario (Fase 4)
Leer: `inventory:read`. Ajustes, saldos iniciales, conteos y mínimos: `inventory:adjust`. Traslados: `inventory:transfer`.
Cantidades siempre en unidad base del producto en las respuestas.
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/inventory/stock?branchId=&search=&categoryId=&page=&size=&sort=name,asc` | Existencias de una sucursal: `{productId, sku, name, unitCode, quantity, minStock, maxStock, status: LOW\|OK\|OVER, averageCost, stockValue}` |
| GET | `/inventory/balance?branchId=&productId=` | Saldo de un producto en una sucursal |
| GET | `/inventory/alerts?branchId=` | Productos en o por debajo del mínimo (todas las sucursales si no se indica) |
| PUT | `/inventory/stock-levels` | `{branchId, productId, minStock, maxStock}` (null = sin límite; 422 si máximo < mínimo) |
| GET | `/inventory/kardex?productId=&branchId=&from=&to=&page=&size=` | Movimientos, el más reciente primero. Fechas `AAAA-MM-DD` en la zona horaria del negocio. `type` `COST_CHANGE` (decisión 334): cambio de costo con cantidad 0, el costo nuevo en `unitCost` y el anterior en `reason` |
| GET | `/inventory/documents?type=&branchId=&page=&size=` · `/inventory/documents/{id}` | Documentos con sus líneas |
| GET | `/inventory/consistency` | `{consistent, mismatches[]}`: compara cada saldo con la suma de sus movimientos. Pide `inventory:adjust` y comparte el cupo de consultas pesadas (429) |
| POST | `/inventory/initial-balances` | `{branchId, notes, lines}`. 409 si el producto ya tiene movimientos en la sucursal |
| POST | `/inventory/adjustments` | `{branchId, reason, notes, lines}`; cada línea con `direction: IN\|OUT`; costo solo en entradas |
| POST | `/inventory/transfers` | `{fromBranchId, toBranchId, notes, lines}` |
| POST | `/inventory/counts` | `{branchId, reason, notes, lines}`; `quantity` = lo contado (puede ser 0); `expectedQuantity` = la existencia en unidad base que se mostró al empezar a contar (opcional; sin ella, el saldo actual) |

Línea: `{productId, unitId (opcional, base por defecto), quantity, direction, unitCost (por unidad indicada), expectedQuantity (solo conteos)}`. En unidad base, máximo 9.999.999.999,9999 (422).
Los `POST` responden 201 con el documento y aceptan el encabezado `Idempotency-Key` (repetirla devuelve el mismo documento; usada en otro tipo de documento o por otro usuario, 409). 422 *Existencias insuficientes* si una salida deja el saldo negativo; 409 si otra operación simultánea obliga a reintentar.

## Caja (Fase 5)
Operar: `cash:operate`. Historial: `cash:read` (sin él, cada usuario ve solo sus sesiones). Esperado, diferencia y desglose del efectivo: `cash:audit` (cierre ciego).
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/payment-methods` | Medios de pago activos `{id, code: CASH\|CARD\|TRANSFER\|ADDI\|SISTECREDITO…, name, affectsCash, requiresReference}` (`sales:create`, `sales:read`, `cash:read` o `cash:operate`) |
| GET | `/payment-methods/optional` | Addi, Sistecrédito y los propios del negocio `{id, code, name, active, requiresReference, custom}` (decisiones 366 y 367, `settings:read`) |
| POST | `/payment-methods/optional` | `{name, requiresReference}` agrega un medio propio, ya prendido (`settings:manage`); 422 si el nombre se repite o pasa de 20 propios |
| PUT | `/payment-methods/optional/{id}` | `{active?, name?, requiresReference?}`; nombre y referencia solo en los propios (`settings:manage`); 422 con cualquier otro medio |
| GET | `/cash/registers` | Cajas activas de las sucursales del usuario (todas con `branches:manage`) con `busy`/`busyBy`, `shared` y `openSessionId` (sesión abierta de una caja compartida). `cash:operate` o `sales:create` |
| GET | `/cash/sessions/current` | Sesión donde vende el usuario: la que abrió o la compartida a la que se unió (`mine` false, `shared` true); **204** si no tiene (`cash:operate` o `sales:create`) |
| POST | `/cash/sessions/{id}/join` | Vender en una caja compartida abierta (decisión 256). 422 si la caja es personal; 409 si el usuario tiene su propia caja abierta o la sesión ya se cerró; 403 sucursal no asignada. Deja la compartida anterior |
| POST | `/cash/sessions/current/leave` | Deja la caja compartida (no la cierra) → 204 |
| POST | `/cash/sessions` | `{cashRegisterId, openingAmount, notes}` → 201. Si el usuario vendía en una caja compartida, la deja. 409 si la caja o el usuario ya tienen una abierta; 403 sucursal no asignada |
| POST | `/cash/sessions/{id}/movements` | `{type: INCOME\|EXPENSE\|WITHDRAWAL, amount > 0, reason}` → 201. En la sesión propia y abierta; en una compartida, quien se unió registra ingresos y egresos (retiros solo quien la abrió o con `cash:audit`). `Idempotency-Key` opcional |
| POST | `/cash/sessions/{id}/close` | `{countedAmount, notes}` → informe de cierre. Quien abrió o quien tenga `cash:audit`. 409 si ya está cerrada |
| GET | `/cash/sessions?cashRegisterId=&branchId=&status=&userId=&from=&to=&page=&size=` | Historial (`cash:read`) |
| GET | `/cash/sessions/{id}` · `/movements` · `/report` | Sesión, movimientos de efectivo e informe X/Z `{salesCount, salesTotal, voidedCount, voidedTotal, netSales, byMethod[], voidsHereCount, cash{opening, sales, voidRefunds, incomes, expenses, withdrawals, expected, counted, difference}, auditView}` |

## Ventas (Fase 5)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/sales` | `sales:create` | Registra la venta (cuerpo abajo). **`Idempotency-Key` obligatoria** (8–100 `A-Z a-z 0-9 _ -`). 201 con la venta |
| POST | `/sales/{id}/void` | `sales:void` | `{reason}` → venta anulada. 409 si ya lo estaba; 422 si hay que devolver efectivo y no hay caja abierta |
| GET | `/sales?from=&to=&branchId=&status=&cashSessionId=&search=&page=&size=` | `sales:read` | `search`: número (`POS-12` o `12`) o nombre/documento del cliente |
| GET | `/sales/{id}` | `sales:read` | Venta con ítems, pagos, impuestos y encabezado del tiquete |
| GET | `/sales/config` | `sales:create` | `{pricesIncludeTax, maxDiscountPercent, allowNegativeStock, currency, receiptFooter, businessName, finalConsumerId, tipPercent, receiptHeader}` |
| GET | `/sales/offline-catalog` | `sales:create` | Decisión 332, copia del catálogo para vender sin internet: `{generatedAt, items: [{productId, sku, name, unitId, unitCode, factor, price (general), taxId, taxType, taxRate, trackInventory, openPrice, allowsDecimals, codes[] (SKU y códigos de barras de esa presentación), categoryId}], categories: [{id, parentId, name}]}`, una fila por producto activo y presentación; sin los medicamentos bajo fórmula. `categoryId` y `categories` (decisión 353): para la cuadrícula de Vender sin internet |
| GET | `/sales/price?productId=&unitId=&customerId=` | `sales:create` o `tables:operate` | Precio vigente para el cliente (el mesero lo usa al pedir desde la mesa, decisión 293) |

Cuerpo de venta:
```json
{ "customerId": null,
  "items": [{ "productId": "<id>", "unitId": null, "quantity": 2, "discountPercent": null, "unitPrice": 2000 }],
  "payments": [{ "paymentMethodId": "<CARD>", "amount": 20000, "reference": "APR-123" },
               { "paymentMethodId": "<CASH>", "amount": 10000 }],
  "expectedTotal": 25000, "notes": null,
  "offline": null }
```
- `offline` (decisión 332): `{number (≤40), soldAt}` en una venta hecha sin internet que el equipo envía al volver la conexión, con la misma `Idempotency-Key` con la que se guardó. Se respeta el `unitPrice` enviado (acepta 0), no frena por existencias ni por diferencias del total, y `createdAt` queda en `soldAt` si es creíble (no futura ni de hace más de 7 días). La venta devuelve `offlineNumber`; la auditoría guarda el número provisional.
- `customerId` nulo = consumidor final. `unitId` nulo = unidad base. `unitPrice` y `expectedTotal` (opcionales) son lo que mostró la pantalla: si difieren de lo que calcula el servidor → **409** con `changes[{line, sku, name, expectedPrice, currentPrice}]`, `expectedTotal` y `currentTotal`.
- Pagos: `amount` es lo entregado. La suma debe cubrir el total; tarjeta y transferencia no pueden superarlo (el cambio solo sale del efectivo).
- 422: sin caja abierta, existencias insuficientes (indica producto y disponible), cantidades con decimales en unidades enteras, pagos inválidos. 403: descuento por encima del límite sin `sales:discount`.

## Reportes (Fase 6)
Permiso `reports:read` (salvo `my-day`: `sales:read`). Filtros: `from`, `to` (`AAAA-MM-DD`, zona horaria del negocio; sin fechas = hoy; máximo 367 días; 422 si `to` < `from`), `branchId`, `sellerId`. Solo cuentan las ventas registradas; las anuladas se informan en el resumen.
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/reports/dashboard?branchId=` | `{date, today: Summary, yesterdayTotal, byHour[24], last7Days[7], topProducts[≤5], byPaymentMethod[]}` |
| GET | `/reports/my-day` | Ventas propias de hoy `{salesCount, total, averageTicket, byPaymentMethod[]}` |
| GET | `/reports/sales/summary` | `{salesCount, grossTotal, discountTotal, subtotal, taxTotal, total, averageTicket, cost, profit, marginPercent, voidedCount, voidedTotal, ordersCount, ordersTotal, depositsTotal}`. Los pedidos tomados en el periodo y sus anticipos van aparte y no se suman al total (decisión 375) |
| GET | `/reports/sales/by-day` · `/by-branch` · `/by-seller` | `[{key, label, salesCount, subtotal, taxTotal, total, averageTicket, cost, profit, marginPercent}]` |
| GET | `/reports/sales/by-payment-method` | `[{paymentMethodId, code, name, count, amount}]` |
| GET | `/reports/products?orderBy=total\|quantity&limit=50` | `[{productId, sku, name, categoryName, unitCode, quantity, subtotal, total, cost, profit, marginPercent}]` |
| GET | `/reports/categories` | Igual por categoría |
| GET | `/reports/taxes` | `[{taxType, taxRate, salesCount, taxableBase, taxAmount}]` |
| GET | `/reports/inventory/valuation?branchId=` | `{rows[{branch, product, quantity, averageCost, value}], totalValue, productCount}` (existencias actuales) |
| GET | `/reports/inventory/slow-movers?days=90&branchId=` (y `.csv`) | `{days, rows[{branch, product, quantity, averageCost, value, lastSaleAt}], totalValue, productCount}`: con existencia y sin ventas en `days` (7–365) días (decisión 254) |

**CSV**: agrega `.csv` a cualquiera de las rutas anteriores (salvo `dashboard`, `my-day` y `summary`), más `/reports/sales.csv` (ventas una a una, con anuladas). `text/csv; charset=UTF-8` con BOM, separador `;`, coma decimal, fechas `AAAA-MM-DD HH:mm` en la hora del negocio y `Content-Disposition: attachment` (expuesto por CORS). `sales.csv` responde 422 si el rango tiene más de 100.000 ventas. Los textos que empiezan por `= + - @` se escriben con `'` delante (protección contra inyección de fórmulas).
Cada descarga de CSV queda en la auditoría del negocio (`REPORT_EXPORTED`, con el nombre del archivo y las filas).

## Auditoría (Fase 7-2)
Permiso `audit:read` (Dueño, Administrador y Contador). Solo lectura: los registros no se pueden modificar ni borrar (trigger). Filtros: `from`, `to` (`AAAA-MM-DD`, zona del negocio; **sin fechas = últimos 7 días**; máximo 367 días; 422 si `to` < `from`), `actorId`, `entity`, `action`, `q` (id exacto del registro o texto dentro de los datos guardados).
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/audit?page=&size=` (50 por defecto, máx. 100) | Página de `{id, createdAt, actorId, actorName, action, entity, entityId, label, ip, hasData}`, más reciente primero. `label`: nombre, número, código o correo del registro |
| GET | `/audit/{id}` | Lo mismo con `before` y `after` (objetos JSON tal como se guardaron, o `null`); 404 si no existe |
| GET | `/audit/actions` | `[{entity, action, count}]` presentes en el negocio (para los filtros) |
| GET | `/audit/actors` | `[{id, name}]` autores presentes (para los filtros) |
| GET | `/audit/export.csv` | CSV (mismo formato que los reportes; acciones y módulos en español). 422 si supera 50.000 filas. La exportación queda auditada (`AUDIT_EXPORTED`) |

Acciones que se registran además de los cambios de cada módulo: `BUSINESS_CREATED` (al crear el negocio), `SESSION_STARTED` (entrar al negocio), `SESSION_ENDED` (cerrar sesión), `REPORT_EXPORTED`, `AUDIT_EXPORTED`.

## Agente de WhatsApp (decisión 362)
Webhook público protegido con la firma de Meta (`X-Hub-Signature-256`, HMAC-SHA256 con `WHATSAPP_APP_SECRET`); sin
configuración responde 404. La consola es solo para administradores de plataforma.
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=&hub.challenge=` | El reto si el token coincide; 403 si no |
| POST | `/public/whatsapp/webhook` | 200 a todo aviso firmado (los mensajes se procesan en segundo plano; el mismo `wamid` no se procesa dos veces); 401 sin firma válida |
| POST | `/public/aska/chat` | Chat de Aska en xaska.co (decisión 364), público con CORS solo para `ASKA_WEB_ORIGINS`. `{session: uuid, text}` → `{status: BOT\|HUMAN\|CLOSED, messages, ratingPending}` con la respuesta de Aska (vacío si la atiende una persona); 422 sin texto, 429 pasado el tope por IP |
| GET | `/public/aska/chat/{session}?after=` | Toda la conversación o, con `after` (ISO), solo lo nuevo de XASKA (Aska o una persona) |
| POST | `/public/aska/chat/{session}/rating` | `{score: 1..5, comment? (≤500)}`: califica la conversación cerrada (decisión 375) → la vista. 400 fuera de 1 a 5, 422 si no hay calificación pendiente |
| POST | `/platform/whatsapp/follow-up` | `{phone, name?, business?}`: XASKA le escribe primero con la plantilla aprobada (decisión 371); la conversación queda `HUMAN` → `Detail`. 422 si el número no sirve o Meta rechaza la plantilla (con su mensaje) |
| GET | `/platform/whatsapp/follow-up/template` | `{name, language, text}` de la plantilla, para mostrarla antes de enviar |
| GET | `/platform/whatsapp/alerts` | Avisos de la línea de quien entra (decisión 391): `{prefs: {events: OFF\|HANDOFF\|ALL, email, whatsapp, whatsappPhone, quietFrom, quietTo}, template, sends}`. Sin elegir: `HANDOFF` y ningún canal |
| PUT | `/platform/whatsapp/alerts` | `{events, email, whatsapp, whatsappPhone?, quietFrom?, quietTo?}` → lo mismo. El celular se guarda con el 57 (3001234567 → 573001234567). 422 sin celular con WhatsApp activo, con el 324 de XASKA, con un celular que no parece válido o con `events` desconocido |
| POST | `/platform/whatsapp/alerts/test` | Un aviso de prueba por los canales elegidos → `{channels: ["correo", "WhatsApp"], problems: [...]}` (el error de Meta, si lo hubo). 422 sin ningún canal activo |
| GET | `/platform/whatsapp/state` | `{receives, sends, ai}`: qué está configurado |
| GET | `/platform/whatsapp/conversations?status=BOT\|HUMAN\|CLOSED` | Las 200 más recientes `{id, channel: WHATSAPP\|WEB, phone (nulo en la web o con nombre de usuario), waUserId, profileName, status, lastInboundAt, leadName, leadBusiness, leadCity, leadNeed, leadPhone, handoffReason, handoffAt, createdAt, updatedAt, lastMessage, customerKind: CLIENT\|NEW\|null, lastScore}` |
| GET | `/platform/whatsapp/conversations/{id}` | `{conversation, windowOpen, messages: [{id, author: CUSTOMER\|BOT\|HUMAN, body, createdAt}], ratings: [{id, attendedBy: BOT\|HUMAN, closedBy: IDLE\|BOT\|XASKA, requestedAt, score, ratedAt, comment}]}` |
| POST | `/platform/whatsapp/conversations/{id}/reply` | `{text (≤2000)}`: responde alguien de XASKA (la conversación queda `HUMAN`). 422 si pasaron más de 24 horas desde el último mensaje de la persona o WhatsApp lo rechaza |
| POST | `/platform/whatsapp/conversations/{id}/attachment` | Multipart `file` (PDF, JPG, PNG, XLSX o DOCX; máximo 10 MB, fotos 5 MB) y `caption?` (≤1000): lo envía por WhatsApp como documento o imagen (decisión 392); la conversación queda `HUMAN` → `Detail`. 422 en el chat de xaska.co, fuera de las 24 horas, con un tipo o tamaño no aceptado, si el contenido no corresponde a la extensión o si WhatsApp lo rechaza |
| POST | `/platform/whatsapp/conversations/{id}/take` \| `/bot` \| `/close` | La toma una persona, vuelve al asistente o se cierra (al cerrar se le pide calificar si la ventana de 24 horas sigue abierta, decisión 375). Devuelve el detalle |

## Eventos de seguridad (plataforma, Fase 7-2)
Solo administradores de plataforma (`platform_admin`; token con `padm`). Tabla `platform.security_events`, solo inserción.
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/platform/security-events?from=&to=&event=&userId=&q=&page=&size=` | Página de `{id, occurredAt, event, userId, email, userName, tenantId, tenantName, ip, userAgent, details}`. `from`/`to` en ISO-8601 (`2026-10-06T00:00:00Z`; sin fechas = últimos 7 días). `q`: correo o IP (contiene). 422 con un `event` desconocido |

Eventos: `REGISTERED`, `LOGIN_SUCCEEDED`, `LOGIN_FAILED` (`details.reason`: `UNKNOWN_EMAIL`, `BAD_PASSWORD`, `LOCKED`, `INACTIVE`), `ACCOUNT_LOCKED` (`details.until`), `LOGOUT`, `OTHER_SESSIONS_REVOKED` (`details.closed`, decisión 343), `TENANT_ENTERED`, `TENANT_ACCESS_DENIED`, `REFRESH_TOKEN_REUSED`, `RATE_LIMITED` (`details.path`; uno por IP y minuto), `TENANT_CREATED`, `TENANT_PROVISIONING_FAILED`.

## Consola de plataforma (Fase 7-3)
Administradores de plataforma: `platform_admin = true` en la base; `PLATFORM_ADMIN_EMAILS` lo aplica al arrancar a las cuentas que ya existen con esos correos **y con el correo confirmado** (y se lo quita a las demás si la lista no está vacía). Su token trae `padm` y `/auth/me` devuelve `user.platformAdmin = true`.
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/platform/tenants?q=&status=&page=&size=` | Página de `{id, slug, legalName, tradeName, businessType, status, ownerId, ownerEmail, ownerName, activeMembers, createdAt, suspendedAt, deletedAt, deletionReason, suspensionReason, closedByOwner}`. `q`: nombre, razón social, identificador o correo del dueño |
| POST | `/platform/tenants/{id}/suspend` `{reason}` | `TenantSummary`. Motivo obligatorio (máx. 300; lo ven los miembros). 409 si no está activo |
| POST | `/platform/tenants/{id}/reactivate` | `TenantSummary`. 409 si no está suspendido |
| PUT | `/platform/tenants/{id}/business-type` `{businessType}` | `TenantSummary` (Fase 12a). Cualquier tipo, también `RESTAURANT`/`PHARMACY` para pilotos; el negocio queda con los módulos de ese tipo. 409 si está eliminado |
| POST | `/platform/tenants/{id}/delete` `{confirmation, password, reason}` | 204 (decisión 262). Eliminación definitiva de un negocio `SUSPENDED` o `FAILED` (409 si no): `confirmation` es el nombre comercial (sin distinguir mayúsculas), `password` la del administrador; error en cualquiera → 422 (`TENANT_DELETE_DENIED` si es la contraseña). Borra el schema `t_<slug>`, las membresías, las invitaciones y los refresh tokens del negocio; la ficha queda `DELETED` con `deletedAt`, `deletionReason` (también en la lista) y se conservan la suscripción y los pagos. Evento `TENANT_DELETED`. Cuenta como operación pesada en el límite de solicitudes |

Suspender revoca los refresh tokens de todos los miembros del negocio; los access tokens vigentes reciben 403 ("El negocio no está disponible.", `code: TENANT_UNAVAILABLE`). Queda en los eventos (`TENANT_SUSPENDED`, `TENANT_REACTIVATED`) y en la auditoría del negocio (`BUSINESS_SUSPENDED`, `BUSINESS_REACTIVATED`, sin autor).

## Eliminar (cerrar) un negocio — dueño (Fase 7-3)
`POST /tenants/{id}/close` `{confirmation, password, reason?}` → 204. Solo el dueño (403 para los demás). `confirmation` es el nombre comercial (sin distinguir mayúsculas). Nombre o contraseña incorrectos → **422** (no 401); cada contraseña errada cuenta para el bloqueo de la cuenta (5 → 423 por 15 min). El negocio queda `SUSPENDED` con `closedByOwner = true`; los datos se conservan y solo el administrador de plataforma lo reactiva. Evento `TENANT_CLOSED`, auditoría `BUSINESS_CLOSED`.

`GET /tenants` incluye ahora `suspensionReason` y `closedByOwner` en cada negocio.

## Límites de solicitudes (Fase 7-3)
Por usuario (o por IP sin sesión), ventana de un minuto: **300** solicitudes a `/api/**` (`RATE_LIMIT_API`) y **20** operaciones pesadas (`RATE_LIMIT_HEAVY`: descargas `.csv`, `POST /products/import`, `POST /tenants/{id}/close`), más **30** conexiones por minuto a `/dining/events` (`RATE_LIMIT_EVENTS`), que no cuentan en el general: si se pasan solo se cortan los avisos en vivo (decisión 291). Al superarlo: **429** con `Retry-After` (segundos). Login (10/min) y registro (5/min) por IP siguen igual.

## Correos (Fase 7-4)
Los correos salen **después de confirmar la transacción**, en segundo plano (2 hilos) y con 3 intentos (0, 2 y 8 s; solo errores temporales: 429, 5xx, red). Si fallan, la operación ya quedó hecha y el error queda en el log (correo enmascarado: `a***@dominio.com`).

| Tipo (`kind`) | Cuándo | A quién |
|---|---|---|
| `verificacion` | Registro y "Reenviar correo" | La cuenta nueva (enlace `<APP_PUBLIC_URL>/verificar-correo?token=`, 24 h) |
| `restablecer-clave` | "¿Olvidaste tu contraseña?" | La cuenta (enlace `/restablecer-clave?token=`, 1 h) |
| `clave-cambiada` | Contraseña restablecida | La cuenta |
| `invitacion` | Invitar y reenviar invitación | El invitado (enlace `/invitacion/<token>`, 7 días) |
| `negocio-suspendido` · `negocio-reactivado` · `negocio-cerrado` | Suspender/reactivar (plataforma) o cerrar (dueño) | El dueño |

Envío: **Resend** (API HTTP) si hay `RESEND_API_KEY`; si no, **SMTP** si hay `SPRING_MAIL_HOST` (Mailpit en desarrollo); si no, **el log** del backend. Los enlaces de un solo uso se guardan como hash SHA-256 en `platform.user_tokens`; pedir uno nuevo invalida los anteriores del mismo tipo. Eventos de seguridad: `EMAIL_VERIFIED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET`. Límites por IP: `verify-email` y `password-reset/confirm` como el login (10/min), `password-reset/request` como el registro (5/min).

## Cambios de la Fase 7-6b
- `POST /cash/sessions/{id}/movements`: un egreso o retiro mayor que el efectivo que debería haber en la caja → **422** (el mensaje no revela el esperado: cierre ciego).
- `GET /cash/sessions/{id}/report`: en una caja cerrada, `voidedCount`, `voidedTotal`, `netSales` y `byMethod` quedan como al cierre; las ventas anuladas después se informan en `voidedAfterCloseCount` y `voidedAfterCloseTotal`.
- `GET /reports/products.csv`: trae todos los productos vendidos del periodo (antes se cortaba en 1.000); el parámetro `limit` ya no aplica al CSV.

## Cambios de la Fase 7-6c
- **503 `Retry-After: 5`** "El sistema está ocupado…" si no hay conexión libre en 10 s (`DB_CONNECTION_TIMEOUT_MS`) o una consulta supera su tiempo (reportes, auditoría y verificación de inventario: 60 s). Esperar un bloqueo más de 10 s o un interbloqueo: 409 (reintentar). Valor fuera de rango para la base: 422.
- **429** "Hay muchos reportes pesados en curso…" si ya hay 2 exportaciones grandes (`/reports/sales.csv`, `/audit/export.csv`) o verificaciones de inventario en curso en el servidor y no se libera un cupo en 10 s.
- `PUT /products/{id}` con `trackInventory: false` → **422** si el producto tiene existencias en alguna sucursal (déjalas en cero antes). La importación CSV deja el control encendido en ese caso.
- Ventas: cantidad en unidad base mayor que 9.999.999.999,9999 o igual a 0 → 422 "La cantidad de X no es válida.".
- `TRUNCATE` sobre tablas inmutables (kardex, documentos, caja, ventas, auditoría, eventos de seguridad) falla igual que `UPDATE`/`DELETE`.
- Un negocio cuya migración falló al arrancar responde 403 `TENANT_UNAVAILABLE` hasta que se corrija; los demás funcionan normal.

## Suscripciones (Fase 8b)
Cada negocio tiene una suscripción: **prueba gratis** de 14 días con los límites del plan Pro (solo el primer negocio de cada cuenta) o un **plan pagado**. Sin pasarela: el administrador de plataforma registra los pagos y genera códigos de activación.

Estados (`status`, calculados con la fecha de fin): `TRIAL` (prueba vigente), `ACTIVE` (pagado vigente), `PAST_DUE` (pagado vencido hace menos de 3 días: todo funciona, con aviso), `EXPIRED` (prueba terminada o gracia agotada). Con `EXPIRED` el negocio queda en **solo consulta**: todo `POST/PUT/DELETE` de negocio responde **403 `code: SUBSCRIPTION_EXPIRED`**, salvo cerrar la caja (`POST /cash/sessions/{id}/close`), `/auth/**` y cerrar el negocio. Las consultas y descargas CSV siguen funcionando.

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/tenants` | sesión de plataforma | Nuevo campo opcional `activationCode` (`XXXX-XXXX-XXXX`, sin distinguir mayúsculas ni guiones). Sin código: prueba gratis; si la cuenta ya tiene otro negocio, **422 `code: ACTIVATION_CODE_REQUIRED`**. Código inválido, usado, anulado o vencido: 422 |
| GET | `/subscription` | cualquier miembro | `{tenantId, tradeName, plan: {code, name, maxBranches, maxUsers, monthlyPrice, annualPrice, active}, status, trial, billingCycle: MONTHLY\|ANNUAL, startedAt, endsAt, graceEndsAt (null en prueba), daysLeft, usage: {branches, users}, paymentInstructions, payments[]}`. `payments` solo con `settings:manage` (si no, vacío). Límites `null` = sin límite |

**Límites del plan** (422 con el nombre del plan): sucursales activas (`POST /branches`, `POST /branches/{id}/activate`) y usuarios = miembros activos + invitaciones pendientes vigentes (`POST /members/invitations`, `POST /members/{id}/activate`). Planes sembrados: Básico (1 sucursal, 3 usuarios) y Pro (5 sucursales, usuarios sin límite); precios los fija el administrador.

**Consola de plataforma** (`PLATFORM_ADMIN`):

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/platform/plans` | Planes |
| PUT | `/platform/plans/{code}` | `{name, maxBranches, maxUsers, monthlyPrice, annualPrice, active}` (límites `null` = sin límite) |
| GET | `/platform/subscriptions?q=&status=&page=&size=` | Suscripciones de todos los negocios, las que vencen primero arriba: `{tenantId, slug, tradeName, tenantStatus, ownerEmail, ownerName, planCode, planName, status, trial, endsAt, daysLeft}` |
| GET | `/platform/tenants/{id}/subscription` | Igual que `/subscription`, con pagos |
| POST | `/platform/tenants/{id}/subscription/payments` | `{planCode, billingCycle, periods (meses 1–36 o años 1–3), amount, method, reference?, notes?}` → 201 con la suscripción. El periodo empieza al terminar el vigente (o hoy si ya venció). Correo `suscripcion-pagada` al dueño. Los pagos no se editan ni se borran |
| PUT | `/platform/tenants/{id}/subscription/plan` | `{planCode}`: cambia el plan sin mover la fecha de fin |
| GET | `/platform/activation-codes` | Últimos 200: `{id, hint, planCode, planName, months, note, status: AVAILABLE\|USED\|EXPIRED\|REVOKED, expiresAt, createdAt, usedAt, usedTenantName}` |
| POST | `/platform/activation-codes` | `{planCode, months (1–36), validDays (1–365), note?, quantity (1–20)}` → 201 `{codes: ["ABCD-…"], details: […]}`. El código completo **solo se ve aquí** (se guarda el hash) |
| POST | `/platform/activation-codes/{id}/revoke` | Anula un código sin usar (409 si ya se usó) |

**Avisos por correo** al dueño (9 a. m. de Colombia): 7, 3 y 1 día antes del fin (`suscripcion-por-vencer`), al terminar (`suscripcion-vencida`) y al acabarse la gracia (`suscripcion-bloqueada`), una vez por fecha de fin. Variables: `SUBSCRIPTION_PAYMENT_INSTRUCTIONS` (cómo pagar), `SUBSCRIPTION_TRIAL_DAYS` (14), `SUBSCRIPTION_REMINDERS_ENABLED` (true).

## Tallas y colores (Fase 8d)
Un **modelo** (p. ej. "Tenis Runner") agrupa sus **variantes** (talla × color). Cada variante es un producto normal (SKU `PREFIJO-TALLA-COLOR`, código de barras interno `29…`, unidad UND, controla inventario): se vende, se cuenta y se traslada como cualquier producto. Nombre, categoría, impuesto, costo y **precio son del modelo** (igual para todas las tallas) y se copian a las variantes al guardarlo. Leer: `products:read`; crear y editar: `products:manage`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/size-scales` | Escalas `{id, code, name, active, sizes: [{label, equivalent}]}` en orden. Sembradas: Calzado Colombia (34–45), Calzado EU (35–46), Calzado US (5–12, con medias), Calzado niño (18–33), Ropa (letras), Ropa niño, Jean / pantalón |
| POST | `/size-scales` | `{name, sizes: [{label (≤10), equivalent?}]}` → 201 (máximo 40 tallas) |
| PUT | `/size-scales/{id}` | `{name, active?, sizes}`: reemplaza las tallas en ese orden. 422 si quita una talla que usa algún producto. `equivalent` = texto libre (p. ej. "EU 39"), lo edita cada negocio |
| GET | `/product-models?search=&categoryId=&includeInactive=&branchId=&page=&size=&sort=` | `{id, skuPrefix, name, categoryName, salePrice, sizeScaleName, variants (cantidad), active}` |
| GET | `/product-models/{id}` | `{id, skuPrefix, name, description, categoryId, categoryName, taxId, taxCode, cost, salePrice, sizeScaleId, sizeScaleName, active, sizes[] (orden de la escala), colors[] (orden de creación), variants: [{productId, sku, name, size, color, barcode, baseUnitId, baseUnitCode, active}]}` |
| POST | `/product-models` | `{skuPrefix (1–20), name (≤140), description?, categoryId?, taxId, cost?, salePrice (> 0), sizeScaleId, sizes[], colors[]}` → 201. Crea talla × color (colores opcionales; sin repetir, sin distinguir mayúsculas; máximo 20 colores y 400 variantes). 409 prefijo repetido; 422 talla fuera de la escala |
| PUT | `/product-models/{id}` | `{name, description?, categoryId?, taxId, cost?, salePrice}`: se copia a todas las variantes (el costo, solo a las que el inventario aún no maneja). Prefijo y escala no cambian |
| POST | `/product-models/{id}/variants` | `{sizes[], colors[]}`: crea las combinaciones que faltan. 422 si ya existen todas, o si el modelo tiene colores y no se envían (o al revés) |
| PUT | `/product-models/{id}/variants/{productId}` | `{barcode?, active}`: cambia el código (p. ej. el del proveedor; 409 si es de otro producto) o activa/desactiva una talla |
| POST | `/product-models/{id}/activate` · `/deactivate` | El modelo y todas sus variantes |

Cambios en productos: `GET /products` acepta `includeVariants` (por defecto `true`; la lista de productos usa `false` y el POS ve las tallas). `ProductView` agrega `modelId`, `variantSize` y `variantColor`. `PUT /products/{id}` de una variante → 422 ("edítalo desde el modelo"). La importación CSV no modifica variantes (error en la fila).

Inventario: `GET /inventory/balances?branchId=&productIds=a,b,c` (`inventory:read`, máximo 500) → saldo de cada producto en la sucursal (0 si no tiene movimientos), para la cuadrícula talla × color del conteo.

## Marca del negocio (Fase 8c)
Color de una paleta cerrada y logo pequeño. Leer: cualquier miembro del negocio (encabezado, POS y tiquete). Cambiar: `settings:manage`. Auditoría: `BRANDING_UPDATED`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/branding` | `{color, logo (data URL o null), updatedAt}`. `color` ∈ turquesa (por defecto), azul, indigo, violeta, rosa, naranja, verde, grafito |
| GET | `/branding/header` | Cualquier miembro (decisión 261): `{businessName, branchName, branchAddress, branchPhone, header}` para el encabezado de los documentos del cliente (pedido, informe de caja); la sede es la activa más antigua. `header` (decisión 331): el encabezado libre del negocio; si no está vacío, los documentos lo muestran en lugar de la dirección y el teléfono |
| PUT | `/branding/color` | `{color}` → 422 si no es de la paleta |
| PUT | `/branding/logo` | `{dataUrl}` (`data:image/…;base64,…`, máximo 150 KB de imagen). El tipo se comprueba por la firma del archivo: solo PNG, JPEG o WebP (422 para SVG u otros) |
| DELETE | `/branding/logo` | Quita el logo |

El pie del tiquete sigue en `PUT /settings` (`receiptFooter`, ya existía).

## Báscula etiquetadora (Fase 8e)
Etiquetas EAN-13 que empiezan por 2: prefijo + PLU + valor (peso o precio) + dígito de control. Leer: `products:read`; configurar y asignar PLU: `products:manage`. Auditoría: `SCALE_SETTINGS_UPDATED`, `SCALE_PLU_ASSIGNED`, `SCALE_PLU_REMOVED`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/scale/settings` | `{enabled, prefix ("2" o "20"–"28"), pluDigits (3–6), kind (WEIGHT \| PRICE), decimals (peso: 0–3; precio: 0)}`. Al valor le quedan `12 − prefijo − PLU` dígitos (4 a 7) |
| PUT | `/scale/settings` | El mismo cuerpo. 422 con prefijo 29 (códigos internos) o si al valor no le quedan de 4 a 7 dígitos |
| GET | `/scale/plus` | `[{plu, productId, sku, name, unitCode}]` |
| PUT | `/scale/plus/{plu}` | `{productId}`: asigna o cambia el producto del PLU (se guarda sin ceros a la izquierda). 422 si la unidad base no es KG o LB; 409 si el producto ya tiene otro PLU o el PLU es de otro producto |
| DELETE | `/scale/plus/{plu}` | 204 |

`GET /products/lookup?code=` agrega `scaleQuantity` (el peso, en kg o lb) y `scaleAmount` (el precio de la etiqueta; la pantalla calcula la cantidad con el IVA): con una etiqueta de báscula y la lectura activa; null con un código normal. Un código de barras registrado tiene prioridad sobre el formato de báscula. PLU sin asignar → 404.

## Ajustes de la Fase 8 (8f)
- `GET /tenants/signup-terms` (cualquier cuenta con sesión) → `{activationCodeRequired, trialDays}`. Con `SUBSCRIPTION_TRIAL_WITHOUT_CODE=false` (por defecto) `POST /tenants` sin `activationCode` → 422 `ACTIVATION_CODE_REQUIRED`.

## Fiado (Fase 10a, decisión 255)
Medio de pago `CREDIT` ("Fiado", id …0704, no entra al efectivo): en `POST /sales` la parte fiada se carga a la cuenta del cliente. 422 si el cliente es el Consumidor final, no tiene cupo (`creditLimit` 0), hay dos líneas de fiado o, sin `credit:manage`, la venta pasa el cupo. Anular la venta descuenta lo fiado. Permisos: `credit:read` (ver), `credit:collect` (abonos), `credit:manage` (cupos, pasar el cupo, anular abonos).

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/credit/reminder-template` | `{template}`: el mensaje del recordatorio por WhatsApp (`creditReminder` de Ajustes; vacío = el de siempre). Con `credit:read`, sin necesitar `settings:read` (decisión 344) |
| GET | `/credit/summary` | `{totalBalance, customers, upTo30Days, from31To60Days, over60Days, overLimit}` (solo quienes deben) |
| GET | `/credit/accounts?search=&filter=DEBT\|ALL&page=&size=` | Cartera, primero los que más deben. `DEBT`: con saldo; `ALL`: también con cupo al día. `{customerId, name, documentType, formattedDocument, phone, active, creditLimit, balance, available, oldestDebtAt, upTo30Days, from31To60Days, over60Days, lastPaymentAt, lastPaymentAmount}` |
| GET | `/credit/accounts/{customerId}` | La cuenta de un cliente (saldo 0 si nunca se le fió). 404 si no es cliente |
| GET | `/credit/accounts/{customerId}/entries?page=&size=` | Estado de cuenta, lo más reciente primero: `{id, entryNo, type: SALE\|SALE_VOID\|PAYMENT\|PAYMENT_VOID, amount (con signo: + aumenta la deuda), balanceAfter, saleNumber, methodName, reference, notes, createdByName, createdAt, voided, voidReason, voidedAt}` |
| POST | `/credit/accounts/{customerId}/payments` | `Idempotency-Key` obligatoria. `{amount, paymentMethodId, reference?, notes?}` → 201 movimiento. En efectivo exige la caja abierta de quien recibe (movimiento de caja `CREDIT_PAYMENT`). 422 si es más de lo que debe o el medio es Fiado |
| POST | `/credit/payments/{entryId}/void` | `{reason}` (`credit:manage`). Si fue en efectivo, sale de la caja donde entró (o de la abierta de quien anula: `CREDIT_PAYMENT_VOID`). 409 si ya estaba anulado |

La antigüedad supone que los abonos pagan primero lo más viejo. El informe de caja agrega `cash.creditPayments` (abonos en efectivo menos anulados). Auditoría: `CREDIT_PAYMENT_RECEIVED`, `CREDIT_PAYMENT_VOIDED`, `CREDIT_LIMIT_EXCEEDED`.

## Pedidos por encargo (Fase 10b, decisión 258)
Permisos: `orders:read` (ver), `orders:create` (crear, editar, anticipos y entregar; entregar exige además `sales:create`), `orders:manage` (cancelar y anticipos sin caja abierta). Importes en pesos; las medidas en metros (máximo 100, 3 decimales).

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/orders?filter=OPEN\|OVERDUE\|DELIVERED\|CANCELLED\|ALL&search=&page=&size=` | Por defecto `OPEN`, los de entrega más próxima primero. Busca por cliente, documento o número (`PED-12` o `12`). `{id, number, status, customerId, customerName, dueDate, overdue, total, deposited, balanceDue, itemCount, deliveredCount, createdAt}` |
| GET | `/orders/summary` | `{open, overdue, dueToday, dueSoon (próximos 3 días), balanceDue}` de los pedidos abiertos (fecha en la zona horaria del negocio) |
| GET | `/orders/{id}` | Pedido completo: cliente (`customerName`, `customerDocument`, `customerPhone`), `dueDate`, `overdue`, `address`, `notes`, `total`, `deliveredTotal`, `pendingTotal`, `deposited`, `depositAvailable`, `balanceDue`, `items[] {id, lineNo, productId, sku, productName, unitCode, description, width, length, quantity, unitPrice, total, delivered, saleId, saleNumber, deliveredAt}` y `payments[] {id, entryNo, type: DEPOSIT\|REFUND\|APPLIED\|APPLIED_VOID, amount (con signo), methodCode, methodName, reference, notes, saleId, saleNumber, createdByName, createdAt}` |
| POST | `/orders` | `{customerId, dueDate, address?, notes?, items: [{productId, description?, width?, length?, quantity?, unitPrice}]}` → 201. Con `width` y `length` la cantidad es el área (la unidad base del producto debe aceptar decimales); sin ellas, `quantity`. 422 con el Consumidor final, un cliente inactivo, fecha anterior a hoy, más de 100 líneas o un producto inactivo |
| PUT | `/orders/{id}` | Mismo cuerpo; solo pedidos abiertos. `items` reemplaza las líneas **pendientes** (las entregadas no cambian); el cliente no cambia (422). Un pedido atrasado se puede editar con la misma `dueDate`; una fecha nueva no puede ser anterior a hoy. 422 si el anticipo disponible queda mayor que lo pendiente. Sin líneas pendientes, el pedido queda entregado |
| POST | `/orders/{id}/payments` | `Idempotency-Key` obligatoria. `{amount, paymentMethodId, reference?, notes?}` → 201 pedido. En efectivo exige la caja abierta de quien recibe (movimiento `ORDER_PAYMENT`); sin caja, solo con `orders:manage`. 422 si pasa de lo que falta por pagar o el medio es Fiado o Anticipo |
| POST | `/orders/{id}/deliver` | `Idempotency-Key` obligatoria (la de la venta). `{itemIds, payments: [{paymentMethodId, amount, reference?}]}` → `{order, saleId}`. Registra una venta con las líneas elegidas en la caja de quien entrega; el anticipo disponible se aplica solo (medio `DEPOSIT`) y `payments` cubre el resto como en `POST /sales`. 409 si una línea ya se entregó o la clave es de una venta de otro pedido; 422 si la entrega completa el pedido y sobraría anticipo, si se envía el medio Anticipo o si el valor de las líneas cambió con los impuestos de hoy (hay que editar el pedido) |
| POST | `/orders/{id}/cancel` | `{reason, refundMethodId?, reference?}` (`orders:manage`). Cancela lo pendiente y devuelve el anticipo disponible con `refundMethodId` (obligatorio si hay anticipo; en efectivo, `ORDER_REFUND` de la caja abierta; referencia si el medio la exige). Sobre un pedido ya cancelado con anticipo disponible (se anuló la venta de una entrega) solo lo devuelve (`ORDER_DEPOSIT_REFUNDED`). 409 si está entregado o cancelado sin nada que devolver |

Anular (`POST /sales/{id}/void`) la venta de una entrega vuelve sus líneas a pendientes, devuelve lo aplicado al anticipo (`APPLIED_VOID`) y reabre el pedido; si el pedido ya estaba cancelado sigue cancelado y lo aplicado queda por devolver con `cancel`. El medio Anticipo tampoco sirve para abonar un fiado (422). El informe de caja agrega `cash.orderPayments` (anticipos en efectivo menos devoluciones). Auditoría: `ORDER_CREATED`, `ORDER_UPDATED`, `ORDER_PAYMENT_RECEIVED`, `ORDER_DELIVERED`, `ORDER_DELIVERY_VOIDED`, `ORDER_CANCELLED`, `ORDER_DEPOSIT_REFUNDED`.

## Cotizaciones (Fase 10c, decisión 260)
Permisos: `quotes:read` (ver; Propietario, Administrador, Cajero, Vendedor y Contador) y `quotes:create` (crear, editar, rechazar y convertir; todos menos el Contador). Convertir en pedido exige además `orders:create`; vender, `sales:create`. Una cotización no mueve inventario ni dinero.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/quotes/config` | `{validityDays, terms, pricesIncludeTax, maxDiscountPercent, businessName, branchAddress, branchPhone}`: los valores por defecto de Ajustes y el encabezado del PDF (sede activa más antigua) |
| GET | `/quotes?filter=OPEN\|EXPIRED\|ACCEPTED\|REJECTED\|ALL&search=&page=&size=` | `OPEN` (por defecto) = abiertas y vigentes; `EXPIRED` = abiertas con la fecha pasada (zona horaria del negocio). Las más recientes primero. Busca por nombre del cliente o del prospecto, documento, teléfono del prospecto o número (`COT-3` o `3`). `{id, number, status, expired, customerId, partyName, validUntil, total, itemCount, convertedType, convertedNumber, createdAt}` |
| GET | `/quotes/{id}` | Cotización completa: `customerId/customerName/customerDocument/customerPhone` o `prospectName/prospectPhone`, `validUntil`, `expired`, `notes`, `terms`, `total`, `convertedType: ORDER\|SALE`, `convertedId`, `convertedNumber`, `convertedAt`, `rejectedAt`, `rejectReason`, `items[] {id, lineNo, productId, sku, productName, unitCode, description, width, length, quantity, unitPrice, discountPercent, total}` |
| POST | `/quotes` | `{customerId?, prospectName?, prospectPhone?, validUntil?, notes?, terms?, items: [{productId, description?, width?, length?, quantity?, unitPrice, discountPercent?}]}` → 201. Cliente registrado (no el Consumidor final) o nombre del prospecto. Sin `validUntil`: hoy + `quoteValidityDays`; sin `terms` (nulo): las de Ajustes (`""` = sin condiciones). Líneas como en pedidos más `discountPercent` (0 a < 100); un descuento sobre `maxDiscountPercent` exige `sales:discount` (403). 422 con fecha anterior a hoy, sin líneas o un producto inactivo; 400 con más de 100 líneas |
| PUT | `/quotes/{id}` | Mismo cuerpo; solo abiertas (también vencidas: así se renuevan). Reemplaza todas las líneas; la misma `validUntil` se acepta aunque ya pasó. `validUntil` o `terms` nulos conservan lo guardado (`terms: ""` las quita). 409 si está aceptada o rechazada |
| POST | `/quotes/{id}/reject` | `{reason}` → cotización `REJECTED`. 409 si no está abierta |
| POST | `/quotes/{id}/order` | `{customerId?, dueDate, address?, notes?}` → cotización `ACCEPTED` con `convertedType: ORDER`. Crea el pedido con las mismas líneas y medidas y el precio neto de descuento (`unitPrice × (100 − d) / 100`, a 2 decimales); `notes` vacío toma las de la cotización. Un prospecto exige `customerId` (queda asignado a la cotización). 422 si está vencida; 409 si ya no está abierta |
| POST | `/quotes/{id}/sell` | `Idempotency-Key` obligatoria (la de la venta). `{customerId?, payments: [{paymentMethodId, amount, reference?}]}` → `{quote, saleId}`. Venta con los precios y descuentos cotizados en la caja abierta de quien vende (sin aviso de precio cambiado); un prospecto sin `customerId` queda a Consumidor final. Repetir la clave devuelve la misma venta; la clave de una venta de otra cotización → 409; también 409 si el total cambió con los impuestos de hoy (hay que editarla). 422 si está vencida o no hay caja abierta |

Ajustes (`PUT /settings`) agrega `quoteValidityDays` (1 a 365, por defecto 15) y `quoteTerms` (hasta 1000 caracteres); sin dato se conserva el valor. Auditoría: `QUOTE_CREATED`, `QUOTE_UPDATED`, `QUOTE_REJECTED`, `QUOTE_CONVERTED` (con `type` y el pedido o la venta).

Pedidos y cotizaciones (decisión 261): `POST /orders/{id}/deliver` y `POST /quotes/{id}/sell` ya aceptaban varios `payments`; la pantalla ahora los usa (por ejemplo, efectivo + Fiado dentro del cupo).

## Medicamentos (Fase 13-1, decisión 279)

Módulo `MEDICINES` (prendido en Farmacia; cualquier negocio lo puede prender). Las rutas del negocio exigen `module:medicines`.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/products/{id}/medicine` | `products:read` | Ficha del medicamento; **204** si el producto no tiene ficha |
| PUT | `/products/{id}/medicine` | `products:manage` | `{kind, sanitaryRegistration?, cum?, activeIngredients?, dosageForm?, route?, atc?, holder?, saleCondition?, antibiotic?, coldChain?, unitSale?}`. `kind`: MEDICINE, PHYTOTHERAPEUTIC, MEDICAL_DEVICE, COSMETIC, SUPPLEMENT, OTHER. `saleCondition` (OTC, PRESCRIPTION, CONTROLLED, STATE_MONOPOLY) obligatoria en medicamento y fitoterapéutico; se ignora en los demás. ATC J01 → `antibiotic: true`. 422: antibiótico de venta libre, por unidad siendo antibiótico o control especial, CUM sin el formato `expediente-consecutivo`. Auditoría `PRODUCT_MEDICINE_SAVED` |
| GET | `/medicines/catalog?q=` | `products:read` | Hasta 25 presentaciones del catálogo CUM que contienen todas las palabras (nombre, principio activo, CUM, registro, titular; sin tildes) |
| GET | `/medicines/catalog/{cum}` | `products:read` | Una presentación; 404 si no está |

`ProductView` trae `medicine: {kind, saleCondition, activeIngredients, antibiotic, coldChain, unitSale}` o `null`, y `GET /products?search=` también busca por principio activo.

**Catálogo CUM (consola de plataforma, solo administradores):** `GET /platform/cum` → `{total, lastImport}`. Carga por tandas: `POST /platform/cum/imports` `{sourceName?}` → 201 `{id}`; `POST /platform/cum/imports/{id}/rows` `{rows: [{cum, productName, holder?, sanitaryRegistration?, presentation?, atc?, atcDescription?, route?, dosageForm?, activeIngredients, ium?}]}` (1 a 2.000 por tanda, se agregan o actualizan) → `{received}`; `POST /platform/cum/imports/{id}/finish` `{total}` → 409 si no llegaron todas (el catálogo anterior queda igual); si llegaron, quita las presentaciones que no vinieron y registra el evento `CUM_CATALOG_IMPORTED`. Una carga terminada no recibe más tandas (409).

`PUT /products/{id}/medicine` acepta además `tracksLots` (Fase 13-2): medicamento, fitoterapéutico y dispositivo médico controlan lotes siempre; en los demás tipos, si se envía `true`. La respuesta trae `tracksLots`.

## Compras y cuentas por pagar (Fase 13-2, decisión 280)

Parte de la base (cualquier negocio). Permisos: `purchases:read` (Propietario, Administrador, Bodega, Contador), `purchases:receive` (Propietario, Administrador, Bodega), `purchases:pay` (Propietario, Administrador, Contador).

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| POST | `/purchases` | `purchases:receive` (+ `purchases:pay` si es de contado) | Recepción contra factura. `Idempotency-Key` opcional (repetir devuelve la misma). Cuerpo: `{branchId, supplierId, supplierInvoice, invoiceDate, paymentType: PAID\|CREDIT, paymentMethodId?, dueDate?, paymentReference?, checksConfirmed, coldChainTemperature?, notes?, lines: [{productId, unitId?, quantity, unitCost (sin IVA, por la unidad elegida), taxRate?, lotNumber?, expirationDate?, status: ACCEPTED\|REJECTED, rejectReason?, supplierCode?}], documentId?}` (1 a 300 líneas). `documentId`: la factura cargada, que queda como soporte de esa sola compra (409 si ya es de otra); `supplierCode`: el código de la línea en la factura, que se recuerda para ese proveedor. 201 con la recepción. 409: la misma factura del mismo proveedor ya existe (sin distinguir mayúsculas). 422: revisión técnica sin confirmar, fecha de factura futura, ninguna línea aceptada, lote o vencimiento faltante en un producto con `tracksLots`, producto vencido, lote ya registrado con otro vencimiento, rechazo sin motivo, producto de nevera sin temperatura o fuera de 2–8 °C, de contado sin medio, a crédito sin vencimiento o anterior a la factura, en efectivo sin caja abierta o sin efectivo suficiente. Lo aceptado entra al kardex como `PURCHASE` (costo promedio, saldo por lote en `lot_balances`); lo rechazado solo queda registrado. Auditoría `PURCHASE_RECEIVED` |
| POST | `/purchases/documents` | `purchases:import` y `purchases:receive` | Multipart `file`: el XML o el ZIP de la factura electrónica (UBL 2.1, `Invoice` o `AttachedDocument`), máximo 5 MB, reconocido por su contenido. Guarda el archivo como soporte y devuelve el borrador `{documentId, kind, fileName, supplier: {id?, name, documentNumber, verificationDigit, active}, invoiceNumber, invoiceDate, dueDate, paymentType, cufe, subtotal, taxTotal, total, alreadyRegistered, lines: [{lineNo, description, supplierCode, barcode, unitCode, packageUnit, quantity, unitCost (sin IVA, con el descuento de la línea), taxRate, discount, lotNumber, expirationDate, match: {productId, unitId, by: MEMORY\|BARCODE\|SKU\|NAME, lastCost}?, candidates[]}], warnings[]}`. No registra nada. 422: no es XML ni ZIP, XML con DOCTYPE, nota crédito o débito, sin productos. Los archivos que no se usan en una compra se borran a los 2 días. Auditoría `PURCHASE_INVOICE_IMPORTED` |
| POST | `/purchases/documents/scan` | `purchases:scan` y `purchases:receive` | Multipart `files` (decisión 295): hasta 5 fotos JPG/PNG de una misma factura o un PDF de hasta 10 páginas, 10 MB cada uno (reconocidos por su firma). Las fotos se vuelven a dibujar en JPEG de máximo 1.600 px; se guarda la foto, el ZIP de las fotos o el PDF. La IA (Claude Haiku) la lee y devuelve el mismo borrador que el XML (`kind` `IMAGE` o `PDF`, con el aviso "Leída con IA…"). No registra nada. Cuenta 1 en el tope del mes solo si se pudo leer. 422: IA apagada, archivo no válido, más de 5 fotos o 10 páginas, tope del mes, no se pudo leer o no respondió ("No se descontó de tus lecturas"). Auditoría `PURCHASE_INVOICE_SCANNED`. Solo con el adicional Aska (sin él, el permiso no está en el token: 403) |
| GET | `/purchases/documents/scan-usage` | `purchases:scan` | `{available, limit, used}` del mes en la zona del negocio |
| GET | `/purchases/suggestions?branchId=` | `purchases:read` | Decisión 297, "Qué comprar": `{branchId, date, groups: [{supplierId?, supplierName, phone, coverageDays, estimatedTotal, lines: [{productId, sku, name, unitCode, stock, minStock, maxStock, soldLast7, soldLast30, dailyAverage, expired, expiringSoon (60 días), suggested, unitCost, estimatedTotal, lastPurchase}]}]}`. Sugerido = venta diaria (60 % 7 días + 40 % 30 días) × días + mínimo − (existencia − vencido), sin pasar del máximo, hacia arriba. Proveedor de la última compra aceptada; `supplierId` nulo = sin compras |
| PUT | `/purchases/suggestions/suppliers/{supplierId}` | `purchases:receive` | `{days}` de 1 a 120 (15 si no se ha puesto) |
| POST | `/purchases/suggestions/review` | `purchases:read` y `ai:ask` | `{branchId, supplierId?, lines: [{productId, quantity}]}` → `{summary, adjustments: [{productId, quantity, reason}], usage}`. Aska revisa el pedido recalculado por XASKA; solo ajustes de productos del pedido. Tope `PURCHASE_REVIEWS`. Nada se guarda |
| GET | `/purchases/suggestions/review-usage` | `purchases:read` y `ai:ask` | `{available, limit, used}` de las revisiones del mes |
| GET | `/purchases/documents/{id}/file` | `purchases:read` | Descarga el archivo tal como se subió (siempre como adjunto) |
| GET | `/purchases?supplierId=&page=&size=` | `purchases:read` | Las más recientes primero; cada una con `total`, `paid`, `balance`, `overdue`, `rejectedTotal` |
| GET | `/purchases/{id}` | `purchases:read` | `{summary, subtotal, taxTotal, coldChainTemperature, notes, checksConfirmed, lines[], payments[]}` |
| GET | `/purchases/payables?supplierId=` | `purchases:read` | `{totalDue, overdue, dueSoon (7 días), receipts[]}`: facturas con saldo, primero las que vencen antes |
| POST | `/purchases/{id}/payments` | `purchases:pay` | `{amount, paymentMethodId, reference?}`, `Idempotency-Key` opcional. 422 si pasa del saldo o, en efectivo, de lo que hay en la caja abierta de quien paga. En efectivo crea el movimiento de caja `SUPPLIER_PAYMENT` (informe de caja: `cash.supplierPayments`, negativo). Auditoría `SUPPLIER_PAYMENT_CREATED` |

## Lotes y vencimientos (Fase 13-3, decisión 281)

**Ventas:** en un producto con `tracksLots` la salida es FEFO: primero lo que no tiene lote (existencias de antes), luego el lote que vence primero; nunca un lote vencido (422 "está vencido" si solo queda eso). La anulación vuelve a los mismos lotes. `ProductView.medicine` trae `nextExpiration` y `expiringSoon`.

**Documentos de inventario:** cada línea acepta `lotNumber` y `expirationDate` (obligatorio si el lote es nuevo). Entradas (saldo inicial, ajuste IN) de un producto con lotes exigen lote; salidas y traslados sin lote van con FEFO (el traslado lleva cada parte al destino con su lote; lo vencido no se traslada); el conteo cuenta por lote (sin lote = lo que no tiene lote) y un mismo producto puede ir en varias líneas si son lotes distintos. Lote en un producto sin `tracksLots` → 422. Las líneas de `DocumentView` traen `lotNumber` y `expirationDate`; el kardex, `lotNumber`.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| POST | `/inventory/disposals` | `inventory:adjust` | Baja con acta: `{branchId, reason, disposalMethod, witnessName?, notes?, lines}`; movimiento `DISPOSAL`. `DocumentView` trae `disposalMethod` y `witnessName` |
| GET | `/inventory/lots?branchId=&status=EXPIRED\|EXPIRING\|OK&search=&page=&size=` | `inventory:read` | Lotes con existencia, los que vencen primero arriba (`daysLeft`, `status`, `value` al costo promedio) |
| GET | `/inventory/lots/summary?branchId=` | `inventory:read` | `{alertMonths, expiredLots, expiredValue, expiringLots, expiringValue, unlottedProducts}` |
| GET | `/inventory/lots/unlotted?branchId=` | `inventory:read` | Productos con lotes que tienen existencia sin lote |
| GET | `/inventory/lots/product?productId=&branchId=` | `inventory:read` | `{unlotted, lots[]}` |
| GET | `/inventory/lots/trace?productId=&lot=` | `inventory:read` | Trazabilidad: `{onHand, received, sold, entries[{at, branchName, type, quantity, document, party, reason}]}` |
| POST | `/purchases/{id}/returns` | `purchases:receive` | Devolución al proveedor `{reason, lines:[{receiptLineNo, quantity}]}` (unidad de la línea; hasta lo aceptado menos lo devuelto). Movimiento `SUPPLIER_RETURN` del lote recibido; el valor (costo + IVA) baja el saldo (`summary.returnedTotal`, `lines[].returnedQuantity`, `returns[]`). Auditoría `PURCHASE_RETURNED` |

**Ajustes:** `expiryAlertMonths` (1 a 12, por defecto 3).

## Dispensación (Fase 13-4, decisión 282)

Con el módulo `MEDICINES`. Permisos nuevos `pharmacy:dispense` y `pharmacy:records` (46 en total; solo llegan al token con el módulo). Roles del sistema `PHARMACIST` (Director técnico: vender, dispensar, compras sin pagar, inventario, lotes, bajas, reportes, libro) y `PHARMACY_ASSISTANT` (Auxiliar de farmacia: vende y dispensa).

`POST /sales` acepta `dispensation: {prescriptionSeen, prescriberName?, prescriberLicense?, prescriptionDate?, patientDocument?, patientName?}`. Si la venta lleva algo `PRESCRIPTION`, `CONTROLLED` o `STATE_MONOPOLY`: 403 sin `pharmacy:dispense`; 422 sin `prescriptionSeen`; en antibióticos y control especial 422 sin quién firmó, fecha (no futura), documento (3 a 20 letras o números, sin puntos) y nombre del paciente. Pedidos, cotizaciones y cuentas de mesa con algo bajo fórmula → 422 (se vende desde Vender).

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/medicines/dispensing?productIds=` | `sales:create` | Cuáles se venden con fórmula: `[{productId, saleCondition, antibiotic, strict}]` (máx. 200) |
| GET | `/pharmacy/dispensations?from=&to=&antibioticOnly=&search=&page=&size=` | `pharmacy:records` | Libro: venta, fecha, sucursal, quién dispensó, datos de la fórmula, paciente, `voided`, líneas con sus lotes. Por defecto los últimos 30 días |
| GET | `/pharmacy/technical-director` | `settings:read`, `pharmacy:records` o `inventory:read` | `{name, profession: PHARMACIST\|PHARMACY_REGENT\|PHARMACY_TECHNICIAN, license}` |
| PUT | `/pharmacy/technical-director` | `settings:manage` | Con nombre exige profesión y tarjeta profesional. Auditoría `TECHNICAL_DIRECTOR_UPDATED` |

## Mapa de mesas (decisión 284)

`TableView` y `FloorTable` traen `map: {x, y, w, h, shape}` (plano de 100 × 70 unidades; `x`/`y` nulos = sin ubicar; `shape` SQUARE, ROUND o RECT). `TabSummary` trae `state` (ORDERING, KITCHEN, READY, EATING, BILL) y `billRequestedAt`; `TabView`, `billRequestedAt`.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| PUT | `/dining/zones/{id}/layout` | `tables:manage` | `{tables: [{tableId, x, y, w, h, shape}]}`. La mesa se acomoda dentro del plano; redonda y cuadrada quedan igual de anchas que altas; tamaño 4 a 40. 422 si una mesa no es de la zona o la forma no existe. Auditoría `DINING_LAYOUT_UPDATED` |
| GET | `/dining/registers?branchId=` | `tables:manage` | Cajas activas de la sucursal `[{id, name, open}]`, para elegir la de una zona (decisión 285) |
| GET | `/dining/menus?branchId=` | `tables:operate` o `tables:manage` | Cartas por piso de la sucursal (decisión 294): `[{id, branchId, name, cashRegister {id, name}, position, active, categories [{id, name}], products [{id, name}]}]` |
| POST | `/dining/menus` | `tables:manage` y plan Empresa (`plan:zone-registers`) | `{branchId, name, cashRegisterId, categoryIds, productIds}`. Una categoría o producto está en una sola carta por sucursal (si estaba en otra, pasa a esta). Máximo 10 cartas por sucursal. Auditoría `DINING_MENU_CREATED` |
| PUT | `/dining/menus/{id}` | `tables:manage` y plan Empresa | `{name, cashRegisterId, active, position, categoryIds, productIds}`. Auditoría `DINING_MENU_UPDATED`. Inactiva, deja de mandar al cobrar |
| PUT | `/dining/zones/{id}/cash-register` | `tables:manage` | `{cashRegisterId}` (null = la caja de quien cobra). Las mesas de la zona se cobran en esa caja aunque se cobre desde otra; si está cerrada, cobrar da 422. La caja debe ser de la sucursal y estar activa. Auditoría `DINING_ZONE_CASH_REGISTER_UPDATED`. Zonas, salón (`zones[].cashRegister`) y cuenta (`chargeRegister`) traen `{id, name, open}` |
| POST | `/tabs/{id}/bill-request` | `tables:operate` | `{requested}`: marca o desmarca que la mesa pidió la cuenta. Agregar productos lo desmarca. Auditoría `TAB_BILL_REQUESTED` / `TAB_BILL_REQUEST_CLEARED` |

`POST /kitchen/tickets/{id}/status` con `DELIVERED`: quien tiene `kitchen:send` (el mesero) la marca entregada desde cualquier estado (antes solo desde Lista), para las cocinas que solo imprimen la comanda.

## Cajón monedero (decisión 286)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| POST | `/cash/drawer-openings` | `cash:drawer` | `{reason?}` (máx. 200). Exige caja abierta (422 si no). Solo registra `CASH_DRAWER_OPENED` en la auditoría; el cajón lo abre XASKA Impresora. 204. Decisión 352: con `{key, openedAt, reason?}` es una apertura hecha sin internet que se registra al volver la conexión: no exige caja abierta, guarda `offline: true` y la hora (si es creíble: no futura ni de hace más de 7 días) y con la misma `key` no se registra dos veces |

### XASKA Impresora (programa local, `http://127.0.0.1:17777`)

Solo atiende orígenes de XASKA (`https://app.xaska.co`, `https://xaska.co`, `http://localhost:4200`; otros con `-origins`).

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/status` | — | `{app:"xaska-impresora", version, printers:[...], default}` |
| POST | `/print` | `{printer, data (base64 ESC/POS, máx. 1 MB), doc}` | `{ok, printer}`; 422 si la impresora no existe, 502 si Windows no recibió el trabajo |
| POST | `/drawer` | `{printer}` | Manda solo el pulso al cajón (ESC p 0 25 250) |

## Calidad de la droguería (decisión 287)

Todo con `pharmacy:quality` y el módulo Medicamentos. `branchId` opcional (la primera sucursal que atiende).

| Método | Ruta | Notas |
|---|---|---|
| GET | `/pharmacy/quality/today?branchId=` | `{branchId, branches, date, shift, afternoonOpen, points:[{point, morning, afternoon}], missing:["Nevera · mañana"]}` |
| GET | `/pharmacy/quality/points?branchId=` | Puntos de control |
| POST | `/pharmacy/quality/points?branchId=` | `{name, kind: ROOM\|FRIDGE, tempMin, tempMax, humidityMin, humidityMax}` (la nevera no lleva humedad). 409 nombre repetido. Auditoría `QUALITY_POINT_CREATED` |
| PUT | `/pharmacy/quality/points/{id}` | Nombre, rangos y `active` (el tipo no cambia). `QUALITY_POINT_UPDATED` |
| POST | `/pharmacy/quality/readings` | `{pointId, shift: MORNING\|AFTERNOON, temperature, humidity, actionTaken}`. Solo hoy; la tarde desde las 12; fuera de rango exige `actionTaken` (422); repetida 409. Inmutable. `QUALITY_READING_RECORDED` |
| GET | `/pharmacy/quality/readings?branchId=&from=&to=` | Hasta un año (por defecto el mes) |
| GET | `/pharmacy/adverse-events?branchId=&from=&to=` | Por defecto el último año |
| POST | `/pharmacy/adverse-events` | `{occurredOn, patientName, patientDocument?, patientAge?, productId?, productName, lotNumber?, description, serious, reportedOn?, invimaReference?}`. `ADVERSE_EVENT_RECORDED` |
| PUT | `/pharmacy/adverse-events/{id}/report` | `{reportedOn, invimaReference?}` (entre la fecha del evento y hoy). `ADVERSE_EVENT_REPORTED` |
| GET | `/pharmacy/visit-report?branchId=&from=&to=` | Informe para la visita: establecimiento y director técnico, `quality{points, readings, expected, missing, outOfRange}`, `expired`, `expiring`, `disposals`, `receipts`, `dispensations{total, antibiotics, controlled, voided}`, `antibiotics`, `adverseEvents` |

`PHARMACY` ya se elige al crear el negocio y en `PUT /business-profile`. Política de datos 1.2.

## Planes y extras (decisión 288)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| PUT | `/platform/plans/{code}` | Administrador de plataforma | Además `maxRegisters`, `modules[]` y `features[]` (nulos = no cambian). Incluir `AI` (Aska) da 422: es un adicional |
| GET | `/platform/ai-allowances` | Administrador de plataforma | Decisión 295: `[{code, name, monthlyLimit}]`, topes al mes de cada función de Aska (hoy `INVOICE_SCANS`) |
| PUT | `/platform/ai-allowances/{code}` | Administrador de plataforma | `{monthlyLimit}` de 0 a 100.000. Códigos: `INVOICE_SCANS` (295), `QUESTIONS` (296), `PURCHASE_REVIEWS` (297), `DAILY_DIGESTS` (299) y `CATALOG_READS` (300) |
| POST | `/ai/ask` | `ai:ask` | Decisión 296, "Pregúntale a tu negocio": `{question (≤500), history?: [{role: user\|assistant, text, consulted?: [string]}] (≤20; se usan las 8 últimas; decisión 355: en las respuestas de Aska, lo que consultó, para que no se desmienta)}` → `{answer, consulted[] (lo que consultó), usage: {available, limit, used}}`. La IA solo usa consultas de solo lectura y solo las que permiten los permisos de quien pregunta. No se guarda el texto. 422: IA apagada, tope del mes, no pudo responder o no respondió ("No se descontó") |
| GET | `/ai/usage` | `ai:ask` | `{available, limit, used}` de las preguntas del mes |
| GET | `/ai/moments` | `purchases:receive`, `products:manage` o `inventory:read` | Decisión 308: `{hasAi, canBuy, trialAvailable, emptyStock}` para los avisos de Aska en el momento del dolor; no usa la IA. `emptyStock`: al menos 5 productos con inventario y como mucho 1 de cada 5 con existencias (solo con `inventory:read`) |
| GET | `/ai/recap` | `settings:manage` | Decisión 309: "Lo que hiciste con Aska" del mes pasado `{title, from, to, invoices, invoiceLines, products, questions, reviews, digests, minutesSaved, savedLabel}` solo los primeros 7 días del mes y si hubo algo; 204 si no |
| GET | `/ai/trial` | `ai:ask` | Decisión 311: la prueba gratis de Aska en curso `{endsAt, daysLeft, scanned, asked, loaded}` (los tres retos de la bienvenida); 204 si el negocio no está en prueba |
| GET | `/billing/referrals` | `settings:manage` | Decisión 312: "Invita y gana" `{code, link, invited, paid, monthsEarned, list: [{tradeName, status: PENDING\|QUALIFIED, createdAt, qualifiedAt}]}`; el código se crea la primera vez |
| GET/POST/PUT | `/platform/partners`, `/platform/partners/{id}` | administrador | Decisión 312: aliados (contadores y distribuidores) con su código y comisión por pagar |
| GET | `/platform/referrals` | administrador | Decisión 312: negocios que entraron con un código |
| POST | `/platform/referrals/{tenantId}/paid` | administrador | Decisión 312: comisión del aliado pagada `{reference}` |
| GET | `/ai/digest/latest` | `ai:ask` | Decisión 299: el último Resumen del día (hoy o ayer) `{date, headline, points: [{section: SALES\|CASH\|INVENTORY\|MONEY\|FINANCE (decisión 325), tone: good\|warning\|bad\|info, title, detail}], figures: [{label, value}], createdAt, weather: SUNNY\|PARTLY\|CLOUDY\|RAIN\|STORM\|QUIET, forecast, followUps: [string]}` (decisión 307: clima, pronóstico y preguntas solo con `reports:read`) solo con las secciones que permite el rol (ventas: `reports:read`, caja: `cash:read`, inventario: `inventory:read`, plata: `credit:read` o `purchases:read`); 204 si no hay |
| GET/PUT | `/ai/digest/settings` | `ai:ask` y `settings:manage` | `{enabled, sendTime (HH:mm), recipients[] (usuarios además del propietario)}`; GET trae además `limit` y `used` del mes |
| POST | `/ai/catalog/read` | `products:manage` y `ai:ask` | Decisión 300, "Cargar con Aska": multipart `files` (un Excel, CSV o PDF de hasta 20 páginas, un Word `.docx` con fotos —se leen de a 10 con `fromPhoto`, decisión 313— o hasta 10 fotos JPG/PNG; 10 MB c/u), `supplierId?`, `margin?` (0–90, 30 por defecto), `inventory=true` y `branchId` para el inventario del negocio (decisión 306: cada fila trae `quantity` y `stockNote`). No guarda nada → `{rows: [{rowId, description, supplierCode, barcode, listCost, taxRate, match: {productId, sku, name, by: MEMORY\|BARCODE\|SKU\|NAME, currentCost, currentPrice, costLocked} \| null, proposal: {action: CREATE\|UPDATE\|SKIP, sku, name, category, unitCode, taxCode, cost (sin IVA), price, marginPercent}}], units[], taxes[], categories[], pricesIncludeTax, margin, warnings[], usage, photos?: {from, to, total}}`. Las filas sin precio ni costo se conservan con `price` nulo ("Falta el precio", decisión 313); `apply` las rechaza (422) hasta que se escriba. 422 si no hay Aska, tope del mes, archivo no válido o ilegible (no descuenta) |
| POST | `/ai/catalog/apply` | `products:manage` y `ai:ask` | `{supplierId?, branchId?, rows: [{productId? (nulo = crear), sku, name, barcode?, category?, unitCode, taxCode, cost, price, supplierCode?, quantity?}] (1–500)}` → `{report, stocked}`: el reporte del importador de productos y cuántos quedaron con saldo inicial (con cantidades necesita `inventory:adjust`; todo en una transacción) (todo o nada; los existentes conservan nombre, unidad, impuesto y categoría). Con proveedor, recuerda sus códigos |
| GET | `/ai/catalog/usage` | `products:manage` y `ai:ask` | `{available, limit, used}` de las listas leídas del mes |
| POST | `/ai/expenses/read` | `ai:ask` y (`expenses:manage` o `cash:operate`) | Decisión 325, "Leer con Aska" en el gasto: multipart `file` (foto JPG/PNG o PDF de hasta 5 páginas; 10 MB). No guarda nada → `{amount, date, categoryId, categoryName, supplierId (proveedor activo con ese NIT/cédula o nombre exacto), supplierName, supplierDocument, reference, note, warnings[], usage}`; lo que no se vio va nulo (una fecha futura no se pone). Tope propio al mes `EXPENSE_READS` (100; 10 en la prueba). 422 sin Aska, tope del mes, archivo no válido o recibo ilegible (no descuenta) |
| GET | `/ai/expenses/usage` | `ai:ask` y (`expenses:manage` o `cash:operate`) | `{available, limit, used}` de los recibos leídos del mes |
| GET | `/public/pricing` | Público | Decisión 303: `{plans[], addons[] (a la venta), trialDays}` para la página de precios; caché 5 min |
| GET | `/billing/qr` | `settings:manage` | El QR del banco (imagen) para pagar por Bre-B |
| PUT / DELETE | `/platform/billing/breb/qr` | Administrador de plataforma | Multipart `file` (PNG o JPG hasta 2 MB), se guarda tal cual; `breb.hasQr` |
| GET | `/ai/teaser` | `inventory:read` o `reports:read` | Decisión 302, "Aska encontró…" para quien no tiene Aska: `{show, lowStock, slowProducts, slowValue, canBuy}` (no usa la IA) |
| GET | `/billing` | `settings:manage` | Decisión 302: `{plans[] (activos, no anteriores), addons[] (a la venta), breb: {key, holderName, bankName, notes, ready}, subscription, requests[] (últimos 20)}`. Las rutas `/billing/**` funcionan con el plan vencido |
| POST | `/billing/requests` | `settings:manage` | `{planCode?, billingCycle, periods (1–12 meses o 1–3 años), addons: [{code, quantity}]}` → pedido con `reference` (XK + 6) y `amount` calculado en el servidor; vale 3 días y cancela el pedido anterior sin pagar. 422 sin llave Bre-B, plan sin precio o adicional que ya trae el plan |
| DELETE | `/billing/requests/{id}` | `settings:manage` | Cancela un pedido sin comprobante |
| POST | `/billing/requests/{id}/proof` | `settings:manage` | Multipart `file` (JPG, PNG o PDF hasta 8 MB): Aska lo revisa (`check: {readable, amount, reference, date, destination, successful, amountOk, referenceOk, destinationOk, note}`) y queda `SENT` |
| POST | `/billing/ai-trial` | `settings:manage` | Prueba gratis de Aska: 14 días, una vez por negocio, con los topes `trial_limit` → la suscripción. 422 si ya la usó o ya tiene Aska |
| GET | `/platform/billing/requests?status=` / `/platform/billing/pending` | Administrador de plataforma | Pedidos (por estado) y cuántos hay por revisar |
| GET | `/platform/billing/requests/{id}/proof` | Administrador de plataforma | El comprobante |
| POST | `/platform/billing/requests/{id}/approve` / `/reject` `{reason}` | Administrador de plataforma | Aprobar: registra el pago del plan (si lo trae) y suma los meses de cada adicional, todo o nada; correo al dueño. Rechazar: correo con el motivo |
| GET/PUT | `/platform/billing/breb` | Administrador de plataforma | `{key, holderName, bankName, notes}`; `ready` si hay llave y titular |
| GET / PUT | `/platform/billing/addons[/{code}]` | Administrador de plataforma | `{name, description, monthlyPrice (nulo = no se vende), active}` |
| POST | `/ai/digest/run` | `ai:ask` y `settings:manage` | Arma y envía el resumen ahora (reemplaza el del día). 422 si no hay Aska, tope del mes o la IA no respondió |
| PUT | `/platform/tenants/{tenantId}/subscription/extras` | Administrador de plataforma | `{modules[], features[], branches, registers, users, invoiceScans? (0–10.000, decisión 295), note?, until?}`. Se suman al plan; `until` futuro o nulo (sin fin). Evento `SUBSCRIPTION_EXTRAS_CHANGED` |
| GET | `/subscription` y `/platform/tenants/{id}/subscription` | — | Traen `entitled{maxBranches, maxUsers, maxRegisters, modules, features, maxInvoiceScans}`, `extras` (sin `note` para el negocio), `usage.registers`, `usage.invoiceScans` (facturas leídas con IA este mes) y `priceLockedUntil` |
| GET/PUT | `/business-profile` | — | Traen `allowedModules` y `planName`; PUT da 422 si se prende un módulo que el plan no incluye |

Funciones (`features`): `PURCHASES`, `DIRECT_PRINT`, `AUDIT`, `TRANSFERS`, `ZONE_REGISTERS` y el adicional `AI` (Aska, solo como extra; `entitled.maxInvoiceScans` es 0 sin él); en el token, `plan:purchases`, `plan:direct-print`… `POST /cash-registers` y activar una caja dan 422 al pasar el límite de cajas.

## Gastos (Finanzas parte A, decisión 320)

Un gasto pagado con un medio que entra al efectivo sale de la caja abierta de quien lo registra; con otro medio no toca la caja. Los egresos manuales de caja sin clasificar salen en el listado con `unclassified: true`, sin `number` y con el `id` del movimiento de caja.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/expense-categories?includeInactive=` | `expenses:read`, `expenses:manage` o `cash:operate` | `[{id, name, active, sortOrder}]` |
| POST | `/expense-categories` | `expenses:manage` | `{name}`. 409 si el nombre ya existe (sin distinguir mayúsculas); máximo 60 |
| PUT | `/expense-categories/{id}` | `expenses:manage` | `{name?, active?}`: renombrar, apagar o prender |
| GET | `/expenses?from=&to=&categoryId=&branchId=&supplierId=&paymentMethodId=&source=&unclassified=&includeVoided=&q=&page=&size=` | `expenses:read` | Sin fechas, del día 1 del mes a hoy. `source`: `CASH` u `OTHER`. `q` busca en la nota y la referencia. Cada gasto: `{id, number, date, categoryId, categoryName, branchId, branchName, supplierId, supplierName, amount, paymentMethodId, paymentMethodName, fromCash, cashSessionOpen, reference, note, status (ACTIVE o VOID), voidReason, unclassified, hasDocument, createdByName, createdAt}` |
| GET | `/expenses/summary` (mismos filtros, sin `includeVoided`) | `expenses:read` | `{from, to, total, count, cashTotal, otherTotal, unclassifiedCount, unclassifiedTotal, byCategory[{categoryId, name, total, count}], byMethod[]}`; los anulados nunca suman |
| GET | `/expenses.csv` (mismos filtros) | `expenses:read` | Para Excel, máximo 20.000 filas. Auditoría `REPORT_EXPORTED` |
| GET | `/expenses/{id}` | `expenses:read` | El gasto |
| POST | `/expenses` | `expenses:manage` o `cash:operate` | `{amount, categoryId, paymentMethodId, branchId?, date?, supplierId?, reference?, note?}`, `Idempotency-Key` opcional. En efectivo: la sede y la fecha son las de la caja (422 sin caja abierta o si pasa de lo que hay); crea el movimiento `EXPENSE`. Con otro medio: `branchId` obligatorio y `date` no futura. Con solo `cash:operate`, 403 si no es en efectivo |
| PUT | `/expenses/{id}` | `expenses:manage` | `{categoryId, date?, supplierId?, reference?, note?}`. La fecha de un gasto en efectivo no cambia (422) |
| POST | `/expenses/{id}/void` | `expenses:manage` | `{reason}`. Si salió de una caja crea `EXPENSE_VOID`; 422 si esa caja ya se cerró. 409 si ya estaba anulado |
| POST | `/expenses/unclassified/{movementId}/classify` | `expenses:manage` | `{categoryId, supplierId?, note?}`: crea el gasto de un egreso de caja de antes, sin mover la caja. 409 si ya se clasificó |
| POST | `/expenses/{id}/document` | `expenses:manage` o `cash:operate` | Multipart `file`: JPG, PNG o PDF de hasta 5 MB. Lo sube quien registró el gasto o quien tiene `expenses:manage`; reemplaza el anterior |
| GET | `/expenses/{id}/document` | `expenses:read` | Descarga el soporte (siempre como adjunto) |

Informe de caja: `cash.expenses` es ahora el neto de `EXPENSE` y `EXPENSE_VOID`.

## Gastos fijos (Finanzas parte A2, decisión 321)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/recurring-expenses` | `expenses:read` | Todos, primero los prendidos: `{id, name, categoryId, categoryName, branchId, branchName, supplierId, supplierName, amount, paymentMethodId, paymentMethodName, fromCash, frequency (MONTHLY o BIWEEKLY), dayOfMonth, startsOn, note, active, nextDue}` |
| GET | `/recurring-expenses/due` | `expenses:read` | `{count, overdueCount, total, items[{recurringId, name, dueDate, overdue, daysUntil, frequency, …lo sugerido}]}`: fechas sin pagar ni saltar de los prendidos, de 3 meses atrás a 7 días adelante, de la más antigua a la más reciente |
| POST | `/recurring-expenses` | `expenses:manage` | `{name, amount, categoryId, branchId, paymentMethodId, frequency, dayOfMonth (1–31, solo MONTHLY), startsOn?, supplierId?, note?}`. 409 si el nombre ya existe; máximo 100 |
| PUT | `/recurring-expenses/{id}` | `expenses:manage` | Lo mismo más `active` (apagar o prender). Lo ya pagado no cambia |
| POST | `/recurring-expenses/{id}/pay` | `expenses:manage` | `{dueDate, amount?, paymentMethodId?, branchId?, date?, supplierId?, reference?, note?}`, `Idempotency-Key` opcional. Lo vacío se toma del gasto fijo; crea el gasto con las reglas de `POST /expenses`. 422 si la fecha no le toca o falta más de una semana; 409 si ya se pagó o se saltó |
| POST | `/recurring-expenses/{id}/skip` | `expenses:manage` | `{dueDate}`: "este mes no". 409 si ya se pagó o se saltó |
| DELETE | `/recurring-expenses/{id}/skip/{dueDate}` | `expenses:manage` | Deshace el salto; 404 si no estaba saltada |

## Retenciones (Finanzas parte B, decisión 322)

Medio de pago `WITHHOLDING` ("Retención", no mueve la caja). En `POST /sales`, `POST /quotes/{id}/sell` y `POST /orders/{id}/deliver`, la línea de pago con ese medio lleva `withholdings: [{type, rate?, base?, amount?}]` (`type`: RETEFUENTE, RETEICA o RETEIVA; la suma debe dar el `amount` de la línea). En `POST /orders/{id}/payments`, `withholdings` acompaña al abono y `amount` es lo que pagó el cliente. Sin `finance:manage` solo valen las de la ficha del cliente (403 si no está), con su tarifa y la base que calcula el servidor (422 si el valor no cuadra). `OrderView` trae `pendingTaxBase`, `pendingIva` y por línea `taxBase` e `iva`; `QuoteView` trae `taxBase` e `iva` por línea.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/customers/{id}/withholdings` | `finance:read`, `sales:create`, `orders:create` o `parties:read` | Las habituales: `[{type, rate}]` |
| PUT | `/customers/{id}/withholdings` | `finance:manage` | `{items: [{type, rate}]}` (reemplaza; vacío = ninguna) |
| GET | `/withholdings?from=&to=&customerId=&type=&certificate=&includeVoided=&page=&size=` | `finance:read` | `certificate`: PENDING o RECEIVED. Cada una: `{id, date, customerId, customerName, customerDocument, type, base, rate, amount, origin, saleId, orderId, reversal, voided, certificateReceived, certificateNote, certificateAt, createdByName, createdAt}` |
| GET | `/withholdings/summary` (mismos filtros) | `finance:read` | `{total, count, pendingCertificates, pendingTotal, byType[], byCustomer[{customerId, name, document, total, count, pendingCertificates, pendingTotal}]}`; sin las de ventas anuladas |
| GET | `/withholdings.csv` | `finance:read` | Para Excel. Auditoría `REPORT_EXPORTED` |
| POST | `/withholdings/certificate` | `finance:manage` | `{ids[], received, note?}` (hasta 500). 422 con una reversa o una de venta anulada |

## Estado de resultados (Finanzas parte C, decisión 323)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/finance/income-statement?from=&to=&branchId=` | `finance:read` | Sin fechas: el mes actual hasta hoy (máximo 400 días). `{branchId, branchName, current, previous, lastYear, unpaidRecurring{count, total}}`; cada periodo trae `{from, to, salesCount, salesTotal, tax, netSales, cost, grossProfit, grossMargin, expenses[{categoryId, name, amount}], expensesTotal, operatingProfit, operatingMargin, withheld, hasData}`. `previous` y `lastYear` son nulos si no tienen datos; `withheld` es nulo con `branchId` |
| GET | `/finance/income-statement.csv` (mismos parámetros) | `finance:read` | Para Excel. Auditoría `REPORT_EXPORTED` |

## Tablero de Finanzas (parte D, decisión 324)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/finance/dashboard` | `finance:read` | El mes en curso hasta hoy, todo el negocio: `{from, to, netSales, grossProfit, operatingProfit, flow{in, out, net, byMethod[{paymentMethodId, name, cash, in, out, net}]}, balances{creditOwed, creditCustomers, ordersOwed, openOrders, suppliersOwed, suppliersOverdue, suppliersDueSoon}, expenses{thisMonth, lastMonth, changePercent, top[], unpaidRecurring, unpaidRecurringTotal}, breakEven{basis (LAST_MONTH, RECURRING o nulo), monthlyExpenses, grossMargin, perMonth, perDay, averageDailySales, monthSales, monthTarget}}` |

## Costos con IVA (decisiones 348–349)
| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/products/cost-review` | `products:manage` | Productos activos con IVA y costo: `{productId, sku, name, taxRate, cost, costWithoutTax, salePrice, marginNow, marginFixed, soldLines, purchased, suspicious}` |
| POST | `/products/cost-review/remove-tax` | `products:manage` | `{productIds}` (1 a 500) → `{products, saleLines}`. Le quita el IVA al costo del producto y al de sus ventas; `COST_CHANGE` en el kardex si el costo lo maneja el inventario; auditoría `PRODUCT_COST_TAX_REMOVED` |

El Excel de productos (`/products/import`) toma la columna `costo` con IVA si `costsIncludeTax` está encendido.

