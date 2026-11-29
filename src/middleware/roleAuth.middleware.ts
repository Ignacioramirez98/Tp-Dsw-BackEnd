import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../shared/config.js';
import type { Rol } from '../usuario/usuario.entity.js';

/** Datos del usuario autenticado que viajan en el JWT. */
export interface AuthUser {
    id: string;
    usuario: string;
    rol: Rol;
    clienteId?: string | null;
    vendedorId?: string | null;
    operarioId?: string | null;
}

export type AuthRequest = Request;

/** Estado actual en la base de la cuenta que figura en el token. */
export interface CuentaActual {
    activo: boolean;
    rol: Rol;
    clienteId: string | null;
    vendedorId: string | null;
    operarioId: string | null;
}

/** Busca la cuenta del token en la base (null si ya no existe). */
export type BuscarCuenta = (usuarioId: string) => Promise<CuentaActual | null>;

/** Por defecto la busca en la base (import diferido: evita cargar el ORM en los tests que no lo usan). */
const buscarCuentaEnBase: BuscarCuenta = async (usuarioId) => {
    const { cuentaParaSesion } = await import('../usuario/usuario.sesion.js');
    return cuentaParaSesion(usuarioId);
};

/** Respuesta 401 con un código que el front usa para explicar por qué se cerró la sesión. */
function sesionInvalida(res: Response, codigo: string, message: string) {
    return res.status(401).json({ message, codigo });
}

/**
 * Exige un JWT válido y deja los datos del usuario en req.user.
 *
 * Además de verificar la firma, consulta la cuenta en la base: el token dura hasta 1 hora y,
 * sin este control, un usuario desactivado o con otro rol seguiría entrando con el token viejo
 * hasta que venza. Si la cuenta ya no existe, está desactivada o cambió su rol o su perfil,
 * responde 401 y el front cierra la sesión.
 */
export function crearProtectRoute(buscarCuenta: BuscarCuenta = buscarCuentaEnBase) {
    return async (req: Request, res: Response, next: NextFunction) => {
        const token = req.header('Authorization')?.replace('Bearer ', '');
        if (!token) {
            return res.status(401).json({ message: 'Token no proporcionado' });
        }

        let usuario: AuthUser;
        try {
            usuario = jwt.verify(token, config.jwtSecret) as AuthUser;
        } catch {
            return res.status(401).json({ message: 'Token inválido o vencido' });
        }

        try {
            const cuenta = usuario.id ? await buscarCuenta(String(usuario.id)) : null;
            if (!cuenta) {
                return sesionInvalida(res, 'usuario_inexistente', 'Tu usuario ya no existe. Iniciá sesión con otra cuenta.');
            }
            if (!cuenta.activo) {
                return sesionInvalida(res, 'usuario_desactivado', 'Tu usuario fue desactivado. Consultá con el administrador.');
            }
            const mismoPerfil = (enToken: string | null | undefined, actual: string | null) => String(enToken ?? '') === String(actual ?? '');
            if (cuenta.rol !== usuario.rol
                || !mismoPerfil(usuario.clienteId, cuenta.clienteId)
                || !mismoPerfil(usuario.vendedorId, cuenta.vendedorId)
                || !mismoPerfil(usuario.operarioId, cuenta.operarioId)) {
                return sesionInvalida(res, 'sesion_desactualizada', 'Cambiaron los permisos de tu usuario. Iniciá sesión de nuevo.');
            }
        } catch (error) {
            // Falla de la base: lo maneja el errorHandler (500), no se deja pasar sin verificar
            return next(error);
        }

        req.user = usuario;
        next();
    };
}

/** Middleware que usan las rutas: verifica el token y que la cuenta siga habilitada. */
export const protectRoute = crearProtectRoute();

/** Permite el acceso solo a los roles indicados. */
export function requireRole(...roles: Rol[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ message: 'No autenticado' });
        }

        if (!roles.includes(req.user.rol)) {
            return res.status(403).json({
                message: 'Acceso denegado. Rol requerido: ' + roles.join(', '),
                requiredRoles: roles,
                currentRole: req.user.rol
            });
        }

        next();
    };
}

/**
 * Para rutas /:id de perfiles: si el usuario tiene el rol indicado, solo puede
 * acceder a su propio perfil (el id de la ruta tiene que ser el suyo).
 * Los demás roles que pasaron requireRole no se ven afectados.
 *
 * Ej.: soloPropio('cliente', 'clienteId') -> un cliente solo ve/edita su ficha.
 */
export function soloPropio(rol: Rol, campo: 'clienteId' | 'vendedorId' | 'operarioId') {
    return (req: Request, res: Response, next: NextFunction) => {
        if (req.user?.rol === rol && String(req.user[campo] ?? '') !== req.params.id) {
            return res.status(403).json({ message: 'Solo podés acceder a tu propio perfil' });
        }
        next();
    };
}
