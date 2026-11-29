import { ObjectId } from 'mongodb';
import { BaseRepository } from '../shared/base.repository.js';
import { ItemVenta } from './item-venta.entity.js';
import { Venta } from './venta.entity.js';

export interface ItemVentaInput {
    producto: ObjectId;
    cantidad: number;
    precioUnitario: number;
}

export class VentaRepository extends BaseRepository<Venta> {
    protected readonly entity = Venta;
    protected readonly orden = { fechaContacto: 'desc' } as const;
    protected readonly populate = ['cliente', 'cliente.localidad', 'vendedor', 'items', 'items.producto', 'servicios'];

    /** Igual que findAll, pero de la más nueva a la más vieja. */
    public override async findAll(filters: Record<string, unknown> = {}): Promise<Venta[]> {
        return this.em.find(Venta, filters, {
            populate: this.populate as any,
            orderBy: { fechaContacto: 'desc' },
        });
    }

    /** Crea la venta junto con sus ítems en un solo flush. */
    public async addConItems(data: any, items: ItemVentaInput[]): Promise<Venta> {
        const venta = this.em.create(Venta, data);
        for (const item of items) {
            venta.items.add(this.em.create(ItemVenta, { ...item, venta }));
        }
        await this.em.flush();
        return venta;
    }

    /** Actualiza la venta y, si se envían ítems, reemplaza los anteriores. */
    public async updateConItems(id: ObjectId, data: any, items?: ItemVentaInput[]): Promise<Venta | undefined> {
        const venta = await this.em.findOne(Venta, { _id: id }, { populate: ['items'] });
        if (!venta) return undefined;

        this.em.assign(venta, data);
        if (items) {
            venta.items.removeAll(); // orphanRemoval borra los ítems viejos
            for (const item of items) {
                venta.items.add(this.em.create(ItemVenta, { ...item, venta }));
            }
        }
        await this.em.flush();
        return venta;
    }

    /** Venta con sus ítems y productos cargados, lista para cambiar de estado y tocar el stock. */
    public async findParaGestionar(id: ObjectId): Promise<Venta | undefined> {
        const venta = await this.em.findOne(Venta, { _id: id }, { populate: ['items', 'items.producto', 'cliente', 'cliente.localidad'] });
        return venta ?? undefined;
    }

    /**
     * Guarda en un solo flush los cambios de la venta y de las entidades que se modificaron
     * junto con ella (ej. el stock de los productos), así no queda un estado a medias.
     */
    public async guardarCambios(venta: Venta, data: Record<string, unknown>): Promise<void> {
        this.em.assign(venta, data);
        await this.em.flush();
    }

    public async delete(item: { _id: ObjectId }): Promise<Venta | undefined> {
        const venta = await this.em.findOne(Venta, { _id: item._id }, { populate: ['items'] });
        if (!venta) return undefined;

        await this.em.remove(venta).flush(); // cascade borra también los ítems
        return venta;
    }

    /** Ids de las ventas que tienen alguno de estos productos (para buscar ventas por producto). */
    public async ventasConProductos(productoIds: ObjectId[]): Promise<ObjectId[]> {
        if (!productoIds.length) return [];
        const items = await this.em.fork().find(ItemVenta, { producto: { $in: productoIds } }, { fields: ['venta'] as any });
        return items.map((item) => item.venta._id);
    }

    public async hasProducto(productoId: ObjectId): Promise<boolean> {
        return (await this.em.count(ItemVenta, { producto: productoId })) > 0;
    }

    public async hasServicio(servicioId: ObjectId): Promise<boolean> {
        return (await this.em.count(Venta, { servicios: servicioId })) > 0;
    }

    public async hasCliente(clienteId: ObjectId): Promise<boolean> {
        return (await this.em.count(Venta, { cliente: clienteId })) > 0;
    }

    public async hasVendedor(vendedorId: ObjectId): Promise<boolean> {
        return (await this.em.count(Venta, { vendedor: vendedorId })) > 0;
    }
}
