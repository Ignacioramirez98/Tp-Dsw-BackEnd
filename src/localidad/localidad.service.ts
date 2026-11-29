import { LocalidadRepository } from './localidad.repository.js';
import { ClienteRepository } from '../cliente/cliente.repository.js';
import { ConflictError, NotFoundError } from '../shared/errors.js';
import { parseId } from '../shared/utils/object-id.js';
import { armarPagina, condicionDeBusqueda, conBusqueda, enCampos, type Paginacion } from '../shared/utils/paginacion.js';

export class LocalidadService {
    constructor(
        private readonly repository = new LocalidadRepository(),
        private readonly clienteRepository = new ClienteRepository(),
    ) {}

    /** Búsqueda por texto (palabras sueltas, sin distinguir mayúsculas ni tildes). */
    private async consulta(filtros: { busqueda?: string }) {
        return conBusqueda({}, await condicionDeBusqueda(filtros.busqueda, enCampos(['nombre', 'codigo_postal'])));
    }

    async findAll(filtros: { busqueda?: string } = {}) {
        return this.repository.findAll(await this.consulta(filtros));
    }

    async findPage(filtros: { busqueda?: string }, paginacion: Paginacion) {
        const { items, total } = await this.repository.findPage(await this.consulta(filtros), paginacion);
        return armarPagina(items, total, paginacion);
    }

    async findOne(id: string) {
        const localidad = await this.repository.findOne({ _id: parseId(id) });
        if (!localidad) throw new NotFoundError('localidad no encontrada');
        return localidad;
    }

    create(input: Record<string, unknown>) {
        return this.repository.add(input);
    }

    async update(id: string, input: Record<string, unknown>) {
        const localidad = await this.repository.update(parseId(id), input);
        if (!localidad) throw new NotFoundError('localidad no encontrada');
        return localidad;
    }

    async remove(id: string) {
        const localidadId = parseId(id);
        if (await this.clienteRepository.count({ localidad: localidadId })) {
            throw new ConflictError('No se puede eliminar la localidad porque tiene clientes asociados');
        }
        const localidad = await this.repository.delete({ _id: localidadId });
        if (!localidad) throw new NotFoundError('localidad no encontrada');
    }
}
