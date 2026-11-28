import { ObjectId } from 'mongodb';
import { getEM } from '../shared/db/conn.js';
import { Usuario } from './usuario.entity.js';

/**
 * Estado actual de una cuenta, para controlar en cada pedido que su token siga valiendo
 * (lo usa protectRoute). Devuelve null si la cuenta ya no existe.
 *
 * Usa un EntityManager aparte (fork) y lee solo los campos necesarios: así esta lectura parcial
 * no queda en el identity map de la request, donde después el service puede cargar el usuario completo.
 */
export async function cuentaParaSesion(usuarioId: string) {
    if (!ObjectId.isValid(usuarioId)) return null;
    const usuario = await getEM().fork().findOne(Usuario, { _id: new ObjectId(usuarioId) }, {
        fields: ['activo', 'rol', 'cliente', 'vendedor', 'operario'] as any,
    });
    if (!usuario) return null;
    const idDe = (perfil: { _id: ObjectId } | null | undefined) => (perfil ? perfil._id.toHexString() : null);
    return {
        activo: usuario.activo,
        rol: usuario.rol,
        clienteId: idDe(usuario.cliente),
        vendedorId: idDe(usuario.vendedor),
        operarioId: idDe(usuario.operario),
    };
}
