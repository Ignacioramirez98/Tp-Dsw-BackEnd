import { describe, it, expect, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { crearProtectRoute, requireRole, soloPropio, type CuentaActual } from '../../middleware/roleAuth.middleware.js';
import { UsuarioService } from '../../usuario/usuario.service.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors.js';

/**
 * Tests unitarios de la autenticación: login (UsuarioService) y los middlewares
 * que protegen las rutas según el token y el rol.
 */

const SECRET = process.env.JWT_SECRET!;

function mockResponse() {
    const res: any = {};
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    return res;
}

describe('protectRoute', () => {
    const cuentaVendedora: CuentaActual = { activo: true, rol: 'vendedor', clienteId: null, vendedorId: 'v1', operarioId: null };
    /** protectRoute con la cuenta que "está en la base" para este test. */
    const conCuenta = (cuenta: CuentaActual | null) => crearProtectRoute(async () => cuenta);
    const tokenDe = (datos: Record<string, unknown>) => jwt.sign({ id: 'u1', usuario: 'ana', rol: 'vendedor', vendedorId: 'v1', ...datos }, SECRET);
    const pedido = (token: string): any => ({ header: () => `Bearer ${token}` });

    it('responde 401 si no se envía token', async () => {
        const res = mockResponse();
        const next = vi.fn();
        await conCuenta(cuentaVendedora)({ header: () => undefined } as any, res, next);
        expect(res.status).toHaveBeenCalledWith(401);
        expect(next).not.toHaveBeenCalled();
    });

    it('responde 401 si el token es inválido o fue firmado con otra clave', async () => {
        const res = mockResponse();
        const next = vi.fn();
        const tokenFalso = jwt.sign({ id: 'u1', rol: 'admin' }, 'otra-clave');
        await conCuenta(cuentaVendedora)(pedido(tokenFalso), res, next);
        expect(res.status).toHaveBeenCalledWith(401);
        expect(next).not.toHaveBeenCalled();
    });

    it('con un token válido y la cuenta activa deja pasar y carga el usuario en la request', async () => {
        const req = pedido(tokenDe({}));
        const next = vi.fn();
        await conCuenta(cuentaVendedora)(req, mockResponse(), next);
        expect(next).toHaveBeenCalledWith();
        expect(req.user).toMatchObject({ usuario: 'ana', rol: 'vendedor' });
    });

    it('si la cuenta fue desactivada, el token deja de servir aunque no haya vencido', async () => {
        const res = mockResponse();
        const next = vi.fn();
        await conCuenta({ ...cuentaVendedora, activo: false })(pedido(tokenDe({})), res, next);
        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ codigo: 'usuario_desactivado' }));
        expect(next).not.toHaveBeenCalled();
    });

    it('si la cuenta ya no existe, responde 401', async () => {
        const res = mockResponse();
        await conCuenta(null)(pedido(tokenDe({})), res, vi.fn() as any);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ codigo: 'usuario_inexistente' }));
    });

    it('si cambió el rol o el perfil vinculado, pide volver a iniciar sesión', async () => {
        const resRol = mockResponse();
        await conCuenta({ ...cuentaVendedora, rol: 'operario' })(pedido(tokenDe({})), resRol, vi.fn() as any);
        expect(resRol.json).toHaveBeenCalledWith(expect.objectContaining({ codigo: 'sesion_desactualizada' }));

        const resPerfil = mockResponse();
        await conCuenta({ ...cuentaVendedora, vendedorId: 'otro' })(pedido(tokenDe({})), resPerfil, vi.fn() as any);
        expect(resPerfil.json).toHaveBeenCalledWith(expect.objectContaining({ codigo: 'sesion_desactualizada' }));
    });

    it('si falla la base, no deja pasar: el error va al manejador de errores', async () => {
        const next = vi.fn();
        const falla = new Error('sin conexión');
        await crearProtectRoute(async () => { throw falla; })(pedido(tokenDe({})), mockResponse(), next);
        expect(next).toHaveBeenCalledWith(falla);
    });
});

describe('requireRole', () => {
    it('deja pasar a un rol permitido', () => {
        const next = vi.fn();
        requireRole('vendedor', 'admin')({ user: { rol: 'admin' } } as any, mockResponse(), next);
        expect(next).toHaveBeenCalled();
    });

    it('responde 403 a un rol no permitido', () => {
        const res = mockResponse();
        const next = vi.fn();
        requireRole('admin')({ user: { rol: 'cliente' } } as any, res, next);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(next).not.toHaveBeenCalled();
    });
});

describe('soloPropio', () => {
    const miId = 'a'.repeat(24);
    const otroId = 'b'.repeat(24);
    const propio = soloPropio('cliente', 'clienteId');

    it('deja a un cliente acceder a su propia ficha', () => {
        const next = vi.fn();
        propio({ user: { rol: 'cliente', clienteId: miId }, params: { id: miId } } as any, mockResponse(), next);
        expect(next).toHaveBeenCalled();
    });

    it('responde 403 si un cliente pide la ficha de otro', () => {
        const res = mockResponse();
        const next = vi.fn();
        propio({ user: { rol: 'cliente', clienteId: miId }, params: { id: otroId } } as any, res, next);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(next).not.toHaveBeenCalled();
    });

    it('no restringe a otros roles (por ejemplo el admin)', () => {
        const next = vi.fn();
        propio({ user: { rol: 'admin' }, params: { id: otroId } } as any, mockResponse(), next);
        expect(next).toHaveBeenCalled();
    });
});

describe('UsuarioService.login', () => {
    const clienteId = new ObjectId();

    async function servicioCon(usuario: Record<string, unknown> | undefined) {
        const repository = { findByUsuario: async () => usuario };
        return new UsuarioService(repository as any);
    }

    async function usuarioActivo(extra: Record<string, unknown> = {}) {
        return {
            _id: new ObjectId(), usuario: 'juan', rol: 'cliente', activo: true,
            contraseña: await bcrypt.hash('secreta123', 4),
            cliente: { _id: clienteId },
            ...extra,
        };
    }

    it('con credenciales correctas devuelve un JWT con el rol y los datos del usuario', async () => {
        const service = await servicioCon(await usuarioActivo());
        const { token, data } = await service.login({ usuario: 'juan', contraseña: 'secreta123' });

        const payload = jwt.verify(token, SECRET) as jwt.JwtPayload;
        expect(payload.rol).toBe('cliente');
        expect(payload.usuario).toBe('juan');
        expect(String(payload.clienteId)).toBe(clienteId.toHexString()); // necesario para "solo lo propio"
        expect(data).toMatchObject({ usuario: 'juan', rol: 'cliente', vendedorId: null });
        expect(data.clienteId).toEqual(clienteId);
        expect(data).not.toHaveProperty('contraseña');
    });

    it('rechaza una contraseña incorrecta con 401', async () => {
        const service = await servicioCon(await usuarioActivo());
        await expect(service.login({ usuario: 'juan', contraseña: 'incorrecta' })).rejects.toThrow(UnauthorizedError);
    });

    it('rechaza un usuario inexistente con el mismo mensaje (no revela si existe)', async () => {
        const service = await servicioCon(undefined);
        await expect(service.login({ usuario: 'nadie', contraseña: 'secreta123' }))
            .rejects.toThrow('Usuario o contraseña inválidos');
    });

    it('rechaza un usuario desactivado con 403', async () => {
        const service = await servicioCon(await usuarioActivo({ activo: false }));
        await expect(service.login({ usuario: 'juan', contraseña: 'secreta123' })).rejects.toThrow(ForbiddenError);
    });
});
