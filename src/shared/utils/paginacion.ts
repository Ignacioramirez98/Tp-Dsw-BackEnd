import type { Request } from 'express';
import { BadRequestError } from '../errors.js';

/**
 * Paginación y búsqueda de los listados del lado del servidor.
 *
 * Un listado se pide paginado con `?pagina=2&porPagina=10&busqueda=juan`.
 * Sin `pagina`, la API devuelve la lista completa como antes (la usan los desplegables de los
 * formularios y los paneles), así ningún cliente existente se rompe.
 */

export interface Paginacion {
    pagina: number;
    porPagina: number;
}

/** Respuesta de un listado paginado. */
export interface Pagina<T> {
    data: T[];
    paginacion: Paginacion & { total: number; totalPaginas: number };
}

export const POR_PAGINA_DEFECTO = 10;
export const POR_PAGINA_MAXIMO = 100;

function entero(valor: unknown, campo: string, minimo: number, maximo: number): number {
    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < minimo || numero > maximo) {
        throw new BadRequestError(`${campo} debe ser un número entero entre ${minimo} y ${maximo}`);
    }
    return numero;
}

/** Lee `pagina` y `porPagina` de la query. Devuelve null si no se pidió paginar. */
export function leerPaginacion(req: Request): Paginacion | null {
    const { pagina, porPagina } = req.query;
    if (pagina === undefined || pagina === '') return null;
    return {
        pagina: entero(pagina, 'pagina', 1, 100_000),
        porPagina: porPagina === undefined || porPagina === ''
            ? POR_PAGINA_DEFECTO
            : entero(porPagina, 'porPagina', 1, POR_PAGINA_MAXIMO),
    };
}

/** Arma la respuesta paginada a partir de la página de resultados y el total que coincide con el filtro. */
export function armarPagina<T>(data: T[], total: number, { pagina, porPagina }: Paginacion): Pagina<T> {
    return {
        data,
        paginacion: { pagina, porPagina, total, totalPaginas: Math.max(1, Math.ceil(total / porPagina)) },
    };
}

/** Cuántos registros saltear para llegar a la página pedida. */
export const desplazamiento = ({ pagina, porPagina }: Paginacion) => (pagina - 1) * porPagina;

// Cada vocal (y la ñ) coincide con sus variantes con tilde: "perez" encuentra "Pérez" y al revés
const VARIANTES: Record<string, string> = {
    a: 'aáàäâ', e: 'eéèëê', i: 'iíìïî', o: 'oóòöô', u: 'uúùüû', n: 'nñ',
};

/** Quita tildes y pasa a minúsculas. */
const sinTildes = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Expresión regular para buscar una palabra dentro de un texto: sin distinguir mayúsculas ni tildes.
 * Los caracteres especiales se escapan, así lo que escribe el usuario nunca se interpreta como regex.
 */
export function regexBusqueda(palabra: string): RegExp {
    const patron = [...sinTildes(palabra)]
        .map((c) => (VARIANTES[c] ? `[${VARIANTES[c]}]` : c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')))
        .join('');
    return new RegExp(patron, 'i');
}

/** Separa la búsqueda en palabras (hasta 5, de hasta 50 caracteres cada una). */
export function palabrasDe(busqueda: string | undefined): string[] {
    return (busqueda ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 5)
        .map((p) => p.slice(0, 50));
}

/**
 * Condición de Mongo para una búsqueda de varias palabras: cada palabra tiene que aparecer
 * en alguno de los campos (así "juan perez" encuentra a Juan en nombre y Pérez en apellido).
 * `condicionesDePalabra` arma, para una palabra, las alternativas donde puede aparecer.
 * Devuelve null si no hay nada que buscar.
 */
export async function condicionDeBusqueda(
    busqueda: string | undefined,
    condicionesDePalabra: (regex: RegExp) => Promise<Record<string, unknown>[]> | Record<string, unknown>[],
): Promise<Record<string, unknown> | null> {
    const palabras = palabrasDe(busqueda);
    if (!palabras.length) return null;
    const porPalabra: Record<string, unknown>[] = [];
    for (const palabra of palabras) {
        const alternativas = await condicionesDePalabra(regexBusqueda(palabra));
        // Si la palabra no puede aparecer en ningún lado, no hay resultados
        porPalabra.push(alternativas.length ? { $or: alternativas } : { _id: null });
    }
    return { $and: porPalabra };
}

/** Busca la palabra en estos campos del propio documento. */
export const enCampos = (campos: string[]) => (regex: RegExp) => campos.map((campo) => ({ [campo]: regex }));

/** Suma la condición de búsqueda a la consulta (respetando otros $and que ya tenga). */
export function conBusqueda(query: Record<string, unknown>, condicion: Record<string, unknown> | null) {
    if (!condicion) return query;
    const previas = (query.$and as unknown[] | undefined) ?? [];
    return { ...query, $and: [...previas, ...(condicion.$and as unknown[])] };
}
