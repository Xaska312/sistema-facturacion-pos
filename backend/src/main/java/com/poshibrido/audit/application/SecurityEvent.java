package com.poshibrido.audit.application;

/**
 * Eventos de seguridad de la plataforma ({@code platform.security_events}): ocurren fuera de un negocio o antes
 * de elegirlo, por eso no van en el {@code audit_log} de cada negocio.
 */
public enum SecurityEvent {
    /** Cuenta creada. */
    REGISTERED,
    LOGIN_SUCCEEDED,
    /** {@code details.reason}: UNKNOWN_EMAIL, BAD_PASSWORD, LOCKED o INACTIVE. */
    LOGIN_FAILED,
    /** La cuenta quedó bloqueada por intentos fallidos ({@code details.until}). */
    ACCOUNT_LOCKED,
    LOGOUT,
    /** Cerró sus sesiones en los otros equipos ({@code details.closed}: cuántas), decisión 343. */
    OTHER_SESSIONS_REVOKED,
    /** Entró a un negocio (también queda SESSION_STARTED en la auditoría del negocio). */
    TENANT_ENTERED,
    /** Intentó entrar a un negocio sin membresía activa, o el negocio o el miembro no están activos. */
    TENANT_ACCESS_DENIED,
    /** Se usó un refresh token ya rotado o revocado: posible robo de la cookie; se cierran todas sus sesiones. */
    REFRESH_TOKEN_REUSED,
    /** Una IP superó el límite de intentos ({@code details.path}). Uno por IP y ventana de un minuto. */
    RATE_LIMITED,
    TENANT_CREATED,
    TENANT_PROVISIONING_FAILED,
    /** El administrador de plataforma suspendió el negocio ({@code details.reason}). */
    TENANT_SUSPENDED,
    TENANT_REACTIVATED,
    /** El dueño cerró ("eliminó") su negocio: queda suspendido y solo el administrador lo reactiva. */
    TENANT_CLOSED,
    /** Intento de cerrar un negocio con la contraseña equivocada (posible sesión robada). */
    TENANT_CLOSE_DENIED,
    /** Cambió el tipo o los módulos del negocio (Fase 12a): el dueño en Ajustes o el administrador en la consola. */
    TENANT_PROFILE_CHANGED,
    /** El dueño cambió el nombre comercial o la razón social del negocio (decisión 403). */
    TENANT_RENAMED,
    /** El administrador le dio (o quitó) extras a un negocio: módulos, funciones, sedes, cajas o usuarios (decisión 288). */
    SUBSCRIPTION_EXTRAS_CHANGED,
    /** El administrador eliminó definitivamente un negocio (decisión 262). */
    TENANT_DELETED,
    /** Intento de eliminar con la contraseña o el nombre equivocados. */
    TENANT_DELETE_DENIED,
    /** Confirmó su correo con el enlace. */
    EMAIL_VERIFIED,
    /** Pidió restablecer la contraseña (con {@code user_id} nulo si el correo no existe). */
    PASSWORD_RESET_REQUESTED,
    /** Cambió la contraseña con el enlace del correo (se cierran todas sus sesiones). */
    PASSWORD_RESET,
    /** El administrador cargó el catálogo CUM del INVIMA (Fase 13-1): {@code details.total}, {@code removed}. */
    CUM_CATALOG_IMPORTED
}
