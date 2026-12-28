import type { Place } from '../renderer/cityScene'
import type { SpecialId } from './types'

type PartId =
  | 'city'
  | 'okruh'
  | 'district'
  | 'quarter'
  | 'building'
  | 'skyscraper'
  | 'dormitory'
  | 'suburb'
  | 'locked'

export type TermId = PartId | SpecialId

export interface Term {
  id: TermId
  /** What it is called in the city. */
  name: string
  /** What it really is on the computer. */
  real: string
  description: string
}

type Words = Omit<Term, 'id'>

/** From the largest place to the smallest, as the glossary shows them. */
const parts: Record<PartId, Words> = {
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

const specials: Record<SpecialId, Words> = {
  townHall: { name: 'Мерія', real: 'Windows', description: "Звідси керують усім комп'ютером." },
  funPark: { name: 'Парк розваг', real: 'ігри', description: 'Кожна гра тут атракціон.' },
  garden: { name: 'Сад', real: 'фото', description: 'Папка, де переважно фотографії.' },
  cinema: { name: 'Кінотеатр', real: 'відео', description: 'Папка, де переважно відео.' },
  concertHall: { name: 'Філармонія', real: 'музика', description: 'Папка, де переважно музика.' },
  library: { name: 'Бібліотека', real: 'документи', description: 'Папка, де переважно документи й книжки.' },
  workshop: { name: 'Майстерня', real: 'проєкт із git', description: 'Тут щось створюють: у папці є історія змін.' },
  panelHouse: { name: 'Панелька', real: 'node_modules', description: 'Тисячі маленьких пакетів під одним дахом.' },
  port: { name: 'Порт', real: 'завантаження', description: 'Сюди прибуває все з інтернету.' },
  market: { name: 'Ринок', real: 'робочий стіл', description: 'Найжвавіше місце: усе під рукою.' },
  post: { name: 'Пошта', real: 'листи й повідомлення', description: 'Дані месенджерів і поштових програм.' },
  station: { name: 'Вокзал', real: 'браузер', description: 'Звідси вирушають в інтернет.' },
  warehouse: { name: 'Склади', real: 'архіви', description: 'Папка, де переважно запаковані файли.' },
  recycling: { name: 'Сортувальна', real: 'тимчасове й кеш', description: 'Те, що програми залишили після себе.' },
  airfield: { name: 'Повітряний порт', real: 'хмарна папка', description: 'Ці файли є ще й у хмарі.' },
  museum: { name: 'Музей', real: 'найстаріша папка', description: 'Тут найдовше нічого не змінювалося.' },
  fortress: { name: 'Фортеця', real: 'антивірус', description: 'Охороняє місто.' },
  factory: { name: 'Завод', real: 'інструменти розробника', description: 'Програми, якими створюють інші програми.' }
}

const byId: Record<TermId, Words> = { ...parts, ...specials }

export interface TermGroup {
  name: string
  terms: readonly Term[]
}

/** The glossary, in its order. */
export const termGroups: readonly TermGroup[] = [
  { name: 'Частини міста', terms: (Object.keys(parts) as PartId[]).map(termOf) },
  { name: 'Особливі місця', terms: (Object.keys(specials) as SpecialId[]).map(termOf) }
]

export const terms: readonly Term[] = termGroups.flatMap((group) => group.terms)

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
  const { kind, info, special } = place.building
  if (special) return special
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
