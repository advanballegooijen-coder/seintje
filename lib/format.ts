export const CHAIN_NAMES: Record<string, string> = {
  jumbo: 'Jumbo', ah: 'Albert Heijn', plus: 'PLUS', lidl: 'Lidl', aldi: 'ALDI', dirk: 'Dirk', spar: 'SPAR',
  hoogvliet: 'Hoogvliet', dekamarkt: 'DekaMarkt', poiesz: 'Poiesz', vomar: 'Vomar', kruidvat: 'Kruidvat', etos: 'Etos',
}

export function euro(n: number | string | null | undefined) {
  if (n === null || n === undefined || n === '') return ''
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(Number(n))
}

/** "per kilo" / "per liter" / "per stuk" voor een prijsgrens. */
export function unitLabel(unit: string | null | undefined) {
  if (unit === 'g') return 'per kilo'
  if (unit === 'ml') return 'per liter'
  return 'per stuk'
}

/** Prijs per kilo, liter of stuk. */
export function unitPrice(price: number | null, sizeValue: number | null, unit: string | null) {
  if (!price || !sizeValue) return null
  if (unit === 'g' || unit === 'ml') return (Number(price) / Number(sizeValue)) * 1000
  return Number(price) / Number(sizeValue)
}
