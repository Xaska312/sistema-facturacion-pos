# Lista de pruebas manuales

_POS Híbrido · revisión antes de abrir a clientes (QA 7-6d)_

Esta lista cubre lo que las pruebas automáticas no pueden ver: el lector de códigos y la impresora reales, el correo que llega a la bandeja, la tablet en el mostrador, y lo que siente una persona usando el sistema.

Hazla en el servidor de pruebas (o en tu PC con docker compose), nunca con datos de clientes. Marca cada casilla cuando el resultado sea el esperado; si no, anótalo en Hallazgos (al final) y toma una captura.

Las referencias entre corchetes (por ejemplo [UI-6]) son los hallazgos del QA que esa prueba confirma (docs/QA.md).

**Fecha:** ____ · **Versión / commit:** ____ · **Probado por:** ____ · **Equipo y navegador:** ____

## Antes de empezar

- Dos navegadores (por ejemplo Chrome y Edge) o una ventana de incógnito, para tener dos usuarios a la vez.
- Un correo real tuyo para registrarte y otro para invitar (o Mailpit en http://localhost:8025 si pruebas en tu PC).
- Lector de códigos de barras USB, impresora térmica (58 u 80 mm) si la vas a ofrecer, y una tablet o celular.
- Cinco productos de prueba: uno con código de barras, uno con presentación (caja x12), uno por peso (KG), uno sin control de inventario y uno con precio en una lista especial.

## 1. Cuenta, correo y sesión

_Cualquier persona_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 1 | Registrarse con un correo real. | Llega "Confirma tu correo" (revisar también Spam). Sin confirmar, no deja crear el negocio y muestra el aviso para reenviar. |
| ☐ | 2 | Abrir el enlace del correo. | Dice que el correo quedó confirmado y ya deja crear el negocio. Abrir el mismo enlace otra vez: "El enlace no es válido o ya venció". |
| ☐ | 3 | Escribir mal la contraseña 5 veces. | Al quinto intento la cuenta queda bloqueada 15 minutos, con un mensaje claro. |
| ☐ | 4 | "¿Olvidaste tu contraseña?" y cambiarla desde el correo. | Llega el enlace; con la clave nueva se entra, la sesión abierta en el otro navegador se cierra al renovarse (a más tardar en 15 minutos) y llega el aviso "Tu contraseña cambió". |
| ☐ | 5 | Copiar la dirección de una pantalla interna (por ejemplo Reportes), cerrar sesión y pegarla. | Pide iniciar sesión (y elegir negocio) y luego abre esa misma pantalla. [UI-11] |
| ☐ | 6 | Dejar la app abierta más de 15 minutos sin usarla y luego navegar. | Sigue funcionando sin pedir la contraseña (la sesión se renueva sola). |
| ☐ | 7 | Con el Wi-Fi apagado, intentar guardar algo. | Aviso de sin conexión; al volver la conexión se puede reintentar sin haber perdido la sesión. [SEG-7] |

## 2. Negocio, usuarios y ajustes

_Dueño_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 8 | Crear el negocio y seguir "Primeros pasos". | Cada paso lleva a la pantalla correcta y se marca al completarlo. |
| ☐ | 9 | En Ajustes: nombre, NIT, pie del tiquete, descuento máximo e "IVA incluido". | Se guardan y se reflejan en el tiquete y en el POS. |
| ☐ | 10 | Crear una segunda sucursal y una segunda caja. | Aparecen en Sucursales y Cajas; la caja nueva aparece al abrir caja en el POS. |
| ☐ | 11 | Invitar a un usuario como Cajero. | Llega el correo de invitación con el nombre del negocio; el enlace en pantalla también sirve (para WhatsApp). |
| ☐ | 12 | "Reenviar" la invitación de inmediato y después de un minuto. | De inmediato: pide esperar. Después: llega un enlace nuevo y el viejo deja de servir. |
| ☐ | 13 | Aceptar la invitación con la cuenta invitada. | Entra al negocio con el rol asignado; en Usuarios aparece activo. |
| ☐ | 14 | Desactivar a ese usuario mientras tiene la app abierta. | Pierde el acceso a ese negocio a más tardar en 15 minutos (al renovarse su sesión) y no puede volver a entrar. |
| ☐ | 15 | Crear un rol propio (por ejemplo Supervisor) con pocos permisos y asignarlo. | El usuario solo ve las opciones de esos permisos. |

## 3. Productos

_Dueño o Bodeguero_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 16 | Crear un producto con código de barras leyéndolo con el lector. | El código queda en el campo; el Enter del lector NO guarda el producto a medio llenar. [UI-1] |
| ☐ | 17 | Agregar una presentación "Caja x12" con su propio código y precio. | En el POS, leer el código de la caja agrega 1 CJ con el precio de la caja. |
| ☐ | 18 | Escribir precios como "2.500" y "$ 12.000". | Se entienden como dos mil quinientos y doce mil; al salir del campo se ven con puntos de miles. [DIN-1] |
| ☐ | 19 | Cambiar algo y salir sin guardar (otro menú o cerrar la pestaña). | Pregunta "Cambios sin guardar"; "Seguir aquí" conserva lo escrito. [UI-7] |
| ☐ | 20 | Quitar "Controla inventario" a un producto con existencias. | No lo deja: explica que primero hay que dejar las existencias en cero. [INV-3] |
| ☐ | 21 | Importar la plantilla CSV con una fila mal, corregirla en Excel y volver a elegir el mismo archivo. | La primera vez muestra la fila con error; la segunda lee el archivo corregido e importa. [UI-12] |
| ☐ | 22 | Abrir el CSV de la plantilla en Excel. | Tildes y ñ se ven bien; columnas separadas. |

## 4. Inventario

_Bodeguero_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 23 | Saldo inicial de 3 productos con su costo. | Existencias muestra las cantidades y el valor; el kardex muestra "Saldo inicial". |
| ☐ | 24 | Ajuste: leer el mismo código 3 veces seguidas, rápido. | Una sola línea con cantidad 3 (no tres líneas ni códigos pegados). [UI-6] |
| ☐ | 25 | Traslado de 5 unidades a la otra sucursal. | Baja en el origen y sube en el destino al instante; dos movimientos en el kardex. |
| ☐ | 26 | Conteo físico: agregar un producto, vender 2 unidades en el POS (otro navegador) y registrar el conteo con lo que había. | La existencia final descuenta las 2 vendidas (el conteo no las "devuelve"). [INV-2] |
| ☐ | 27 | Conteo: cambiar de sucursal después de agregar productos. | La columna "En sistema" se actualiza con la nueva sucursal. |
| ☐ | 28 | Poner mínimo a un producto por debajo de su existencia. | Aparece en alertas del inicio y como "Bajo mínimo" en Existencias. |
| ☐ | 29 | Intentar una salida mayor que la existencia. | No deja: "Existencias insuficientes" con el disponible. |

## 5. Caja y punto de venta

_Cajero (en la tablet o el PC del mostrador)_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 30 | Abrir caja con base "50.000". | Queda abierta con $ 50.000 (no $ 50). [DIN-1] |
| ☐ | 31 | Vender leyendo códigos; "2*" + código; buscar con F2; cobrar con F4. | Cantidades y totales correctos; F4 abre el cobro con el total. |
| ☐ | 32 | Cobrar en efectivo con $ 20.000 una venta de $ 13.500. | Cambio $ 6.500, sin centavos; el tiquete dice lo mismo. [DIN-2] |
| ☐ | 33 | Pago mixto: parte tarjeta (con referencia) y parte efectivo. | Tarjeta no puede pasar del total; el cambio solo sale del efectivo. |
| ☐ | 34 | Con el cobro abierto, leer un código con el lector. | NO registra la venta ni cambia el monto: avisa y deja el monto como estaba. [UI-2] |
| ☐ | 35 | Hacer doble clic rápido en "Registrar venta". | Una sola venta (un solo consecutivo POS-n). [UI-3] |
| ☐ | 36 | Imprimir el tiquete en 58 y en 80 mm. | Se lee completo, sin cortes; nombre del negocio, NIT y pie correctos. |
| ☐ | 37 | Con productos en el carrito, ir a otra pantalla o cerrar la pestaña. | Pregunta antes de salir; "Seguir aquí" conserva el carrito. [UI-7] |
| ☐ | 38 | Registrar un egreso mayor que el efectivo de la caja. | No lo deja, sin decir cuánto hay (cierre ciego). [DIN-4] |
| ☐ | 39 | Cerrar caja contando $ 1.000 de menos. | El cajero NO ve el esperado al contar; el informe Z muestra el faltante a quien tiene permiso de auditar caja. |
| ☐ | 40 | Abrir el POS con el servidor apagado. | Muestra "Reintentar", no "Abrir caja". [UI-5] |

## 6. Ventas, anulaciones y reportes

_Dueño o Contador; las anulaciones (42 y 43), solo el Dueño: el Contador no tiene el permiso de anular._

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 41 | Buscar una venta por número (POS-3 o 3) y reimprimirla. | Aparece y el tiquete es igual al original. |
| ☐ | 42 | Anular una venta en efectivo con la caja abierta. | Pide motivo; el efectivo se devuelve en esa caja y la existencia vuelve. |
| ☐ | 43 | Con tu propia caja abierta, anular una venta de una caja ya cerrada. | El efectivo se devuelve en tu caja abierta; el informe de la caja cerrada no cambia y la anulación aparece aparte. Sin caja abierta, pide abrirla. [DIN-3] |
| ☐ | 44 | Tablero e informes de "Hoy" pasadas las 7 p. m. | Cuentan las ventas del día de Colombia (no las pasa a mañana). [DIN-6] |
| ☐ | 45 | Descargar CSV de ventas y de productos y abrirlos en Excel. | Tildes bien, números con coma decimal, todas las filas. [DIN-5] |
| ☐ | 46 | Auditoría: buscar el cambio de precio y la anulación hechos antes. | Aparecen con quién, cuándo y el antes/después. |

## 7. Lo que ve cada rol

_Un usuario por rol (la prueba automática ya lo cubre; aquí, una mirada rápida)_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 47 | Cajero. | Vende y opera su caja; no ve Reportes, Auditoría, Historial de caja ni Usuarios. |
| ☐ | 48 | Vendedor. | Abre su propia caja y vende; consulta clientes pero no los crea. |
| ☐ | 49 | Bodeguero. | Productos e inventario; no ve Vender ni Mi caja. |
| ☐ | 50 | Contador. | Ventas, historial de caja, reportes y auditoría; no vende ni administra usuarios. |
| ☐ | 51 | Escribir a mano la dirección de una pantalla sin permiso. | Muestra "No tienes permiso para ver esto". |

## 8. Varios negocios y plataforma

_Dueño con dos negocios · Administrador de plataforma_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 52 | Con dos negocios: abrir A en una pestaña y cambiar a B en otra; volver a la primera y guardar algo. | Avisa que cambiaste de negocio y NO guarda en el negocio equivocado. [SEG-2] |
| ☐ | 53 | Buscar en B un producto o venta que solo existe en A. | No aparece. |
| ☐ | 54 | Plataforma: suspender un negocio con un motivo. | Le llega el correo al dueño; sus usuarios pierden el acceso con un mensaje claro. |
| ☐ | 55 | Reactivarlo. | Llega el aviso; los usuarios vuelven a entrar y sus datos están intactos. |
| ☐ | 56 | Eventos de seguridad. | Se ven los bloqueos y los inicios de sesión fallidos de las pruebas anteriores. |

## 9. Dispositivos y presentación

_Cualquier persona_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 57 | POS en tablet horizontal. | Todo cabe sin desplazarse; botones fáciles de tocar; el teclado en pantalla no tapa el cobro. |
| ☐ | 58 | App en el celular (menú, productos, reportes). | Se usa sin zoom; el menú se abre con el botón. |
| ☐ | 59 | Modo oscuro. | Todo legible: tablas, diálogos, tiquete en pantalla y gráficos. |
| ☐ | 60 | Manual de uso (/manual) desde la ayuda "?" de una pantalla. | Abre en otra pestaña en la sección correcta; el buscador encuentra palabras sin tildes. |

## 10. Antes de abrir (en el servidor)

_Tú, al desplegar_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 61 | Prueba de carga contra el servidor de pruebas (loadtest/README.md). | APROBADA con 50 tiendas. |
| ☐ | 62 | Respaldo diario. | Hay un respaldo de hoy en Google Drive y la restauración de prueba semanal terminó bien. |
| ☐ | 63 | Correos reales con Resend. | Llegan a Gmail y Outlook sin caer en Spam (dominio verificado). |
| ☐ | 64 | JWT_SECRET y contraseñas de producción nuevas. | Ninguna es la de desarrollo ni se compartió por chat. |
| ☐ | 65 | https y dominio. | El candado aparece; http redirige a https. |

## 11. Restaurante (Fase 12 y decisiones 284–286)

_Dueño, mesero, cocina y cajero · computador de caja con Windows, impresora térmica y cajón_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 66 | Configurar zonas y mesas, y el **Plano** de una zona (arrastrar, forma y tamaño). | En Mesas se ven en su lugar en el computador, la tablet y el celular. |
| ☐ | 67 | Una mesa de principio a fin: pedir, enviar a cocina, listo, entregada, "Pidió la cuenta", cobrar por partes con propina. | Los colores cambian solos en todos los equipos; cada cobro es una venta con su tiquete. |
| ☐ | 68 | Dos pisos: zona Piso 2 con su caja; cobrar una mesa del Piso 2 desde la caja del Piso 1. | La venta queda en la caja del Piso 2; con esa caja cerrada no deja cobrar. |
| ☐ | 69 | Instalar XASKA Impresora, imprimir la prueba, cobrar en efectivo y con tarjeta, reimprimir y "Abrir cajón". | Imprime sin la ventana; el cajón abre solo con efectivo o con el botón; el antivirus no lo bloquea. |

## 12. Droguería (Fase 13)

_Dueño, Director técnico y Auxiliar de farmacia_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 70 | Ficha de un medicamento buscándolo en el catálogo CUM. | Se llenan registro INVIMA, principio activo, forma y condición de venta. |
| ☐ | 71 | Recepción de una compra con lote, vencimiento y nevera; devolución al proveedor. | Entra al inventario por lote; lo rechazado no entra; la devolución sale del lote correcto. |
| ☐ | 72 | Vender un antibiótico. | Pide la fórmula y sus datos; sale del lote que vence primero; queda en el libro de dispensación. |
| ☐ | 73 | Dar de baja un vencido e imprimir el acta. | El acta trae lote, vencimiento, disposición final y el Director técnico. |
| ☐ | 74 | Temperatura mañana y tarde (una fuera de rango), un evento adverso y el informe para la visita. | La fuera de rango pide la acción; el informe trae todo y se guarda en PDF. |

## 13. Planes (decisión 288)

_Administrador de plataforma y un dueño de prueba_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 75 | Pasar un negocio a Emprende y entrar con el dueño. | Sin Auditoría ni Compras; Mesas en gris en Ajustes; no deja crear una segunda caja. |
| ☐ | 76 | Darle extras desde la consola (un módulo, una función y una caja) y volver a entrar. | Aparece lo dado; el negocio ve los extras en Ajustes → Suscripción, sin la nota interna. |
| ☐ | 77 | Un negocio con plan Básico o Pro (anterior). | Tiene todo y en Ajustes dice hasta cuándo se mantiene su precio. |

## 14. Documentos, celular, sin internet y costo (decisiones 326–334)

_Dueño y un cajero, con la impresora térmica y un celular_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 78 | Ajustes → Recibo: escribir el encabezado (NIT, dirección y celular en renglones) y guardar. | Sale debajo del nombre del negocio en el tiquete (pantalla, térmica e imagen), el pedido, la cotización y el informe de caja; Inicio deja de recordarlo. |
| ☐ | 79 | Abrir una venta en Ventas y tocar Enviar → Imagen del tiquete (en el celular y en el PC). | Botones ordenados; la imagen es igual al tiquete con el logo; en el celular abre el menú de compartir, en el PC descarga el PNG. |
| ☐ | 80 | Encabezado y consola de plataforma en el celular. | Un solo logo, el perfil siempre a la vista; en la consola el dock con "Más". |
| ☐ | 81 | Crear un tercero o una sede en el Tolima. | Están los 47 municipios (Piedras, Espinal, Mariquita…). |
| ☐ | 82 | Con la caja abierta, desconectar el wifi y vender con el lector, con F2 y en efectivo. | "Sin conexión. Sigues vendiendo…"; el tiquete sale con `CAJA-1-SC0001` y "Pendiente de enviar". Fiado, retención y cliente distinto de Consumidor final avisan que necesitan internet. |
| ☐ | 83 | Intentar cerrar la caja con ventas sin enviar; luego reconectar. | No deja cerrar; al volver el internet las ventas se envían solas y aparecen en Ventas con su número oficial y "Vendida sin conexión". |
| ☐ | 84 | En la imagen de producción: con la caja abierta, quitar el internet, cerrar y volver a abrir el navegador. | Abre directo en Vender sin conexión; al volver el internet se renueva la sesión y se envían las ventas. Después de cerrar la caja ya no abre sin internet. |
| ☐ | 85 | Publicar una versión nueva con equipos abiertos. | Sale "Hay una versión nueva de XASKA" con Actualizar; no recarga sola. |
| ☐ | 86 | Cambiar el costo de un producto con ventas y revisar su kardex. | Se guarda; muestra el margen y, si bajó, sugiere el precio; el kardex tiene "Cambio de costo" con antes y después; las ventas pasadas no cambian. |

## 15. Componentes propios y pendientes de noviembre (decisiones 335–345)

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 87 | Recorrer Vender, Productos, Clientes y Ajustes en claro y oscuro: abrir un diálogo, confirmar una anulación, ver un aviso, abrir el menú del usuario y pasar de página. | Todo se ve como antes, con esquinas más redondas; los botones se hunden y rebotan; Esc cierra; el foco queda en el diálogo y vuelve al botón al cerrar. |
| ☐ | 88 | En el computador de la caja con XASKA Impresora: en Vender pulsar F8; en Ajustes → Impresora cambiarla a F9 y luego a "Ninguna". | F8 abre el cajón (como "Abrir cajón", que muestra la tecla); después F9; con "Ninguna" ninguna tecla lo abre. Con el cobro abierto la tecla no hace nada. |
| ☐ | 89 | Entrar con la misma cuenta en el PC y en el celular; en el PC: menú del usuario → "Cerrar sesión en los otros equipos". | Pide confirmar y avisa "Se cerró 1 sesión…"; el PC sigue trabajando; en el celular, a los pocos minutos, pide iniciar sesión de nuevo. |
| ☐ | 90 | Ajustes → Fiados: cambiar el mensaje con {cliente} y {saldo}, guardar; en Fiados tocar "Recordar" (también como cajero). Luego "Volver al mensaje de siempre". | La vista previa cambia mientras se escribe; WhatsApp abre con el mensaje nuevo y los datos del cliente; al restaurar vuelve el mensaje de siempre. |
| ☐ | 91 | Abrir `https://app.xaska.co/robots.txt` y `/sitemap.xml`; compartir el enlace de precios por WhatsApp. | Abren como texto y XML; la vista previa muestra el logo y la descripción de XASKA POS. |

## 16. Costo con IVA, sin internet, novedades y Aska (decisiones 346–359)

_Dueño y un cajero, con XASKA Impresora y cajón; XASKA IA activo_

| OK | # | Prueba | Resultado esperado |
|---|---|---|---|
| ☐ | 92 | Crear un producto con IVA 19 %, precio $6.800 y costo $5.650 (como lo cobra el proveedor). | La ficha muestra el costo sin IVA (unos $4.748), la ganancia de $966 por unidad, 20,4 % sobre el costo y margen 16,9 %. |
| ☐ | 93 | Productos → "Revisar costos con IVA": marcar uno sospechoso y "Quitar el IVA". | El costo baja, el kardex tiene "Cambio de costo … al quitarle el IVA" y la utilidad de sus ventas pasadas sube en Reportes. |
| ☐ | 94 | En un diálogo (cierre de caja, producto) tocar los campos con el dedo en el celular y con el mouse. | Reciben el foco y se puede escribir sin usar Tab. |
| ☐ | 95 | Con la caja abierta y XASKA Impresora, desconectar el wifi y tocar "Abrir cajón" (y F8). Reconectar. | El cajón abre sin internet; al volver la conexión la apertura aparece una sola vez en Auditoría con "sin conexión" y la hora en que pasó. |
| ☐ | 96 | Sin internet, en Vender (tablet o celular) tocar categorías y productos de la cuadrícula. | Se ven los productos y las categorías de la copia y se agregan al carrito; al reconectar la pestaña se recarga. |
| ☐ | 97 | Después de desplegar, entrar a Inicio. | Sale la tarjeta "Nuevo" con la última novedad; "Entendido" la esconde; en el menú del usuario, "Novedades" las muestra todas. |
| ☐ | 98 | Abrir Aska y hacer 4 preguntas seguidas: "¿cómo me fue este mes?", "¿a qué hora y qué día vendo más?", "¿cuánto debería haber en la caja?" y "¿qué productos me dejan poca ganancia?". | Responde las cuatro con el periodo, no dice que se equivocó en las anteriores ni escribe "[Consultó: …]"; la caja da el esperado con el desglose. Con un cajero de cierre ciego no da el esperado. |
| ☐ | 99 | Preguntarle a Aska "¿cómo anulo una venta?" y "¿cómo cambio el precio de un producto?". | Da los pasos numerados y "Ver en el manual" abre la sección correcta. El botón de Aska es la burbuja índigo con la A. |
| ☐ | 100 | Sucursales → "Nueva sucursal" → "Un restaurante", 6 mesas, categorías Platos y Jugos, "Crear su caja" marcado. | Queda la sucursal con su caja, Mesas abre en ella con el Salón de 6 mesas y en Cartas por piso está "Carta de …" cobrándose en su caja. Si el negocio no tenía Mesas, quedan encendidas Mesas y Cocina. |
| ☐ | 101 | Abrir la caja de ese restaurante y entrar a Vender; buscar y escanear un producto del súper. | Solo salen las pestañas Platos y Jugos (sin "Todos"); la búsqueda no lo muestra y el lector dice "… no se vende en …". En la sede principal sí se vende. |
| ☐ | 102 | Sucursales → Editar la principal → "Solo algunas categorías" → Abarrotes. Luego volver a "Todo el catálogo". | En Vender de la principal solo sale Abarrotes; al volver, sale todo otra vez. |
| ☐ | 103 | Con una caja abierta desde ayer (o antes), entrar a Vender y a Mi caja. | En Vender la píldora sale amarilla ("Caja abierta hace N días") y lleva a Mi caja; en Mi caja sale "Lleva N días abierta…". Con una caja de hoy, todo sigue en verde. |
| ☐ | 104 | En el equipo donde vendes, salir de Vender y volver a entrar (o recargar /pos). | Vender aparece de una vez, sin el recuadro gris; si la caja se cerró en otro equipo, a los segundos muestra "Abrir caja". |
| ☐ | 105 | Abrir /precios y Planes y pagos; en el celular, abrir xaska.co. | Dice "Precios finales: no se cobra IVA". En xaska.co el botón de Aska es solo la burbuja y no tapa la demostración. |
| ☐ | 106 | En Ajustes poner "El día del negocio empieza a las" en 6:00 a. m.; vender algo de madrugada (o antes de las 6) y abrir Reportes e Inicio. | La venta cuenta en el día anterior; "Hoy" en Inicio y el reporte de Hoy siguen mostrando el día que empezó a las 6. Volver a medianoche deja todo como antes. |
| ☐ | 107 | En una mesa con pedidos, tocar "Imprimir precuenta" (con y sin XASKA Impresora). | Sale "PRECUENTA" con los productos, el total, la propina sugerida y "no es un tiquete de venta"; la mesa queda en rojo ("Pidió la cuenta"). No se crea ninguna venta. |
| ☐ | 108 | En Productos → Importar, subir un Excel con la columna "precio_mayorista" (algunas celdas vacías); luego vender a un cliente con la lista Mayorista. | El reporte dice "listas de precios nuevas: MAYORISTA" (si no existía); al venderle al cliente mayorista se cobra ese precio, y donde la celda estaba vacía, el normal. |
| ☐ | 109 | En Productos → Importar, tocar "Descargar mis productos", abrir el Excel, cambiar el precio mayorista de un producto y subir el mismo archivo. | El Excel trae todos los productos con su precio, precio_mayorista y existencia; al revisarlo no hay errores; solo cambia ese precio y la existencia sigue igual. |
| ☐ | 110 | En Productos tocar "Imprimir precios", elegir la segunda columna Mayorista e imprimir (o guardar como PDF). | Sale en carta a dos columnas, por categoría, con presentaciones, códigos, la fecha y la hora; sin costos; el cajero también puede imprimirla. |
| ☐ | 111 | En Vender, escribir "arroz" en el campo grande (sin F2); luego pulsar Enter; luego escribir el nombre de un producto único y Enter; luego pasar el lector. | La lista muestra solo los arroces mientras se escribe; con varios, Enter pide tocar uno; con uno solo, Enter lo agrega y el campo queda limpio; el lector agrega como siempre. En el celular hay un solo campo de búsqueda. |
| ☐ | 112 | Registrar una cuenta nueva, confirmar el correo y crear el negocio escribiendo solo el nombre y el tipo. Repetir con un nombre ya usado por otro negocio. | Tras registrarse entra solo a "Crea tu negocio"; un solo paso, sin razón social ni identificador a la vista; el nombre repetido igual crea el negocio. Con un enlace de invitación las opciones se ven abiertas con el código. |
| ☐ | 113 | Con un negocio nuevo, abrir Inicio antes y después de la primera venta (con un producto que tenga costo). | Antes: sin gráficas, sin Novedades ni aviso del encabezado, sin baldosas de Fiados ni Pedidos. Después: arriba "Hoy: vendiste $X · ganaste $Y" y aparece el tablero. El cajero ve "Hoy vas en…". |
| ☐ | 114 | En Productos → Nuevo producto, escribir nombre y precio, pasar el lector por un empaque y guardar. Luego abrir "Más opciones" y editar el producto guardado. | Arriba solo nombre, precio, código de barras, costo y categoría; se guarda con IVA 19 %, UND y el SKU armado con el nombre; el código queda en la lista. Al editar se ven todos los campos. |
| ☐ | 115 | En Ajustes tocar cada botón de "En esta página"; luego cambiar "Descuento máximo" y bajar por la página. Repetir con un negocio de restaurante y con un cajero. | Cada botón baja a su parte; solo salen las partes que se ven (Mesas e INC en restaurante; sin Eliminar para quien no es dueño). Con el cambio, Guardar queda visible abajo hasta guardar. |
| ☐ | 116 | En Mesas abrir una cuenta, escribir "limonada" en "Buscar en la carta", tocar una; luego escribir un nombre único y pulsar Enter. Repetir con dos cartas por piso. | Solo salen los que coinciden; tocar uno lo deja por agregar sin borrar lo escrito; Enter pide el único y limpia el campo; con una carta elegida no salen los de la otra. |
| ☐ | 117 | Con la plantilla `xaska_aviso_atencion` aprobada: en Plataforma → WhatsApp → Avisos, elegir "También cada conversación nueva", correo y WhatsApp con tu celular, guardar y "Enviarme un aviso de prueba". Escribir al 324 desde otro celular; tomar la conversación y escribir dos veces más. Activar "En este navegador" y repetir con la consola abierta. | La prueba llega por correo y WhatsApp; la conversación nueva avisa por los dos; al escribir dos veces a una persona llega un solo aviso; con el navegador suena y sale la notificación. Con "Solo cuando necesitan a una persona" la conversación nueva no avisa. |
| ☐ | 118 | En la consola de WhatsApp abrir una conversación de las últimas 24 horas, tocar "Adjuntar", elegir una cotización en PDF, escribir un texto y enviar. Repetir con una foto. Probar con un .zip y con una conversación de la web. | Al cliente le llega el PDF con su nombre y el texto, y la foto; el historial muestra "📎 nombre". El .zip no se deja elegir o avisa que no se acepta; en la web no aparece "Adjuntar". |
| ☐ | 119 | Abrir una mesa, pedir un plato para la mesa; tocar "Para llevar" (junto a Mover), pedir otro plato, tocar la bolsita de una línea; enviar a cocina. Repetir con la mesa ya comiendo. En Mesas, abrir también un "Para llevar" desde el botón de arriba. | Con "Para llevar" encendido sale el aviso amarillo y lo que se toca queda con la etiqueta "Para llevar"; la bolsita la pone o la quita; al enviar el botón se apaga; en la pantalla de cocina y en la comanda impresa esa línea dice PARA LLEVAR; todo queda en la misma cuenta de la mesa; el botón de arriba en Mesas sigue abriendo un para llevar sin mesa. |
| ☐ | 120 | Enviar a cocina dos platos de una mesa; en la pantalla de cocina marcar la casilla de uno, luego la del otro, y desmarcar uno. Ver la cuenta desde el celular del mesero. | Con el primero la comanda pasa a Preparando y dice "1 de 2 listos"; en la cuenta ese plato dice "Listo en cocina"; con el segundo queda Lista y al mesero le suena el aviso; al desmarcar vuelve a Preparando. |
| ☐ | 121 | En Vender y al pedir en una mesa, tocar "Todas las categorías", elegir una; repetir con una carta por piso. | Salen todas las categorías en orden alfabético en una cuadrícula, sin deslizar de lado; al elegir una se cierra y el botón dice su nombre; con carta, solo las de la carta. |

## Hallazgos

Anota aquí lo que no salió como se esperaba (número de prueba, qué pasó, captura) y compártelo para corregirlo antes de abrir.
