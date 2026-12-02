import rateLimit from 'express-rate-limit';

/**
 * Límite de logins fallidos por IP: después de `limite` intentos fallidos en 15 minutos,
 * esa conexión recibe 429 hasta que pase la ventana. Los logins correctos no cuentan.
 *
 * Complementa el bloqueo por usuario (que está en la base). Este contador vive en la memoria
 * del servidor: en Vercel cada instancia lleva el suyo, así que es una barrera parcial contra
 * quien prueba muchos usuarios distintos desde la misma conexión.
 */
export function limiteDeLoginPorIp(limite: number) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: limite,
        skipSuccessfulRequests: true,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { message: 'Demasiados intentos de inicio de sesión desde esta conexión. Probá de nuevo en 15 minutos.' },
    });
}
