import type { Place } from '../renderer/cityScene'

export type TermId =
  | 'city'
  | 'okruh'
  | 'district'
  | 'quarter'
  | 'building'
  | 'skyscraper'
  | 'dormitory'
  | 'suburb'
  | 'locked'

export interface Term {
  id: TermId
  /** What it is called in the city. */
  name: string
  /** What it really is on the computer. */
  real: string
  description: string
}

const byId: Record<TermId, Omit<Term, 'id'>> = {
  city: { name: 'Місто', real: "увесь комп'ютер", description: 'Усі постійні диски разом.' },
  okruh: { name: 'Округ', real: 'диск', description: "Найбільша частина міста: один диск комп'ютера." },
  district: {
    name: 'Район',
    real: 'велика папка',
    description: 'Папка просто на диску, в якій вистачає місця на цілі квартали.'
  },
  quarter: { name: 'Квартал', real: 'папка в папці', description: 'Менша частина району або іншого кварталу.' },
  building: {
    name: 'Будинок',
    real: 'папка',
    description: 'Папка з усім, що в ній лежить. Що більше вона займає, то вищий будинок.'
  },
  skyscraper: { name: 'Хмарочос', real: 'великий файл', description: 'Один файл понад 5 ГБ.' },
  dormitory: {
    name: 'Гуртожиток',
    real: 'файли без папки',
    description: 'Файли, що лежать просто в районі чи кварталі.'
  },
  suburb: {
    name: 'Приватний сектор',
    real: 'багато малих папок',
    description: 'Найменші папки кварталу, зібрані разом.'
  },
  locked: { name: 'Зачинений будинок', real: 'немає доступу', description: 'Windows не дозволяє зазирнути всередину.' }
}

/** From the largest place to the smallest, as the glossary shows them. */
export const terms: readonly Term[] = (Object.keys(byId) as TermId[]).map(termOf)

export function termFor(place: Place): Term {
  return termOf(termIdFor(place))
}

function termOf(id: TermId): Term {
  return { id, ...byId[id] }
}

function termIdFor(place: Place): TermId {
  if (place.type === 'district') {
    const { level } = place.district
    return level === 0 ? 'okruh' : level === 1 ? 'district' : 'quarter'
  }
  const { kind, info } = place.building
  if (info.denied) return 'locked'
  switch (kind) {
    case 'folder':
    case 'landmark':
      return 'building'
    case 'tower':
      return 'skyscraper'
    case 'loose':
      return 'dormitory'
    case 'merged':
      return 'suburb'
  }
}
