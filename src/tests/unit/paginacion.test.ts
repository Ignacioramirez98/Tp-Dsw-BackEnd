import { describe, it, expect } from 'vitest';
import { armarPagina, condicionDeBusqueda, conBusqueda, leerPaginacion, palabrasDe, regexBusqueda } from '../../shared/utils/paginacion.js';
import { condicionDeTerminos, terminosDe } from '../../shared/utils/terminos.js';
import { BadRequestError } from '../../shared/errors.js';

/** Tests unitarios de la paginación y la búsqueda del lado del servidor. */

const pedido = (query: Record<string, string | undefined>) => ({ query }) as any;

describe('leerPaginacion', () => {
    it('sin "pagina" no pagina (la API devuelve la lista completa)', () => {
        expect(leerPaginacion(pedido({}))).toBeNull();
        expect(leerPaginacion(pedido({ porPagina: '5' }))).toBeNull();
    });

    it('lee la página y usa 10 por página si no se indica', () => {
        expect(leerPaginacion(pedido({ pagina: '3' }))).toEqual({ pagina: 3, porPagina: 10 });
        expect(leerPaginacion(pedido({ pagina: '2', porPagina: '25' }))).toEqual({ pagina: 2, porPagina: 25 });
    });

    it('rechaza valores inválidos con 400', () => {
        for (const query of [{ pagina: '0' }, { pagina: '-1' }, { pagina: '1.5' }, { pagina: 'uno' }, { pagina: '1', porPagina: '0' }, { pagina: '1', porPagina: '101' }]) {
            expect(() => leerPaginacion(pedido(query))).toThrow(BadRequestError);
        }
    });
});

describe('armarPagina', () => {
    it('calcula la cantidad de páginas (al menos 1)', () => {
        expect(armarPagina(['a'], 21, { pagina: 3, porPagina: 10 }).paginacion).toEqual({ pagina: 3, porPagina: 10, total: 21, totalPaginas: 3 });
        expect(armarPagina([], 0, { pagina: 1, porPagina: 10 }).paginacion.totalPaginas).toBe(1);
    });
});

describe('regexBusqueda', () => {
    it('no distingue mayúsculas ni tildes, en los dos sentidos', () => {
        expect(regexBusqueda('perez').test('Pérez')).toBe(true);
        expect(regexBusqueda('PÉREZ').test('perez')).toBe(true);
        expect(regexBusqueda('nandu').test('Ñandú')).toBe(true);
        expect(regexBusqueda('perez').test('Pereyra')).toBe(false);
    });

    it('escapa los caracteres especiales: se buscan como texto', () => {
        expect(regexBusqueda('a.b').test('axb')).toBe(false);
        expect(regexBusqueda('a.b').test('a.b')).toBe(true);
        expect(() => regexBusqueda('([*')).not.toThrow();
        expect(regexBusqueda('(1)').test('Tractor (1)')).toBe(true);
    });
});

describe('condicionDeBusqueda', () => {
    it('separa en palabras y exige que cada una aparezca en algún campo', async () => {
        expect(palabrasDe('  juan   perez ')).toEqual(['juan', 'perez']);
        const condicion = await condicionDeBusqueda('juan perez', (enTerminos) => [enTerminos]);
        expect(condicion).toEqual({ $and: [{ $or: [{ terminos: /^juan/ }] }, { $or: [{ terminos: /^perez/ }] }] });
        expect(await condicionDeBusqueda('   ', () => [])).toBeNull();
    });

    it('una "palabra" sin letras ni números no filtra nada', async () => {
        expect(await condicionDeBusqueda('(*', () => [])).toBeNull();
        expect(await condicionDeBusqueda('juan (*', (t) => [t])).toEqual({ $and: [{ $or: [{ terminos: /^juan/ }] }] });
    });

    it('una palabra que no puede aparecer en ningún lado no devuelve resultados', async () => {
        const condicion = await condicionDeBusqueda('nada', () => []);
        expect(condicion).toEqual({ $and: [{ _id: null }] });
    });

    it('se suma a los filtros que ya tiene la consulta', () => {
        const query = conBusqueda({ estado: 'pendiente', $and: [{ a: 1 }] }, { $and: [{ b: 2 }] });
        expect(query).toEqual({ estado: 'pendiente', $and: [{ a: 1 }, { b: 2 }] });
    });
});

describe('Términos de búsqueda (campo indexado)', () => {
    it('separa los textos en palabras normalizadas, sin repetir', () => {
        expect(terminosDe('Martín', 'Pérez Zubiría', 'martin@mail.com', null, undefined))
            .toEqual(['martin', 'perez', 'zubiria', 'mail', 'com']);
        expect(terminosDe('Ñandú', 'Tractor 120 HP')).toEqual(['nandu', 'tractor', '120', 'hp']);
    });

    it('busca por el comienzo de la palabra, que es lo que puede usar el índice', () => {
        expect(condicionDeTerminos('TRÁC')).toEqual({ terminos: /^trac/ });
        const [condicion] = [condicionDeTerminos('trac')!.terminos as RegExp];
        expect(['tractor'].some((t) => condicion.test(t))).toBe(true);
        expect(['contractor'].some((t) => condicion.test(t))).toBe(false);
    });

    it('una palabra con signos exige que cada parte empiece algún término', () => {
        expect(condicionDeTerminos('juan.pe')).toEqual({ $and: [{ terminos: /^juan/ }, { terminos: /^pe/ }] });
        expect(condicionDeTerminos('(*')).toBeNull();
    });
});
