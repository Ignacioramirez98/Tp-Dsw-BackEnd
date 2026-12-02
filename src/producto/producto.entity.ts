import { BeforeCreate, BeforeUpdate, Entity, Index, OptionalProps, PrimaryKey, Property } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { terminosDe } from '../shared/utils/terminos.js';

@Entity({ collection: 'productos' })
export class Producto {
    // Se calcula solo (ver calcularTerminos): no hace falta pasarlo al crear
    [OptionalProps]?: 'terminos';

    @PrimaryKey({ type: 'ObjectId' })
    _id!: ObjectId;

    @Property({ type: 'string' })
    nombre!: string;

    @Property({ type: 'string' })
    descripcion!: string;

    @Property({ type: 'number' })
    importe_compra!: number;

    @Property({ type: 'number' })
    importe_venta!: number;

    @Property({ type: 'number' })
    stock!: number;

    @Property({ type: 'string', nullable: true })
    imagenUrl?: string;

    constructor(data: Partial<Producto> = {}) {
        Object.assign(this, data);
    }

    /** Palabras de nombre y descripción, normalizadas e indexadas para buscar rápido (shared/utils/terminos.ts). */
    @Property({ type: 'array', hidden: true })
    @Index()
    terminos: string[] = [];

    @BeforeCreate()
    @BeforeUpdate()
    calcularTerminos() {
        this.terminos = terminosDe(this.nombre, this.descripcion);
    }
}
