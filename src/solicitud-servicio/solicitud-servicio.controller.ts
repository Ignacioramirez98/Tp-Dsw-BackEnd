import { Request, Response } from 'express';
import { SolicitudServicioService } from './solicitud-servicio.service.js';
import { queryString } from '../shared/utils/query.js';
import { leerPaginacion } from '../shared/utils/paginacion.js';

const service = new SolicitudServicioService();

/** Listado. Con ?pagina=N devuelve esa página y el total; sin pagina, la lista completa (desplegables). */
export async function findAll(req: Request, res: Response) {
    const filtros = {
        estado: queryString(req, 'estado'),
        desde: queryString(req, 'desde'),
        hasta: queryString(req, 'hasta'),
        busqueda: queryString(req, 'busqueda'),
    };
    const paginacion = leerPaginacion(req);
    res.json(paginacion ? await service.findPage(filtros, paginacion, req.user) : { data: await service.findAll(filtros, req.user) });
}

export async function findOne(req: Request, res: Response) {
    res.json({ data: await service.findOne(req.params.id, req.user) });
}

export async function add(req: Request, res: Response) {
    const data = await service.create(req.body.sanitizedInput, req.user);
    res.status(201).json({ message: 'Solicitud creada', data });
}

export async function aceptar(req: Request, res: Response) {
    const data = await service.aceptar(req.params.id, req.body.sanitizedInput, req.user);
    res.json({ message: 'Solicitud aceptada', data });
}

export async function finalizar(req: Request, res: Response) {
    const data = await service.finalizar(req.params.id, req.body.sanitizedInput, req.user);
    res.json({ message: 'Solicitud finalizada', data });
}

export async function cancelar(req: Request, res: Response) {
    const data = await service.cancelar(req.params.id, req.body.sanitizedInput, req.user);
    res.json({ message: 'Solicitud cancelada', data });
}
