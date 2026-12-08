# Despliegue en producción (VPS + Docker)

Guía paso a paso para poner el POS en un servidor propio con HTTPS, respaldos diarios cifrados en Google Drive y
prueba de restauración automática. Tiempo estimado la primera vez: 1–2 horas.

> **Hoy XASKA POS corre en Contabo** (app.xaska.co). La guía se escribió con Hetzner, pero los pasos dentro del
> servidor son los mismos en cualquier VPS con Ubuntu; lo que cambia es la consola del proveedor (crear el servidor,
> su firewall y los snapshots). Antes de cada actualización: **snapshot en Contabo** y `backup.sh`.

## Cómo queda armado

```
Internet ──443/80──▶ web (Caddy) ──▶ /api/*  ─▶ backend (Spring Boot) ─▶ postgres-db (PostgreSQL 16)
                      │  HTTPS automático              ▲                        ▲
                      └─ app Angular (archivos)        │                        │
                                                       └── red interna ── backup (pg_dump → rclone cifrado → Google Drive)
```

- Un solo servidor con `docker compose` (`deploy/docker-compose.prod.yml`). Solo Caddy publica puertos (80 y 443).
- Las imágenes se construyen en GitHub Actions (`.github/workflows/images.yml`) y el servidor solo las descarga.
- PostgreSQL usa dos usuarios: un superusuario para respaldos/administración y el de la app, sin privilegios de
  superusuario (`deploy/postgres/initdb/01-app-user.sh`).
- Respaldo diario (3:30 a. m.) de toda la base, verificado y subido cifrado a tu Google Drive; 7 copias en el
  servidor, 30 días de diarios y ~13 meses de mensuales en la nube. Cada domingo se restaura el último respaldo en
  una base aparte y se revisa (negocios, schemas, productos, ventas).

## Lo que necesitas

| Qué | Costo aproximado |
|---|---|
| Servidor Hetzner **CX23** (2 vCPU, 4 GB, 40 GB) — o **CAX11** (ARM, 4 GB) si el CX23 está agotado | ~€6/mes |
| Dominio (p. ej. `.com` o `.co`) | US$10–40/año |
| Google Drive (tu plan de 5 TB) | ya lo pagas |
| Resend (correos, Fase 7-4) y healthchecks.io / UptimeRobot (monitoreo) | plan gratis |

No uses planes de 1 GB de RAM: Java + PostgreSQL + Caddy no caben con margen.

---

## 1. Crear el servidor en Hetzner

1. En tu PC (PowerShell), crea una llave SSH si no tienes una:
   ```powershell
   ssh-keygen -t ed25519 -C "pos-hibrido"
   Get-Content $HOME\.ssh\id_ed25519.pub     # copia esta línea
   ```
2. En [Hetzner Cloud Console](https://console.hetzner.cloud): *New project* → *Add server*:
   - **Location**: Nuremberg, Falkenstein o Helsinki (o Ashburn, EE. UU., si el plan está disponible ahí: menos
     latencia desde Colombia).
   - **Image**: Ubuntu 24.04.
   - **Type**: *Shared vCPU* → **CX23** (x86) o **CAX11** (Arm64). Las imágenes sirven para los dos.
   - **Networking**: IPv4 (+ IPv6 si quieres, pero sin registro AAAA en el dominio; ver paso 2).
   - **SSH keys**: pega la llave pública del paso 1 (así no hay contraseña de root).
   - **Firewalls**: crea uno con estas reglas de entrada: TCP 22 (ideal: solo tu IP), TCP 80, TCP 443, UDP 443.
   - **Backups** (opcional, +20 %): copia de todo el disco cada día. Es una capa extra; los respaldos de la base
     de datos de esta guía son los que importan.
3. Anota la **IP pública** del servidor.

## 2. Apuntar el dominio

En el panel de tu dominio crea un registro **A**: nombre `app` (para `app.xaska.co`) → IP del servidor.

**En Spaceship** (donde está xaska.co): *Launchpad → Domain Manager → xaska.co → Advanced DNS → Add record*: tipo
`A`, host `app`, valor la IP del servidor, TTL automático. Deja los nameservers de Spaceship (Caddy saca el
certificado HTTPS solo; no hace falta Cloudflare).

**No crees un registro AAAA (IPv6)**: la red de Docker de esta instalación es solo IPv4, y las conexiones por
IPv6 llegarían al backend todas con la misma IP interna (un solo límite de intentos de login para todos y
auditoría sin la IP real). Los celulares con IPv6 llegan igual por IPv4. Comprueba desde PowerShell (puede tardar
unos minutos):

```powershell
Resolve-DnsName app.xaska.co
```

## 3. Preparar el servidor

Conéctate como root (solo esta vez):

```powershell
ssh root@IP_DEL_SERVIDOR
```

```bash
# Actualizaciones, actualizaciones automáticas de seguridad y fail2ban (bloquea intentos de SSH por fuerza bruta)
apt update && apt -y upgrade
apt -y install unattended-upgrades fail2ban ufw git
dpkg-reconfigure -f noninteractive unattended-upgrades

# Usuario de trabajo con sudo y tu misma llave SSH
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp /root/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
passwd deploy        # contraseña para sudo (guárdala en tu gestor de contraseñas)

# SSH: sin contraseñas y sin root. Archivo "00-": se lee antes que los demás y en SSH gana el primer valor.
printf 'PasswordAuthentication no\nPermitRootLogin no\n' > /etc/ssh/sshd_config.d/00-endurecimiento.conf
sshd -t && systemctl restart ssh

# Firewall del sistema (además del de Hetzner)
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable

# Memoria de intercambio de 2 GB (colchón para picos y actualizaciones)
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-swappiness.conf

# Docker (script oficial) y permiso para el usuario deploy
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy
timedatectl set-timezone America/Bogota
```

**Antes de cerrar esta sesión**, abre otra terminal y comprueba que entras como `deploy`:
`ssh deploy@IP_DEL_SERVIDOR`. Desde ahora usa siempre ese usuario.

> Docker publica puertos por fuera de `ufw`. Por eso `docker-compose.prod.yml` solo publica 80 y 443:
> PostgreSQL y el backend no tienen puertos abiertos.

## 4. Publicar las imágenes

1. Fusiona la rama de la fase en `main`. Cuando el **CI** termine en verde, el flujo **Imágenes de producción**
   publica `pos-hibrido-backend`, `pos-hibrido-web` y `pos-hibrido-backup` en *GitHub → tu perfil → Packages*.
   También se puede lanzar a mano: *Actions → Imágenes de producción → Run workflow*.
2. **Versiones** (recomendado): para saber exactamente qué corre en producción, crea una etiqueta desde `main`:
   ```powershell
   git checkout main; git pull
   git tag v0.7.0; git push origin v0.7.0      # publica las imágenes con la etiqueta 0.7.0
   ```
3. **Acceso a las imágenes**: si el repositorio es privado, las imágenes también. Crea un token en
   *GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)* con solo el permiso
   `read:packages`, y en el servidor:
   ```bash
   echo TU_TOKEN | docker login ghcr.io -u Xaska312 --password-stdin
   ```

## 5. Descargar la configuración en el servidor

```bash
cd ~
git clone https://github.com/Xaska312/sistema-facturacion-pos.git      # repo privado: usuario + token con "repo"
cd sistema-facturacion-pos/deploy
cp .env.example .env && chmod 600 .env
```

Genera las claves (una por cada valor) y edita `.env`:

```bash
for i in 1 2 3; do openssl rand -base64 48 | tr -d '/+=' | cut -c1-40; done
nano .env
```

| Variable | Valor |
|---|---|
| `DOMAIN` | `app.xaska.co` (sin `https://`) |
| `ACME_EMAIL` | tu correo (avisos de Let's Encrypt) |
| `GHCR_OWNER` | `xaska312` (en minúsculas) |
| `APP_VERSION` | `0.7.0` o `latest` |
| `POSTGRES_ADMIN_PASSWORD`, `DB_PASSWORD`, `JWT_SECRET` | las tres claves generadas (distintas) |
| `BACKUP_REMOTE` | `posdrive-crypt:` (paso 6) |
| `PLATFORM_ADMIN_EMAILS` | déjalo vacío por ahora: se llena en el paso 7, después de registrarte |
| `RESEND_API_KEY`, `MAIL_FROM` | correos de la app (sección 13). Sin clave, los enlaces quedan en el log del backend |
| `ANTHROPIC_API_KEY` | lectura de facturas de compra con IA (decisión 295), de console.anthropic.com. Vacía = la función queda apagada y los botones no salen |

- **`JWT_SECRET` nuevo**: nunca el de desarrollo ni uno que se haya compartido por chat o correo.
- Evita `$` en las claves: Docker Compose lo interpreta como variable (el comando de arriba no lo genera).
- Guarda una copia de `.env` en tu gestor de contraseñas.

## 6. Respaldos en Google Drive (rclone cifrado)

Se configura **en tu PC** (necesita navegador para autorizar Google) y luego se copia al servidor.

1. Instala rclone en Windows: `winget install Rclone.Rclone` (cierra y abre PowerShell).
2. `rclone config` y crea dos remotos:

   **a) `posdrive` (acceso a tu Drive)**
   - `n` (nuevo) → nombre `posdrive` → tipo `drive` (Google Drive).
   - `client_id` y `client_secret`: Enter (vacíos).
   - `scope`: **`drive.file`** (rclone solo ve los archivos que él mismo crea; no puede leer el resto de tu Drive).
   - `service_account_file`: Enter. *Edit advanced config*: `n`. *Use web browser*: `y` → inicia sesión con la
     cuenta del plan de 5 TB y autoriza. *Shared Drive*: `n`. Confirma con `y`.

   **b) `posdrive-crypt` (cifrado encima de `posdrive`)**
   - `n` → nombre `posdrive-crypt` → tipo `crypt`.
   - `remote`: `posdrive:pos-hibrido-respaldos`
   - `filename_encryption`: `standard`; `directory_name_encryption`: `true`.
   - Contraseña: `g` (generar) → longitud 128 → **cópiala**. Segunda contraseña (salt): `g` → **cópiala**.
   - Confirma con `y` y sal con `q`.

   > **Las dos contraseñas son la única forma de leer los respaldos.** Guárdalas en tu gestor de contraseñas y en
   > un papel en un lugar seguro. Si se pierden el servidor y estas claves, los respaldos no sirven.

3. Prueba desde tu PC:
   ```powershell
   rclone mkdir posdrive-crypt:daily
   rclone lsd posdrive:pos-hibrido-respaldos     # ves una carpeta con nombre cifrado
   rclone config file                            # muestra dónde está rclone.conf
   ```
4. Copia la configuración al servidor (ajusta la ruta si `rclone config file` muestra otra):
   ```powershell
   scp "$env:APPDATA\rclone\rclone.conf" deploy@IP_DEL_SERVIDOR:~/sistema-facturacion-pos/deploy/rclone/rclone.conf
   ```
   y en el servidor: `chmod 600 ~/sistema-facturacion-pos/deploy/rclone/rclone.conf`.

`rclone.conf` tiene el acceso a la carpeta de respaldos y las claves de cifrado: no lo subas al repositorio (ya
está en `.gitignore`) ni lo compartas.

## 7. Arrancar

```bash
cd ~/sistema-facturacion-pos/deploy
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps          # todos "running"; backend "healthy" en ~1 minuto
docker compose -f docker-compose.prod.yml logs -f web # ver el certificado: "certificate obtained successfully"
```

Abre `https://app.xaska.co`, regístrate, **confirma tu correo** con el enlace que te llega y crea tu negocio. `https://app.xaska.co/healthz` debe
responder `{"status":"UP"}`.

**Consola de plataforma** (suspender negocios, ver eventos de seguridad): ya registrado y con el correo confirmado, pon tu correo en
`PLATFORM_ADMIN_EMAILS` del `.env` y reinicia el backend con `docker compose -f docker-compose.prod.yml up -d backend`.
Al arrancar, el backend le da el permiso a las cuentas que ya existen con esos correos (por eso va después de
registrarte: así nadie puede registrarse antes con tu correo y quedar como administrador). Vuelve a iniciar sesión y
entra a `https://app.xaska.co/plataforma`.

Para no escribir `-f docker-compose.prod.yml` cada vez: `echo 'COMPOSE_FILE=docker-compose.prod.yml' >> .env`.
Desde aquí los comandos se escriben así: `docker compose ps`.

## 8. Primer respaldo y prueba de restauración

```bash
docker compose exec backup backup.sh            # respaldo ahora mismo (sube a Drive)
docker compose exec backup restore.sh --test    # lo restaura en una base aparte y lo revisa
docker compose exec backup restore.sh --list    # respaldos en el servidor y en la nube
docker compose logs backup                      # historial de respaldos programados
```

Debe terminar en `Respaldo terminado.` y `Prueba de restauración correcta`.

## 9. Monitoreo (gratis, recomendado)

- **Respaldos**: en [healthchecks.io](https://healthchecks.io) crea dos *checks*: "Respaldo diario" (periodo
  1 día, gracia 2 horas) y "Prueba de restauración" (periodo 7 días, gracia 6 horas). Pega sus URL en
  `BACKUP_PING_URL` y `RESTORE_TEST_PING_URL` del `.env` y aplica con `docker compose up -d`. Te llega un correo si
  un respaldo falla o deja de correr.
- **Disponibilidad**: en [UptimeRobot](https://uptimerobot.com) un monitor HTTP(s) a `https://app.xaska.co/healthz`
  cada 5 minutos.

## 10. Actualizar a una versión nueva

```bash
cd ~/sistema-facturacion-pos && git pull          # por si cambió la configuración de despliegue
cd deploy
docker compose exec backup backup.sh              # respaldo antes de actualizar
nano .env                                         # APP_VERSION=0.8.0 (si usas versiones)
docker compose pull && docker compose up -d       # 30–60 s sin servicio mientras arranca el backend
docker compose ps && docker image prune -f
```

Las migraciones de la base (Flyway) corren solas al arrancar el backend. **Nunca** `docker compose down -v` (borra
los volúmenes con la base). **Volver atrás**: pon la versión anterior
en `APP_VERSION` y `docker compose up -d`; si la versión nueva ya cambió la base, restaura el respaldo de antes de
actualizar (paso 11).

### Lo que pide cada versión al actualizar

| Desde | Qué hacer además de lo de arriba |
|---|---|
| Avisos de la línea de atención (391) | Plataforma V32. Crea y espera la aprobación de la plantilla `xaska_aviso_atencion` (§14, paso 10); luego, en Plataforma → WhatsApp → Avisos, elige de qué y por dónde te avisan y toca "Enviarme un aviso de prueba". `WHATSAPP_ALERT_TEMPLATE` es opcional |
| Un solo nombre, Aska, y Vender en tablet (376) | Plataforma V31 y negocio V55 (solo cambian nombres). Nada que configurar. Desplegar también xaska.co ("ASKA" → "Aska") |
| Aska con nombre, calificación y pedidos en el resumen (375) | Plataforma V30. Nada que configurar: el cierre a los 30 minutos y la lista de calificación usan el mismo número de WhatsApp. Desplegar también xaska.co (estrellas y saludo nuevo) |
| Manual para buscadores (374) | Imagen **web** nueva (Caddyfile con `/manual` y `manual.html`). Después, en Search Console: Inspeccionar URL → `https://app.xaska.co/manual` → Solicitar indexación |
| Cuenta sin mesa y quitar mesas (369, 370) | Negocio V54. Nada que configurar |
| Plantilla de WhatsApp y legales 1.3/1.4 (371–373) | Crea y espera la aprobación de la plantilla `xaska_seguimiento` (§14, paso 9). Al entrar, cada usuario acepta de nuevo los términos 1.3 y la política 1.4. Las variables `WHATSAPP_FOLLOWUP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANGUAGE` y `WHATSAPP_RETENTION_MONTHS` son opcionales |
| Aska en xaska.co y medios de pago (364–368) | Plataforma V29 (chat web de Aska y usuarios de WhatsApp sin número) y negocio V53 (Addi y Sistecrédito, apagados: cada negocio los prende o agrega los suyos en Ajustes). Las variables `ASKA_WEB_*` son opcionales. Después de desplegar el POS, publica xaska.co con su burbuja de chat |
| Correcciones de seguridad (277) | El cambio de `max_connections` recrea el contenedor de Postgres (los datos quedan en el volumen). Revisa `DB_POOL_SIZE` y `SUBSCRIPTION_TRIAL_WITHOUT_CODE` en el `.env` |
| Farmacia 13-1 (279) | Consola de plataforma → **CUM** → cargar el CSV del catálogo del INVIMA (datos.gov.co). Repetirlo cada mes o cuando el INVIMA lo actualice |
| Impresión directa (286) | Reconstruir la imagen **web**: compila XASKA Impresora (Go) y la sirve en `/descargas/XASKA-Impresora.exe`; el Caddyfile permite `connect-src http://127.0.0.1:17777` |
| Calidad 13-6 (287) | Política de datos 1.2: todos los usuarios la aceptan de nuevo al entrar |
| Planes (288) | Plataforma V16: planes Emprende, Negocio y Empresa; Básico y Pro quedan como anteriores con precio congelado 12 meses. Revisa precios y lo que incluye cada plan en la consola → Planes antes de vender. Términos 1.2 (se aceptan de nuevo) |
| Factura del proveedor (290) | Negocio V36 (soportes de compras en la base de cada negocio). Nada que configurar |
| Avisos sin bucle (291) | `RATE_LIMIT_EVENTS` es opcional (30 por defecto). Nada más |
| Logo en la impresión directa (292) | Solo la imagen **web**. XASKA Impresora no cambia |
| Mesero solo mesas (293) | Negocio V37: el rol Mesero deja de cobrar (solo si nadie lo había editado). Avísales a los restaurantes cuyos meseros cobran |
| Cartas por piso (294) | Negocio V38. Se configuran en Mesas → Configurar → Cartas por piso (plan Empresa) |
| Vender sin internet (332, 333) | Negocio V50. Reconstruye la imagen **web**: la app queda guardada en el equipo (service worker). Después de cada actualización, los equipos ven "Hay una versión nueva de XASKA" con **Actualizar** (no recarga sola); si nadie lo toca, entra al volver a abrir la app. El Caddyfile ya sirve `ngsw-worker.js` y `ngsw.json` sin caché |
| Cambiar el costo (334) | Negocio V51 (movimiento `COST_CHANGE` en el kardex). Nada que configurar |
| Encabezado de los documentos (331) | Nada que configurar: cada dueño lo escribe en Ajustes (Inicio se lo recuerda) |
| Municipios (328) | Plataforma V26: los 1.122 municipios del DANE. Nada que configurar |
| Angular 21 y Node 24 (329, 330) | Reconstruye la imagen **web** (ahora con Node 24, el mismo del PC de desarrollo; con Node 22 el `npm ci` rechaza el `package-lock.json`) |
| Finanzas (320–325) | Negocio V46–V49 y plataforma V25 (gastos, gastos fijos, retenciones y lectura de recibos con Aska, tope `EXPENSE_READS`). Revisa los permisos de Finanzas en los roles personalizados |
| Modo teléfono y eliminar (314) | Negocio V45. Nada que configurar |
| Referidos y aliados (312) | Plataforma V24. Crea los aliados (contadores y distribuidores) en la consola → Referidos con su llave Bre-B. Falta un párrafo de referidos en los Términos |
| Lo que hiciste con Aska (309) | Negocio V44. La tarea revisa cada hora qué correos del mes o del final de la prueba tocan (`app.ai.recap-schedule`) |
| Registro abierto y QR (303) | Plataforma V23. **Cambia el comportamiento:** `SUBSCRIPTION_TRIAL_WITHOUT_CODE` ahora es `true` por defecto: cualquiera que se registre en app.xaska.co crea su negocio con la prueba gratis (una por cuenta) o lo crea para pagar ya. Si en el `.env` tienes `SUBSCRIPTION_TRIAL_WITHOUT_CODE=false`, quítalo o ponlo en `true`. Sube el QR del banco en la consola → Pagos. Página pública: `app.xaska.co/precios` |
| Planes y pagos con Bre-B (302) | Plataforma V22. **Antes de anunciarlo:** en la consola → Pagos pon tu llave Bre-B, el titular y el banco (sin eso los negocios no pueden armar pedidos) y revisa los precios de los adicionales (Aska 39.900 de partida). Revisa los comprobantes en Pagos → Por revisar |
| Cargar con Aska (300) | Plataforma V21 y negocio V43. Tope por defecto: 20 listas al mes (consola → Planes → Aska). Nada más que configurar |
| Resumen del día (299) | Plataforma V20 y negocio V42. Una tarea revisa cada 5 minutos qué negocios con Aska llegaron a su hora (`AI_DIGEST_SCHEDULE=false` la apaga). Usa los correos de la app (`RESEND_API_KEY`). Política 1.3 ya lo cubre |
| Qué comprar y Aska (297, 298) | Plataforma V19 y negocio V41. Revisa en la consola → Planes → Aska el tope de revisiones de pedidos (60 al mes). Nada más que configurar |
| Pregúntale a tu negocio (296) | Plataforma V18 y negocio V40 (permiso `ai:ask` para todos los roles del sistema menos el Mesero). Usa la misma `ANTHROPIC_API_KEY`. Tope por defecto: 300 preguntas al mes (consola → Planes → Aska) |
| Facturas con foto (295) | Plataforma V17 y negocio V39. Pon `ANTHROPIC_API_KEY` en el `.env` (con un límite de gasto mensual en la consola de Anthropic) y reconstruye también la imagen **web** (el Caddyfile sube el máximo a 12 MB). Política de datos 1.3: todos la aceptan de nuevo. Aska es un adicional: dalo a cada negocio en Suscripciones → Dar extras → "Aska"; el tope al mes se ajusta en Planes → Aska (100 facturas por defecto) |

Prueba rápida después de actualizar: entrar (aceptar lo que pida), una venta, una mesa, descargar XASKA Impresora
desde Ajustes, crear una droguería de prueba y revisar en los logs del backend que las migraciones se aplicaron.

## 11. Restaurar un respaldo (emergencia)

```bash
cd ~/sistema-facturacion-pos/deploy
docker compose exec backup restore.sh --list
docker compose stop backend
docker compose exec backup restore.sh --production daily/pos_hibrido_2026-10-06T033000.dump
docker compose start backend
```

`--production` restaura en una base nueva, la revisa y solo entonces la cambia por la real. La base anterior queda
como `pos_hibrido_antes_<fecha>`; cuando confirmes que todo está bien:
`docker compose exec postgres-db dropdb -U pos_admin pos_hibrido_antes_<fecha>`.

**Servidor perdido por completo**: crea uno nuevo (pasos 1–5), copia `rclone.conf` (paso 6.4), arranca solo la base
y los respaldos (`docker compose up -d postgres-db backup`), restaura con `--production` y después
`docker compose up -d`. Sin `rclone.conf`, vuelve a crearlo con las **mismas** dos contraseñas de cifrado.

## 12. Probar el modo producción en tu PC (opcional)

Con Docker Desktop, desde la carpeta `deploy` del repositorio:

```powershell
Copy-Item .env.example .env
notepad .env    # claves de prueba y descomenta las 4 líneas del final (CADDY_SITE, puertos y CORS)
docker compose -f docker-compose.prod.yml -f docker-compose.build.yml up -d --build
```

Abre `http://localhost:8081`. Para borrar todo: `docker compose -f docker-compose.prod.yml down -v`.

Sin `RESEND_API_KEY` los correos no salen: el enlace para confirmar tu cuenta aparece en el log del backend
(descomenta también `APP_PUBLIC_URL=http://localhost:8081`):

```powershell
docker compose -f docker-compose.prod.yml logs backend | Select-String "verificar-correo"
```

## 13. Correos: Gmail en el piloto, Resend al abrir

**Piloto con Gmail (SMTP).** Sirve para pocos clientes (Gmail permite unos 500 correos al día) y no necesita
configurar el dominio.

1. En la cuenta de Google que enviará los correos activa la **verificación en 2 pasos**.
2. Crea una **contraseña de aplicación**: *Cuenta de Google → Seguridad → Contraseñas de aplicaciones*, nombre
   "XASKA POS". Google muestra 16 letras una sola vez.
3. En el `.env` del servidor (la contraseña sin espacios):
   ```bash
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USERNAME=tucuenta@gmail.com
   SMTP_PASSWORD=abcdefghijklmnop
   MAIL_FROM=XASKA POS <tucuenta@gmail.com>
   ```
4. `docker compose up -d backend` y revisa: `docker compose logs backend | grep "Correos:"` debe decir
   `Correos: SMTP smtp.gmail.com`. Prueba con "¿Olvidaste tu contraseña?".

- La contraseña de aplicación va solo en `.env`. Si se filtra, bórrala en Google y crea otra.
- Al pasar a Resend basta con poner `RESEND_API_KEY` (gana sobre SMTP) y cambiar `MAIL_FROM`.

**Al abrir: Resend con tu dominio.**

La app envía correos para confirmar la cuenta, invitar usuarios, restablecer la contraseña y avisar al dueño si su
negocio se suspende. Salen por [Resend](https://resend.com) (plan gratis: 100 por día, 3.000 por mes).

1. Crea la cuenta en resend.com con tu correo.
2. **Domains → Add Domain** → `xaska.co` (o un subdominio, p. ej. `correo.xaska.co`). Región: la que
   sugiera (us-east-1 está bien).
3. Resend muestra 3 o 4 registros DNS (SPF `TXT`/`MX` en `send…` y DKIM `TXT` en `resend._domainkey…`). Créalos en el
   panel DNS de donde compraste el dominio, copiándolos tal cual, y pulsa **Verify**. Suele tardar minutos (hasta
   24 h). Recomendado además un registro DMARC: `TXT` en `_dmarc` con `v=DMARC1; p=none;`.
4. **API Keys → Create API Key** → permiso *Sending access*, solo para ese dominio. Cópiala (se muestra una vez).
5. En el `.env` del servidor:
   ```bash
   RESEND_API_KEY=re_xxxxxxxx
   MAIL_FROM=XASKA POS <soporte@xaska.co>
   ```
6. `docker compose up -d backend` y revisa: `docker compose logs backend | grep "Correos:"` debe decir
   `Correos: Resend`. Prueba con "¿Olvidaste tu contraseña?" en tu cuenta.

- Mientras el dominio no esté verificado, Resend solo acepta `MAIL_FROM` con `onboarding@resend.dev` y **solo
  entrega a tu propio correo** (el de la cuenta de Resend): sirve para probar, no para clientes.
- La clave va solo en `.env` (nunca en el repositorio ni por chat). Si se filtra, bórrala en Resend y crea otra.
- En **Emails** de Resend ves cada correo enviado, entregado o rebotado. Si alguien no recibe la invitación, el
  dueño puede copiar el enlace que aparece al invitar y mandarlo por WhatsApp.

## 14. Agente de WhatsApp de XASKA (decisión 362)

El agente responde en el número de XASKA (el **324**, dedicado: sale del WhatsApp normal) con el manual, los planes y
los equipos, y te pasa la conversación (correo a `WHATSAPP_HANDOFF_EMAIL` + consola **Plataforma → WhatsApp**) cuando
la persona pide a alguien, quiere cotizar o tiene un problema. Para empezar no hace falta el número: Meta da uno de
prueba que escribe hasta a 5 números tuyos.

1. **App de Meta.** developers.facebook.com → Crear aplicación → nombre "XASKA", correo soporte@xaska.co → caso de uso
   "Conecta con los clientes a través de WhatsApp" → el porfolio **"Xaska"**, el que tiene la página de Facebook y el
   Instagram de XASKA (no "XASKA Soluciones Tecnológicas", que quedó vacío). Antes, revisa en Calidad de la cuenta que
   "Xaska" no tenga restricciones.
2. **Número de prueba.** En la app: WhatsApp → Configuración de la API. Agrega tu celular como destinatario y envía la
   plantilla `hello_world` para comprobar. Copia el **Identificador del número de teléfono** (`WHATSAPP_PHONE_NUMBER_ID`).
3. **Clave secreta.** Configuración de la app → Básica → "Clave secreta de la app" (`WHATSAPP_APP_SECRET`).
4. **Token permanente.** business.facebook.com → Configuración → Usuarios del sistema → Agregar (administrador) →
   Asignar activos: la app (control total) y la cuenta de WhatsApp → Generar token con `whatsapp_business_messaging`
   y `whatsapp_business_management`, sin vencimiento (`WHATSAPP_ACCESS_TOKEN`). El token de 24 horas de la
   pantalla de configuración no sirve en producción.
5. **Variables.** En `~/xaska/deploy/.env` del servidor: las cuatro `WHATSAPP_*` y un `WHATSAPP_VERIFY_TOKEN` que
   inventes (texto largo). Luego `docker compose up -d backend`. **Nunca las pegues en un chat.**
6. **Webhook.** En la app: WhatsApp → Configuración → Webhook → URL `https://app.xaska.co/api/v1/public/whatsapp/webhook`
   y el mismo token de verificación → Verificar y guardar → suscribir el campo **messages**.
7. **Probar.** Escríbele al número de prueba desde tu celular: debe responder el asistente y aparecer en
   Plataforma → WhatsApp. Escribe "quiero hablar con una persona" y revisa que llegue el correo.
8. **Número real (después).** Agregar el 324 (sin WhatsApp instalado en él, o borrando la cuenta antes), aprobar el
   nombre visible "XASKA", agregar un método de pago y, si Meta lo pide, verificar el negocio. Desde el 1 de octubre
   de 2026 Meta cobra también los mensajes de servicio (respuestas dentro de las 24 horas): revisa la tarifa en pesos
   en la documentación de precios de WhatsApp antes de abrirlo al público. Hecho el 20 de noviembre de 2026: WABA
   "Xaska" 1614437863158122, Phone Number ID 1433921063144555, con "Suscribirse a webhooks" activado y la cuenta
   asignada al usuario del sistema con "Todo".
9. **Plantilla de seguimiento (decisión 371).** Para escribirle primero a un cliente desde Plataforma → Negocios →
   "WhatsApp". En WhatsApp Manager → Plantillas de mensajes → Crear plantilla:
   - Categoría: **Utilidad** (seguimiento de su cuenta; Meta puede pasarla a Marketing, que cuesta más).
   - Nombre: `xaska_seguimiento` · Idioma: **Español** (`es`).
   - Cuerpo, exactamente: `Hola {{1}}, soy Daniel de XASKA. Te escribo para saber cómo te va con XASKA POS en {{2}}.
     ¿Tienes alguna duda o hay algo en lo que te podamos ayudar? Responde este mensaje y te atiendo por aquí.`
   - Ejemplos: `{{1}}` = Carlos, `{{2}}` = La Tribuna Bar.
   Si la aprueban con otro nombre o idioma, cámbialos en `WHATSAPP_FOLLOWUP_TEMPLATE` y `WHATSAPP_TEMPLATE_LANGUAGE`.
   Si cambias el texto, cambia también `WhatsAppConsole.FOLLOWUP_TEXT` (es lo que queda guardado en la consola).
10. **Plantilla de avisos para quien atiende (decisión 391).** Para que la consola le avise a una persona en su
   WhatsApp personal (Plataforma → WhatsApp → Avisos). En WhatsApp Manager → Plantillas de mensajes → Crear plantilla:
   - Categoría: **Utilidad** · Nombre: `xaska_aviso_atencion` · Idioma: **Español** (`es`).
   - Cuerpo, exactamente: `Aviso de la línea de XASKA. Quién: {{1}}. Qué pasó: {{2}}. Mensaje: "{{3}}". Respóndele
     desde la consola de WhatsApp de XASKA.` (Meta rechaza dos variables seguidas, por eso cada una lleva su etiqueta.)
   - Ejemplos: `{{1}}` = Marta (+57 300 123 4567), `{{2}}` = necesita que le responda una persona por WhatsApp,
     `{{3}}` = Quiero cotizar equipos para mi tienda.
   Si la aprueban con otro nombre, cámbialo en `WHATSAPP_ALERT_TEMPLATE`. Mientras no esté aprobada, los avisos por
   correo y del navegador funcionan; el de WhatsApp falla en silencio (queda en el registro) y "Enviarme un aviso de
   prueba" muestra el error de Meta.
11. **Conservación (decisión 372).** Las conversaciones sin mensajes en 12 meses se borran solas cada madrugada
   (`WHATSAPP_RETENTION_MONTHS`), como dice la política de datos 1.4.

Si el asistente no tiene `ANTHROPIC_API_KEY`, se disculpa y pasa cada conversación a una persona.

## Lista de seguridad antes de abrir a clientes

- [ ] `JWT_SECRET`, `DB_PASSWORD` y `POSTGRES_ADMIN_PASSWORD` nuevos y distintos; `.env` con permisos 600.
- [ ] SSH solo con llave, sin root (paso 3); firewall de Hetzner y `ufw` con 22/80/443.
- [ ] `https://` con candado; `http://` redirige a `https://`.
- [ ] Primer respaldo en Drive y prueba de restauración correcta; contraseñas de cifrado guardadas fuera del servidor.
- [ ] Monitores de healthchecks.io y UptimeRobot activos.
- [ ] Correos: Gmail (piloto) o dominio verificado en Resend; un correo de prueba llega a la bandeja (no a spam).
- [ ] Términos y Política de datos completos (`frontend/src/app/features/legal/legal-content.ts`, sin
      `[PENDIENTES]`) y el buzón soporte@xaska.co recibiendo correos.
- [ ] Swagger apagado (`OPENAPI_ENABLED=false`, ya fijo en producción) y `/actuator` no accesible desde internet
      (solo `/healthz`).

## Problemas comunes

| Síntoma | Causa probable y solución |
|---|---|
| El navegador dice que el certificado no es válido | El DNS aún no apunta al servidor o el puerto 80/443 está cerrado. `docker compose logs web`, revisa el firewall de Hetzner y `Resolve-DnsName`. Caddy reintenta solo. |
| `502` en `/api` justo después de actualizar | El backend está arrancando (hasta 1 minuto). `docker compose ps` hasta ver `healthy`. |
| El backend se reinicia solo | Memoria. `docker compose logs backend` y `free -h`. Revisa que exista la swap (paso 3). |
| `denied` al descargar imágenes | Falta `docker login ghcr.io` (paso 4.3) o el token no tiene `read:packages`. |
| Respaldos sin subir a Drive | `docker compose logs backup`. Falta `rclone/rclone.conf` o `BACKUP_REMOTE`, o el acceso a Google se revocó (vuelve a hacer el paso 6 con las mismas contraseñas de cifrado). |
| Disco lleno | `df -h`, `docker system df`; `docker image prune -a` borra imágenes viejas. |
