import type { MongoConnection } from '@mikro-orm/mongodb';
import { getEM } from '../shared/db/conn.js';

/** Intentos fallidos seguidos que se permiten antes de bloquear. */
export const MAX_INTENTOS_FALLIDOS = 5;
/** Cuánto dura el bloqueo. */
export const BLOQUEO_MS = 15 * 60 * 1000;

/**
 * Lleva la cuenta de los logins fallidos por nombre de usuario (exista o no la cuenta,
 * para no revelar cuáles existen). Con MAX_INTENTOS_FALLIDOS seguidos, el nombre queda
 * bloqueado BLOQUEO_MS, aunque después llegue la contraseña correcta.
 */
export interface IntentosLogin {
    /** Hasta cuándo está bloqueado ese nombre de usuario (null si no lo está). */
    bloqueadoHasta(usuario: string): Promise<Date | null>;
    registrarFallo(usuario: string): Promise<void>;
    /** Un login correcto vuelve el contador a cero. */
    limpiar(usuario: string): Promise<void>;
}

interface DocIntento {
    _id: string;
    fallidos: number;
    ultimoFallo: Date;
    bloqueadoHasta?: Date;
}

/** El nombre se compara sin distinguir mayúsculas ni espacios de más. */
const clave = (usuario: string) => usuario.trim().toLowerCase();

/**
 * Versión guardada en MongoDB (colección intentos_login). Se guarda en la base y no en memoria
 * porque en Vercel cada pedido puede caer en una instancia distinta del servidor.
 * El seed le pone un índice TTL: los registros se borran solos 24 horas después del último fallo.
 */
export class IntentosLoginEnBase implements IntentosLogin {
    private coleccion() {
        return (getEM().getConnection() as MongoConnection).getCollection<DocIntento>('intentos_login');
    }

    async bloqueadoHasta(usuario: string): Promise<Date | null> {
        const doc = await this.coleccion().findOne({ _id: clave(usuario) });
        return doc?.bloqueadoHasta && doc.bloqueadoHasta.getTime() > Date.now() ? doc.bloqueadoHasta : null;
    }

    async registrarFallo(usuario: string): Promise<void> {
        const ahora = new Date();
        // $inc atómico: dos intentos simultáneos cuentan los dos
        const resultado: any = await this.coleccion().findOneAndUpdate(
            { _id: clave(usuario) },
            { $inc: { fallidos: 1 }, $set: { ultimoFallo: ahora } },
            { upsert: true, returnDocument: 'after' },
        );
        // Según la versión del driver devuelve el documento o { value: documento }
        const fallidos = (resultado?.value ?? resultado)?.fallidos ?? 0;
        if (fallidos >= MAX_INTENTOS_FALLIDOS) {
            await this.coleccion().updateOne(
                { _id: clave(usuario) },
                { $set: { bloqueadoHasta: new Date(ahora.getTime() + BLOQUEO_MS), fallidos: 0 } },
            );
        }
    }

    async limpiar(usuario: string): Promise<void> {
        await this.coleccion().deleteOne({ _id: clave(usuario) });
    }
}
