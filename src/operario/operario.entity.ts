import { BeforeCreate, BeforeUpdate, Entity, Index, OptionalProps, PrimaryKey, Property } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { terminosDe } from '../shared/utils/terminos.js';

@Entity({ collection: 'operarios' })
export class Operario {
    // Se calcula solo (ver calcularTerminos): no hace falta pasarlo al crear
    [OptionalProps]?: 'terminos';

    @PrimaryKey({ type: 'ObjectId' })
    _id!: ObjectId;

    @Property({ type: 'string' })
    nombre!: string;

    @Property({ type: 'string' })
    apellido!: string;

    @Property({ type: 'string' })
    mail!: string;

    @Property({ type: 'string' })
    dni!: string;

    @Property({ type: 'string' })
    telefono!: string;

    @Property({ type: 'string' })
    rol: string = 'operario';

    constructor(data: Partial<Operario> = {}) {
        Object.assign(this, data);
    }

    /** Palabras de nombre, apellido, DNI y mail, normalizadas e indexadas para buscar rápido (shared/utils/terminos.ts). */
    @Property({ type: 'array', hidden: true })
    @Index()
    terminos: string[] = [];

    @BeforeCreate()
    @BeforeUpdate()
    calcularTerminos() {
        this.terminos = terminosDe(this.nombre, this.apellido, this.dni, this.mail);
    }
}
