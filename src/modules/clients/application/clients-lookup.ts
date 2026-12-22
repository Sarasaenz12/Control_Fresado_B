/** API pública de lectura de clientes para otros módulos (órdenes). Quien la usa no toca la tabla. */
export abstract class ClientsLookup {
  abstract findById(
    id: string,
  ): Promise<{ id: string; name: string; active: boolean } | null>;
}
