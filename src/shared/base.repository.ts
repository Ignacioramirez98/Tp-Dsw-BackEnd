import { EntityName, FilterQuery, Populate } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { getEM } from './db/conn.js';
import { Repository } from './repository.js';
import { desplazamiento, type Paginacion } from './utils/paginacion.js';

/**
 * Implementación común del patrón Repository sobre MikroORM.
 * Cada repositorio concreto indica su entidad y, opcionalmente,
 * qué relaciones se cargan (populate) al leer.
 */
export abstract class BaseRepository<T extends { _id: ObjectId }> implements Repository<T> {
    protected abstract readonly entity: EntityName<T>;
    protected readonly populate: string[] = [];
    /** Orden de los listados paginados (siempre se agrega _id al final para que el orden sea estable). */
    protected readonly orden: Record<string, 'asc' | 'desc'> = {};

    protected get em() {
        return getEM();
    }

    public async findAll(filters?: FilterQuery<T>): Promise<T[]> {
        return this.em.find(this.entity, filters ?? ({} as FilterQuery<T>), {
            populate: this.populate as unknown as Populate<T, any>,
        });
    }

    /**
     * Una página de resultados y el total que coincide con el filtro, en una sola llamada
     * (findAndCount): la base devuelve solo los registros de esa página.
     */
    public async findPage(filters: FilterQuery<T>, paginacion: Paginacion): Promise<{ items: T[]; total: number }> {
        const [items, total] = await this.em.findAndCount(this.entity, filters, {
            populate: this.populate as unknown as Populate<T, any>,
            orderBy: { ...this.orden, _id: 'asc' } as any,
            limit: paginacion.porPagina,
            offset: desplazamiento(paginacion),
        });
        return { items, total };
    }

    /**
     * Ids de los documentos que cumplen el filtro (para buscar por datos de otra colección,
     * ej. ventas cuyo cliente se llama "Juan"). Usa un EntityManager aparte: estas lecturas
     * parciales no quedan mezcladas con las entidades completas de la request.
     */
    public async idsDonde(filters: FilterQuery<T>): Promise<ObjectId[]> {
        const encontrados = await this.em.fork().find(this.entity, filters, { fields: ['_id'] as any });
        return encontrados.map((e) => e._id);
    }

    public async findOne(item: { _id: ObjectId }): Promise<T | undefined> {
        const result = await this.em.findOne(this.entity, { _id: item._id } as FilterQuery<T>, {
            populate: this.populate as unknown as Populate<T, any>,
        });
        return result ?? undefined;
    }

    public async count(filters: FilterQuery<T>): Promise<number> {
        return this.em.count(this.entity, filters);
    }

    public async add(data: any): Promise<T> {
        const entity = this.em.create(this.entity, data);
        await this.em.flush();
        return entity;
    }

    public async update(id: ObjectId, data: any): Promise<T | undefined> {
        const entity = await this.em.findOne(this.entity, { _id: id } as FilterQuery<T>);
        if (!entity) return undefined;

        this.em.assign(entity, data);
        await this.em.flush();
        return entity;
    }

    public async delete(item: { _id: ObjectId }): Promise<T | undefined> {
        const entity = await this.em.findOne(this.entity, { _id: item._id } as FilterQuery<T>);
        if (!entity) return undefined;

        await this.em.remove(entity).flush();
        return entity;
    }
}
