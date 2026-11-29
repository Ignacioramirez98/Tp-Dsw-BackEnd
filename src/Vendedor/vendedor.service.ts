import { VendedorRepository } from './vendedor.repository.js';
import { VentaRepository } from '../venta/venta.repository.js';
import { UsuarioRepository } from '../usuario/usuario.repository.js';
import { ConflictError, NotFoundError } from '../shared/errors.js';
import { parseId } from '../shared/utils/object-id.js';
import { armarPagina, condicionDeBusqueda, conBusqueda, enCampos, type Paginacion } from '../shared/utils/paginacion.js';

export class VendedorService {
    constructor(
        private readonly repository = new VendedorRepository(),
        private readonly ventaRepository = new VentaRepository(),
        private readonly usuarioRepository = new UsuarioRepository(),
    ) {}

    /** Búsqueda por texto (palabras sueltas, sin distinguir mayúsculas ni tildes). */
    private async consulta(filtros: { busqueda?: string }) {
        return conBusqueda({}, await condicionDeBusqueda(filtros.busqueda, enCampos(['nombre', 'apellido', 'dni', 'mail'])));
    }

    async findAll(filtros: { busqueda?: string } = {}) {
        return this.repository.findAll(await this.consulta(filtros));
    }

    async findPage(filtros: { busqueda?: string }, paginacion: Paginacion) {
        const { items, total } = await this.repository.findPage(await this.consulta(filtros), paginacion);
        return armarPagina(items, total, paginacion);
    }

    async findOne(id: string) {
        const vendedor = await this.repository.findOne({ _id: parseId(id) });
        if (!vendedor) throw new NotFoundError('vendedor no encontrado');
        return vendedor;
    }

    create(input: Record<string, unknown>) {
        return this.repository.add(input);
    }

    async update(id: string, input: Record<string, unknown>) {
        const vendedor = await this.repository.update(parseId(id), input);
        if (!vendedor) throw new NotFoundError('vendedor no encontrado');
        return vendedor;
    }

    async remove(id: string) {
        const vendedorId = parseId(id);
        if (await this.ventaRepository.hasVendedor(vendedorId)) {
            throw new ConflictError('No se puede eliminar el vendedor porque tiene ventas asociadas');
        }
        const vendedor = await this.repository.delete({ _id: vendedorId });
        if (!vendedor) throw new NotFoundError('vendedor no encontrado');
        // Sin perfil, su usuario ya no puede entrar
        await this.usuarioRepository.desactivarYDesvincular('vendedor', vendedorId);
    }
}
