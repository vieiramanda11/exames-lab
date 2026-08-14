const ACCENTS = new RegExp('[\\u0300-\\u036f]', 'g');

/**
 * Derive a stable snake_case itemKey from an item name, matching the convention
 * seen in exams.json (lowercase, accent-stripped, parentheticals dropped,
 * spaces/hyphens/punctuation collapsed to underscores).
 *
 * "TGP (ALT)"                 -> "tgp"
 * "Acido Folico"             -> "acido_folico"
 * "Anti-HBc Total (IgM+IgG)" -> "anti_hbc_total"
 * "Fezes - Sangue"           -> "fezes_sangue"
 */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(ACCENTS, '') // strip accents
    .replace(/\([^)]*\)/g, ' ') // drop (parentheticals)
    .replace(/\[[^\]]*\]/g, ' ') // drop [brackets]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_') // non-alphanumeric -> _
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}
