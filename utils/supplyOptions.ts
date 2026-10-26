/**
 * The dropdowns that each site edits for itself (Supplies → Settings; migrations 033, 041):
 * a supply's Unit of measure and Category, and a vendor's How to order. These are only
 * the lists a site STARTS with — the site's own lists live in supply_options
 * (server/utils/supplyOptions.ts). Written for the operating supplies of a
 * medical-device distribution center.
 */
export type SupplyOptionKind = 'uom' | 'category' | 'order_method'

/**
 * label — the field's name on screen; plural — the list's heading in Settings; noun — how
 * a sentence names one ("Added ordering method "Phone""); max — the longest name allowed.
 */
export const SUPPLY_OPTION_KINDS: { key: SupplyOptionKind; label: string; plural: string; noun: string; max: number }[] = [
  { key: 'uom', label: 'Unit of measure', plural: 'Units of measure (UofM)', noun: 'unit of measure', max: 30 },
  { key: 'category', label: 'Category', plural: 'Categories', noun: 'category', max: 60 },
  { key: 'order_method', label: 'How to order', plural: 'How to order (vendors)', noun: 'ordering method', max: 60 },
]

export const isSupplyOptionKind = (v: unknown): v is SupplyOptionKind => v === 'uom' || v === 'category' || v === 'order_method'

export const DEFAULT_SUPPLY_OPTIONS: Record<SupplyOptionKind, string[]> = {
  uom: ['each', 'box', 'case', 'roll', 'pack', 'bundle', 'pallet', 'carton'],
  category: [
    'Boxes & cartons',
    'Void fill & cushioning',
    'Bags & pouches',
    'Tape & adhesives',
    'Stretch wrap & strapping',
    'Pallets & slip sheets',
    'Labels & tags',
    'Printer supplies',
    'Office supplies',
    'Safety & PPE',
    'Cleaning & janitorial',
    'Tools & equipment',
    'Other',
  ],
  // Michael's list, Oct 25.
  order_method: ['Ariba', 'Email', 'Website'],
}
