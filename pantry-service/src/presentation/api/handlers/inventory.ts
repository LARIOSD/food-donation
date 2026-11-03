import type { HttpRequest, HttpResponse } from '../http.js';
import { logError } from '../../../errors.js';
import { resolve } from '../container.js';

export async function getInventory(_req: HttpRequest, res: HttpResponse): Promise<void> {
  try {
    const inv = resolve('InventoryPort');
    const inventory = await inv.getAll();
    res.json({ inventory });
  } catch (cause: unknown) {
    logError(cause);
    res.status(500).json({ error: 'No se pudo leer el inventario' });
  }
}
