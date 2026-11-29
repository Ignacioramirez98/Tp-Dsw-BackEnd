import { Request, Response } from 'express';
import { ServicioService } from './servicio.service.js';
import { queryString } from '../shared/utils/query.js';
import { leerPaginacion } from '../shared/utils/paginacion.js';

const service = new ServicioService();

/** Agrega la URL de la imagen subida (si hay) a los datos recibidos. */
function conImagen(req: Request, res: Response) {
    const input = { ...req.body.sanitizedInput };
    // La URL la deja el middleware de subida: /uploads/... en desarrollo o la de Vercel Blob en producción
    if (res.locals.imagenUrl) input.imagenUrl = res.locals.imagenUrl;
    return input;
}

/** Listado. Con ?pagina=N devuelve esa página y el total; sin pagina, la lista completa (desplegables). */
export async function findAll(req: Request, res: Response) {
    const filtros = {
        descripcion: queryString(req, 'descripcion'),
        operarioId: queryString(req, 'operarioId'),
        busqueda: queryString(req, 'busqueda'),
    };
    const paginacion = leerPaginacion(req);
    res.json(paginacion ? await service.findPage(filtros, paginacion) : { data: await service.findAll(filtros) });
}

export async function findOne(req: Request, res: Response) {
    res.json({ data: await service.findOne(req.params.id) });
}

export async function add(req: Request, res: Response) {
    const data = await service.create(conImagen(req, res));
    res.status(201).json({ message: 'servicio creado', data });
}

export async function update(req: Request, res: Response) {
    const data = await service.update(req.params.id, conImagen(req, res));
    res.json({ message: 'servicio actualizado exitosamente', data });
}

export async function remove(req: Request, res: Response) {
    await service.remove(req.params.id);
    res.json({ message: 'servicio eliminado exitosamente' });
}
