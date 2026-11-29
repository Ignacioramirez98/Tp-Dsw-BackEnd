import { Request, Response } from 'express';
import { FacturaService } from './factura.service.js';
import { queryString } from '../shared/utils/query.js';
import { leerPaginacion } from '../shared/utils/paginacion.js';

const service = new FacturaService();

/** Listado. Con ?pagina=N devuelve esa página y el total; sin pagina, la lista completa (desplegables). */
export async function findAll(req: Request, res: Response) {
    const filtros = {
        clienteId: queryString(req, 'clienteId'),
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

/** GET /ventas/:id/factura */
export async function findByVenta(req: Request, res: Response) {
    res.json({ data: await service.findByVenta(req.params.id, req.user) });
}

/** POST /ventas/:id/facturar */
export async function facturar(req: Request, res: Response) {
    const data = await service.facturar(req.params.id, req.user);
    res.status(201).json({ message: 'Venta facturada', data });
}
