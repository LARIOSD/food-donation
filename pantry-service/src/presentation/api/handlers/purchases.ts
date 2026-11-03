import type { HttpRequest, HttpResponse } from '../http.js';
import { logError } from '../../../errors.js';
import { resolve } from '../container.js';
import type { PurchasesQuery } from '../schemas/purchases.schema.js';

export async function getPurchases(req: HttpRequest, res: HttpResponse): Promise<void> {
  try {
    const inv = resolve('InventoryPort');
    const query = req.query as PurchasesQuery;
    const purchases = query.from !== undefined && query.to !== undefined
      ? await inv.getPurchases({ from: query.from, to: query.to })
      : await inv.getPurchases();
    res.json({ purchases });
  } catch (cause: unknown) {
    logError(cause);
    res.status(500).json({ error: 'No se pudo leer el historial de compras' });
  }
}
