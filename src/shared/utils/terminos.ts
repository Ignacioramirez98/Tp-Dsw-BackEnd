/**
 * Búsqueda con índice: cada entidad buscable guarda en `terminos` las palabras de sus campos
 * de texto ya normalizadas (minúsculas, sin tildes, separadas por cualquier signo), y ese campo
 * tiene un índice. Una búsqueda por el principio de la palabra (`^trac`) usa ese índice;
 * una regex sin ancla sobre el texto original (`/trac/i`) obligaba a recorrer toda la colección.
 *
 * Ejemplo: "Martín Pérez Zubiría" + "martin@mail.com" -> ["martin", "perez", "zubiria", "mail", "com"].
 */

/** Quita tildes y pasa a minúsculas ("Ñandú" -> "nandu"). */
export const sinTildes = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palabras normalizadas de un texto, sin repetir. */
function palabrasNormalizadas(texto: string): string[] {
    return sinTildes(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/** Términos de búsqueda de una entidad a partir de sus campos de texto (los vacíos se ignoran). */
export function terminosDe(...textos: (string | null | undefined)[]): string[] {
    return [...new Set(textos.filter((t): t is string => typeof t === 'string').flatMap(palabrasNormalizadas))];
}

/**
 * Condición de Mongo para lo que escribió el usuario como UNA palabra: cada parte tiene que ser
 * el comienzo de algún término ("juan.pe" -> empieza con "juan" y con "pe").
 * Devuelve null si la palabra no tiene letras ni números (no filtra nada).
 */
export function condicionDeTerminos(palabra: string): Record<string, unknown> | null {
    const partes = palabrasNormalizadas(palabra);
    if (!partes.length) return null;
    // Las partes solo tienen [a-z0-9]: no hace falta escapar nada para armar la regex
    const prefijos = partes.map((parte) => new RegExp(`^${parte}`));
    if (prefijos.length === 1) return { terminos: prefijos[0] };
    // Cada condición puede cumplirla un término distinto del mismo documento
    return { $and: prefijos.map((prefijo) => ({ terminos: prefijo })) };
}
