import { BeforeCreate, BeforeUpdate, Entity, Index, OptionalProps, PrimaryKey, Property } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { terminosDe } from '../shared/utils/terminos.js';

@Entity({ collection: 'localidades' })
export class Localidad {
    // Se calcula solo (ver calcularTerminos): no hace falta pasarlo al crear
    [OptionalProps]?: 'terminos';

    @PrimaryKey({ type: 'ObjectId' })
    _id!: ObjectId;

    @Property({ type: 'string' })
    nombre!: string;

    @Property({ type: 'string' })
    codigo_postal!: string;

    constructor(data: Partial<Localidad> = {}) {
        Object.assign(this, data);
    }

    /** Palabras de nombre y código postal, normalizadas e indexadas para buscar rápido (shared/utils/terminos.ts). */
    @Property({ type: 'array', hidden: true })
    @Index()
    terminos: string[] = [];

    @BeforeCreate()
    @BeforeUpdate()
    calcularTerminos() {
        this.terminos = terminosDe(this.nombre, this.codigo_postal);
    }
}
