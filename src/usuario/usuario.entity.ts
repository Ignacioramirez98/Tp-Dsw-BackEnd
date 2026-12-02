import { BeforeCreate, BeforeUpdate, Entity, Index, OneToOne, OptionalProps, PrimaryKey, Property, Unique } from '@mikro-orm/core';
import { ObjectId } from 'mongodb';
import { terminosDe } from '../shared/utils/terminos.js';
import { Cliente } from '../cliente/cliente.entity.js';
import { Vendedor } from '../Vendedor/vendedor.entity.js';
import { Operario } from '../operario/operario.entity.js';

export type Rol = 'cliente' | 'vendedor' | 'operario' | 'admin';

/**
 * Un perfil (cliente, vendedor u operario) pertenece a un solo usuario.
 * El índice único cuenta solo los documentos que tienen el perfil cargado: si contara los que
 * lo tienen vacío (null), dos usuarios sin vendedor ya chocarían entre sí. Por eso no se usa el
 * índice que MikroORM crea solo para un OneToOne ("sparse" no deja afuera los null).
 */
const soloConPerfil = (campo: string) => ({ partialFilterExpression: { [campo]: { $type: 'objectId' } } });

@Entity({ collection: 'usuarios' })
@Unique({ name: 'usuario_cliente_unico', properties: ['cliente'], options: soloConPerfil('clienteId') })
@Unique({ name: 'usuario_vendedor_unico', properties: ['vendedor'], options: soloConPerfil('vendedorId') })
@Unique({ name: 'usuario_operario_unico', properties: ['operario'], options: soloConPerfil('operarioId') })
export class Usuario {
    // Campos con valor por defecto: no hace falta pasarlos al crear
    [OptionalProps]?: 'activo' | 'createdAt' | 'updatedAt' | 'terminos';

    @PrimaryKey({ type: 'ObjectId' })
    _id!: ObjectId;

    @Property({ type: 'string', unique: true })
    usuario!: string;

    @Property({ type: 'string', hidden: true })
    contraseña!: string; // bcrypt hash, nunca se serializa

    @Property({ type: 'string' })
    rol!: Rol;

    @Property({ type: 'boolean' })
    activo: boolean = true;

    // Cada usuario se vincula (según su rol) con su perfil de negocio (únicos: ver @Unique arriba)
    @OneToOne(() => Cliente, { owner: true, nullable: true, unique: false, fieldName: 'clienteId' })
    cliente?: Cliente | null;

    @OneToOne(() => Vendedor, { owner: true, nullable: true, unique: false, fieldName: 'vendedorId' })
    vendedor?: Vendedor | null;

    @OneToOne(() => Operario, { owner: true, nullable: true, unique: false, fieldName: 'operarioId' })
    operario?: Operario | null;

    @Property({ type: 'Date' })
    createdAt: Date = new Date();

    @Property({ type: 'Date', onUpdate: () => new Date() })
    updatedAt: Date = new Date();

    /** Palabras de nombre de usuario, normalizadas e indexadas para buscar rápido (shared/utils/terminos.ts). */
    @Property({ type: 'array', hidden: true })
    @Index()
    terminos: string[] = [];

    @BeforeCreate()
    @BeforeUpdate()
    calcularTerminos() {
        this.terminos = terminosDe(this.usuario);
    }
}
