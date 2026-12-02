import { unstable_cache, revalidateTag } from 'next/cache';
import { dbService } from '@/services/dbService';

// Claves con datos sensibles/privados: nunca se cachean en CDN ni en Data Cache.
export const PRIVATE_KEYS = new Set(['store_orders', 'store_affiliates', 'store_paid_affiliates', 'store_visits']);

// Única lista de claves legibles sin sesión admin (contenido del catálogo/sitio público).
// Cualquier otra clave de /api/store exige cookie de administrador (lista blanca, no lista negra).
export const PUBLIC_STORE_KEYS = new Set([
  'store_products',
  'store_site_config',
  'store_hero_slides',
  'store_offers',
  'store_cat_slides',
  'store_categories',
  'store_policies',
]);

// max-age=0: el navegador siempre revalida (nunca queda pegado en versiones viejas).
// El CDN (Vercel Edge) NO se invalida con revalidateTag, así que su ventana debe ser corta:
// un cambio hecho en /admin llega a todas las sedes/países en ≤ ~30 s (antes hasta ~6 min).
export const PUBLIC_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=10',
};
export const PRIVATE_CACHE_HEADERS = {
  'Cache-Control': 'private, no-store',
};

const tagFor = (key: string) => `store:${key}`;

/** Lectura compartida: una sola consulta a Supabase por clave cada 60 s (o hasta invalidación). */
export function getCachedStoreValue(key: string) {
  return unstable_cache(() => dbService.get(key), ['store_data', key], {
    tags: [tagFor(key)],
    revalidate: 60,
  })();
}

/** Invalida la caché de una clave; llamar solo tras guardar desde /admin. */
export function invalidateStoreKey(key: string) {
  revalidateTag(tagFor(key), { expire: 0 });
}
