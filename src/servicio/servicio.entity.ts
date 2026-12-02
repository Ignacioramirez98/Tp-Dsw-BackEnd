import { BeforeCreate, BeforeUpdate, Entity, Index, ManyToOne, OptionalProps, PrimaryKey, Property } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { terminosDe } from '../shared/utils/terminos.js';
import { Operario } from '../operario/operario.entity.js';

@Entity({ collection: 'servicios' })
export class Servicio {
    // Se calcula solo (ver calcularTerminos): no hace falta pasarlo al crear
    [OptionalProps]?: 'terminos';

    @PrimaryKey({ type: 'ObjectId' })
    _id!: ObjectId;

    @Property({ type: 'string' })
    descripcion!: string;

    @Property({ type: 'number' })
    importe_por_hora!: number;

    // Servicio N --- 1 Operario responsable
    @ManyToOne(() => Operario, { nullable: true, fieldName: 'operarioId' })
    operario?: Operario | null;

    @Property({ type: 'string', nullable: true })
    imagenUrl?: string;

    /** Palabras de descripción, normalizadas e indexadas para buscar rápido (shared/utils/terminos.ts). */
    @Property({ type: 'array', hidden: true })
    @Index()
    terminos: string[] = [];

    @BeforeCreate()
    @BeforeUpdate()
    calcularTerminos() {
        this.terminos = terminosDe(this.descripcion);
    }
}
