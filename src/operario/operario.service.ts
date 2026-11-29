import { OperarioRepository } from './operario.repository.js';
import { ServicioRepository } from '../servicio/servicio.repository.js';
import { SolicitudServicioRepository } from '../solicitud-servicio/solicitud-servicio.repository.js';
import { UsuarioRepository } from '../usuario/usuario.repository.js';
import { ConflictError, NotFoundError } from '../shared/errors.js';
import { parseId } from '../shared/utils/object-id.js';
import { armarPagina, condicionDeBusqueda, conBusqueda, enCampos, type Paginacion } from '../shared/utils/paginacion.js';

export class OperarioService {
    constructor(
        private readonly repository = new OperarioRepository(),
        private readonly servicioRepository = new ServicioRepository(),
        private readonly solicitudRepository = new SolicitudServicioRepository(),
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
        const operario = await this.repository.findOne({ _id: parseId(id) });
        if (!operario) throw new NotFoundError('operario no encontrado');
        return operario;
    }

    create(input: Record<string, unknown>) {
        return this.repository.add(input);
    }

    async update(id: string, input: Record<string, unknown>) {
        const operario = await this.repository.update(parseId(id), input);
        if (!operario) throw new NotFoundError('operario no encontrado');
        return operario;
    }

    async remove(id: string) {
        const operarioId = parseId(id);
        if (await this.servicioRepository.count({ operario: operarioId })) {
            throw new ConflictError('No se puede eliminar el operario porque tiene servicios asignados');
        }
        if (await this.solicitudRepository.hasOperario(operarioId)) {
            throw new ConflictError('No se puede eliminar el operario porque tiene solicitudes de servicio asignadas');
        }
        const operario = await this.repository.delete({ _id: operarioId });
        if (!operario) throw new NotFoundError('operario no encontrado');
        // Sin perfil, su usuario ya no puede entrar
        await this.usuarioRepository.desactivarYDesvincular('operario', operarioId);
    }
}
