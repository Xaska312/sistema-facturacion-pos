/** Convierte un nombre comercial en un identificador válido: "Tienda Doña Ana" → "tienda_dona_ana". */
export function slugify(text: string): string {
  let slug = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 41);
  if (slug && !/^[a-z]/.test(slug)) {
    slug = ('n_' + slug).slice(0, 41);
  }
  return slug;
}

/**
 * Identificador del negocio sin preguntarlo (decisión 385): sale del nombre; si queda muy corto se completa, y con
 * {@code suffix} (cuando el identificador ya existe) se le agrega al final sin pasarse de 41 caracteres.
 */
export function businessSlug(name: string, suffix = ''): string {
  let slug = slugify(name) || 'negocio';
  if (slug.length < 3) {
    slug = `${slug}_negocio`;
  }
  const tail = suffix ? `_${suffix}` : '';
  return slug.slice(0, 41 - tail.length).replace(/_+$/, '') + tail;
}
