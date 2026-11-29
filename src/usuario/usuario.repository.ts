import type { FilterQuery } from '@mikro-orm/core';
import type { ObjectId } from 'mongodb';
import { BaseRepository } from '../shared/base.repository.js';
import { Usuario } from './usuario.entity.js';
import { Cliente } from '../cliente/cliente.entity.js';
import { Vendedor } from '../Vendedor/vendedor.entity.js';
import { Operario } from '../operario/operario.entity.js';

/** Campos de Usuario que apuntan a un perfil de negocio. */
export type CampoPerfil = 'cliente' | 'vendedor' | 'operario';

export class UsuarioRepository extends BaseRepository<Usuario> {
    protected readonly entity = Usuario;
    protected readonly orden = { usuario: 'asc' } as const;
    // El listado muestra el nombre de la persona vinculada
    protected readonly populate = ['cliente', 'vendedor', 'operario'];

    public async findByUsuario(usuario: string): Promise<Usuario | undefined> {
        const result = await this.em.findOne(Usuario, { usuario });
        return result ?? undefined;
    }

    /** Usuario vinculado a un perfil (cliente, vendedor u operario), si existe. */
    public async findByPerfil(campo: CampoPerfil, perfilId: ObjectId): Promise<Usuario | undefined> {
        const result = await this.em.findOne(Usuario, { [campo]: perfilId } as FilterQuery<Usuario>);
        return result ?? undefined;
    }

    /**
     * Cuando se elimina un perfil, su usuario ya no puede entrar: queda desactivado
     * y sin vínculo (así después se puede eliminar sin conflicto).
     */
    public async desactivarYDesvincular(campo: CampoPerfil, perfilId: ObjectId): Promise<void> {
        const usuarios = await this.em.find(Usuario, { [campo]: perfilId } as FilterQuery<Usuario>);
        for (const usuario of usuarios) {
            usuario.activo = false;
            usuario[campo] = undefined; // borra el campo del documento (no lo deja en null)
        }
        await this.em.flush();
    }

    /** Ids de clientes, vendedores u operarios que cumplen el filtro (para buscar usuarios por nombre de la persona). */
    public async idsDePerfiles(campo: CampoPerfil, filtro: Record<string, unknown>): Promise<ObjectId[]> {
        const entidades = { cliente: Cliente, vendedor: Vendedor, operario: Operario } as const;
        const encontrados = await this.em.fork().find(entidades[campo] as any, filtro, { fields: ['_id'] as any });
        return encontrados.map((e: any) => e._id);
    }
}
