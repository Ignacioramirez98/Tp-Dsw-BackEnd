import type { MikroORM } from '@mikro-orm/mongodb';

/**
 * Índices que crearon versiones anteriores y ya no van. Los únicos de perfil del usuario
 * (clienteId, vendedorId, operarioId) eran "sparse": contaban los null, así que dos usuarios
 * sin vendedor chocaban y el alta respondía 409 "Ya existe un registro con esos datos".
 */
const INDICES_VIEJOS: Record<string, string[]> = {
    usuarios: ['clienteId_1', 'vendedorId_1', 'operarioId_1'],
};

/**
 * Deja la base con los índices de las entidades: borra los viejos, limpia los perfiles en null
 * de los usuarios y después crea los índices que faltan. Se puede correr las veces que haga falta (el seed lo corre en cada ejecución).
 */
export async function crearIndices(orm: MikroORM): Promise<void> {
    const db = orm.em.getConnection().getDb();
    const existentes = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);

    for (const [coleccion, nombres] of Object.entries(INDICES_VIEJOS)) {
        if (!existentes.includes(coleccion)) continue;
        const actuales = (await db.collection(coleccion).listIndexes().toArray()).map((i) => i.name as string);
        for (const nombre of nombres.filter((n) => actuales.includes(n))) {
            await db.collection(coleccion).dropIndex(nombre);
        }
    }

    // Los intentos de login fallidos se borran solos 24 horas después del último fallo
    await db.collection('intentos_login').createIndex({ ultimoFallo: 1 }, { name: 'intentos_login_ttl', expireAfterSeconds: 24 * 60 * 60 });

    // Los usuarios creados antes guardaban en null los perfiles que no usan: se borra ese campo
    if (existentes.includes('usuarios')) {
        for (const campo of ['clienteId', 'vendedorId', 'operarioId']) {
            await db.collection('usuarios').updateMany({ [campo]: { $type: 'null' } }, { $unset: { [campo]: '' } });
        }
    }

    await orm.getSchemaGenerator().ensureIndexes();
}
