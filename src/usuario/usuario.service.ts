import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UsuarioRepository, type CampoPerfil } from './usuario.repository.js';
import { Usuario, type Rol } from './usuario.entity.js';
import { loginSchema, crearUsuarioSchema, actualizarUsuarioSchema } from '../validators/usuario.validator.js';
import { config } from '../shared/config.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError, UnauthorizedError } from '../shared/errors.js';
import { IntentosLoginEnBase, type IntentosLogin } from './intentos-login.js';
import { parseId } from '../shared/utils/object-id.js';
import { armarPagina, condicionDeBusqueda, conBusqueda, type Paginacion } from '../shared/utils/paginacion.js';

/** Datos públicos de un usuario (nunca incluye la contraseña). */
function toUsuarioDTO(usuario: Usuario) {
    return {
        _id: usuario._id,
        usuario: usuario.usuario,
        rol: usuario.rol,
        activo: usuario.activo,
        clienteId: usuario.cliente?._id ?? null,
        vendedorId: usuario.vendedor?._id ?? null,
        operarioId: usuario.operario?._id ?? null,
        perfil: nombreDelPerfil(usuario),
        createdAt: usuario.createdAt,
    };
}

/** "Apellido, Nombre" de la persona vinculada, si está cargada (null si no tiene o no se cargó). */
function nombreDelPerfil(usuario: Usuario): string | null {
    const persona = usuario.cliente ?? usuario.vendedor ?? usuario.operario;
    return persona && typeof persona.apellido === 'string' ? `${persona.apellido}, ${persona.nombre}` : null;
}

/** Nombre de cada rol como se ve en la pantalla (para poder buscar "administrador"). */
const ETIQUETA_ROL: Record<Rol, string> = { admin: 'Administrador', vendedor: 'Vendedor', operario: 'Operario', cliente: 'Cliente' };

/** Quién hace el pedido: sirve para que un admin no pueda dejarse afuera a sí mismo. */
export interface ActorUsuario {
    id: string;
}

/** Perfil de negocio que corresponde a cada rol (el admin no tiene). */
const PERFIL_POR_ROL: Record<Rol, CampoPerfil | null> = {
    cliente: 'cliente',
    vendedor: 'vendedor',
    operario: 'operario',
    admin: null,
};

const PERFILES: CampoPerfil[] = ['cliente', 'vendedor', 'operario'];

const CREDENCIALES_INVALIDAS = 'Usuario o contraseña inválidos';

/**
 * Hash de relleno para comparar cuando el usuario no existe: así el login tarda lo mismo
 * exista o no la cuenta, y el tiempo de respuesta no revela qué usuarios hay.
 * Mismo costo (10) que las contraseñas reales.
 */
const HASH_DE_RELLENO = bcrypt.hashSync('relleno-para-usuarios-inexistentes', 10);

export class UsuarioService {
    constructor(
        private readonly repository = new UsuarioRepository(),
        private readonly intentos: IntentosLogin = new IntentosLoginEnBase(),
    ) {}

    /**
     * Login unificado para todos los roles. Devuelve el JWT y los datos del usuario.
     *
     * - Usuario inexistente y contraseña incorrecta responden igual (401, mismo mensaje y mismo
     *   tiempo): no se puede averiguar qué nombres de usuario existen.
     * - Con 5 fallos seguidos, ese nombre queda bloqueado 15 minutos (429).
     * - "Usuario desactivado" (403) solo se informa a quien puso la contraseña correcta.
     */
    async login(input: unknown) {
        const { usuario: nombreUsuario, contraseña } = loginSchema.parse(input);

        const bloqueadoHasta = await this.intentos.bloqueadoHasta(nombreUsuario);
        if (bloqueadoHasta) {
            const minutos = Math.max(1, Math.ceil((bloqueadoHasta.getTime() - Date.now()) / 60_000));
            throw new TooManyRequestsError(`Demasiados intentos fallidos. Probá de nuevo en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`);
        }

        const usuario = await this.repository.findByUsuario(nombreUsuario);
        // Se compara siempre (con un hash de relleno si no existe), para que tarde lo mismo
        const passwordValida = await bcrypt.compare(contraseña, usuario?.contraseña ?? HASH_DE_RELLENO);
        if (!usuario || !passwordValida) {
            await this.intentos.registrarFallo(nombreUsuario);
            throw new UnauthorizedError(CREDENCIALES_INVALIDAS);
        }
        await this.intentos.limpiar(nombreUsuario);
        if (!usuario.activo) throw new ForbiddenError('Usuario desactivado');

        const { _id, usuario: nombre, rol, clienteId, vendedorId, operarioId } = toUsuarioDTO(usuario);

        // El token lleva el perfil vinculado para poder controlar "solo lo propio" en cada ruta
        const token = jwt.sign(
            { id: _id, usuario: nombre, rol, usuarioId: _id, clienteId, vendedorId, operarioId },
            config.jwtSecret,
            { expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'] },
        );

        return { token, data: { usuarioId: _id, usuario: nombre, rol, clienteId, vendedorId, operarioId } };
    }

    async create(input: unknown) {
        const validated = crearUsuarioSchema.parse(input);

        if (await this.repository.findByUsuario(validated.usuario)) {
            throw new ConflictError('El usuario ya existe');
        }
        for (const campo of PERFILES) {
            const perfilId = validated[`${campo}Id`];
            if (perfilId && await this.repository.findByPerfil(campo, parseId(perfilId, `${campo}Id`))) {
                throw new ConflictError(`Ese ${campo} ya tiene un usuario`);
            }
        }

        const usuario = await this.repository.add({
            usuario: validated.usuario,
            contraseña: await bcrypt.hash(validated.contraseña, 10),
            rol: validated.rol,
            // Solo se guarda el perfil que tiene: los otros quedan sin el campo (no en null)
            ...(validated.clienteId && { cliente: parseId(validated.clienteId, 'clienteId') }),
            ...(validated.vendedorId && { vendedor: parseId(validated.vendedorId, 'vendedorId') }),
            ...(validated.operarioId && { operario: parseId(validated.operarioId, 'operarioId') }),
            activo: true,
        });

        return { usuarioId: usuario._id, usuario: usuario.usuario, rol: usuario.rol };
    }

    /** Busca en el nombre de usuario, el rol y el nombre de la persona vinculada. */
    private async consulta(filtros: { busqueda?: string }) {
        const condicion = await condicionDeBusqueda(filtros.busqueda, async (enTerminos, regex) => {
            const [clientes, vendedores, operarios] = await Promise.all([
                this.repository.idsDePerfiles('cliente', enTerminos),
                this.repository.idsDePerfiles('vendedor', enTerminos),
                this.repository.idsDePerfiles('operario', enTerminos),
            ]);
            // Los roles son 4 nombres fijos: se comparan en memoria
            const roles = (Object.keys(ETIQUETA_ROL) as Rol[]).filter((rol) => regex.test(ETIQUETA_ROL[rol]) || regex.test(rol));
            const alternativas: Record<string, unknown>[] = [enTerminos];
            if (roles.length) alternativas.push({ rol: { $in: roles } });
            if (clientes.length) alternativas.push({ cliente: { $in: clientes } });
            if (vendedores.length) alternativas.push({ vendedor: { $in: vendedores } });
            if (operarios.length) alternativas.push({ operario: { $in: operarios } });
            return alternativas;
        });
        return conBusqueda({}, condicion);
    }

    async findAll(filtros: { busqueda?: string } = {}) {
        const usuarios = await this.repository.findAll(await this.consulta(filtros));
        return usuarios.map(toUsuarioDTO);
    }

    async findPage(filtros: { busqueda?: string }, paginacion: Paginacion) {
        const { items, total } = await this.repository.findPage(await this.consulta(filtros), paginacion);
        return armarPagina(items.map(toUsuarioDTO), total, paginacion);
    }

    /**
     * Sesión del usuario logueado, leída de la base (lo usa GET /usuarios/me).
     * protectRoute ya comprobó que la cuenta existe, está activa y coincide con el token.
     */
    async sesion(usuarioId: string) {
        const usuario = await this.repository.findOne({ _id: parseId(usuarioId) });
        if (!usuario) throw new NotFoundError('Usuario no encontrado');
        const { _id, usuario: nombre, rol, clienteId, vendedorId, operarioId, perfil } = toUsuarioDTO(usuario);
        return { usuarioId: _id, usuario: nombre, rol, clienteId, vendedorId, operarioId, perfil };
    }

    async findOne(id: string) {
        const usuario = await this.repository.findOne({ _id: parseId(id) });
        if (!usuario) throw new NotFoundError('Usuario no encontrado');
        const { createdAt, ...dto } = toUsuarioDTO(usuario);
        return dto;
    }

    /**
     * Edita nombre de usuario, contraseña, estado, rol y perfil vinculado.
     * Cambiar el rol obliga a indicar el perfil que le corresponde (clienteId, vendedorId u operarioId).
     */
    async update(id: string, input: unknown, actor: ActorUsuario) {
        const datos = actualizarUsuarioSchema.parse(input);
        const usuarioId = parseId(id);
        const actual = await this.repository.findOne({ _id: usuarioId });
        if (!actual) throw new NotFoundError('Usuario no encontrado');

        if (datos.activo === false && actor.id === usuarioId.toHexString()) {
            throw new ForbiddenError('No podés desactivar tu propio usuario');
        }

        const cambios: Record<string, unknown> = {};

        if (datos.usuario !== undefined && datos.usuario !== actual.usuario) {
            if (await this.repository.findByUsuario(datos.usuario)) throw new ConflictError('El usuario ya existe');
            cambios.usuario = datos.usuario;
        }
        if (datos.contraseña !== undefined) cambios.contraseña = await bcrypt.hash(datos.contraseña, 10);
        if (datos.activo !== undefined) cambios.activo = datos.activo;

        Object.assign(cambios, await this.resolverRolYPerfil(actual, datos));

        const usuario = await this.repository.update(usuarioId, cambios);
        if (!usuario) throw new NotFoundError('Usuario no encontrado');
        const { createdAt, ...dto } = toUsuarioDTO(usuario);
        return dto;
    }

    async activar(id: string, actor: ActorUsuario) {
        return this.update(id, { activo: true }, actor);
    }

    async desactivar(id: string, actor: ActorUsuario) {
        const usuario = await this.update(id, { activo: false }, actor);
        return { usuarioId: usuario._id };
    }

    /**
     * Elimina un usuario. Si está vinculado a un cliente, vendedor u operario no se borra:
     * hay que desactivarlo, para no perder a quién pertenecía. Nadie puede eliminarse a sí mismo.
     */
    async remove(id: string, actor: ActorUsuario) {
        const usuarioId = parseId(id);
        const usuario = await this.repository.findOne({ _id: usuarioId });
        if (!usuario) throw new NotFoundError('Usuario no encontrado');

        if (actor.id === usuarioId.toHexString()) {
            throw new ForbiddenError('No podés eliminar tu propio usuario');
        }
        const perfil = PERFILES.find((campo) => usuario[campo]);
        if (perfil) {
            throw new ConflictError(`No se puede eliminar el usuario porque está vinculado a un ${perfil}: desactivalo en su lugar`);
        }
        await this.repository.delete({ _id: usuarioId });
    }

    /** Calcula los campos de rol y perfil a guardar (vacío si no cambia nada de eso). */
    private async resolverRolYPerfil(actual: Usuario, datos: ActualizarDatos): Promise<Record<string, unknown>> {
        const idsEnviados = PERFILES.filter((campo) => datos[`${campo}Id`] !== undefined);
        const cambiaRol = datos.rol !== undefined && datos.rol !== actual.rol;

        if (actual.rol === 'admin' && (cambiaRol || idsEnviados.length)) {
            throw new BadRequestError('Un administrador no cambia de rol ni se vincula a un perfil');
        }
        if (!cambiaRol && !idsEnviados.length) return {};

        const rolFinal = datos.rol ?? actual.rol;
        const perfilDelRol = PERFIL_POR_ROL[rolFinal];
        const incorrecto = idsEnviados.find((campo) => campo !== perfilDelRol);
        if (incorrecto) throw new BadRequestError(`${incorrecto}Id no corresponde a un usuario con rol ${rolFinal}`);

        const perfilId = perfilDelRol ? datos[`${perfilDelRol}Id`] : undefined;
        if (cambiaRol && perfilDelRol && !perfilId) {
            throw new BadRequestError(`Para pasar a ${rolFinal} indicá ${perfilDelRol}Id`);
        }

        const cambios: Record<string, unknown> = {};
        if (cambiaRol) {
            cambios.rol = rolFinal;
            // El rol nuevo se queda solo con su propio perfil (undefined borra el campo del documento)
            for (const campo of PERFILES) cambios[campo] = undefined;
        }
        if (perfilDelRol && perfilId) {
            const id = parseId(perfilId, `${perfilDelRol}Id`);
            const dueño = await this.repository.findByPerfil(perfilDelRol, id);
            if (dueño && !dueño._id.equals(actual._id)) throw new ConflictError(`Ese ${perfilDelRol} ya tiene un usuario`);
            cambios[perfilDelRol] = id;
        }
        return cambios;
    }
}

type ActualizarDatos = ReturnType<typeof actualizarUsuarioSchema.parse>;
