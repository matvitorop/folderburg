import type { SpecialId } from '../../shared/types'
import type { Model } from '../houses'
import { airfield } from './airfield'
import { cinema } from './cinema'
import { concertHall } from './concertHall'
import { factory } from './factory'
import { fortress } from './fortress'
import { funPark } from './funPark'
import { garden } from './garden'
import { library } from './library'
import { market } from './market'
import { museum } from './museum'
import { panelHouse } from './panelHouse'
import { port } from './port'
import { post } from './post'
import { recycling } from './recycling'
import { station } from './station'
import { townHall } from './townHall'
import { warehouse } from './warehouse'
import { workshop } from './workshop'

/** Every model fits the footprint from `config.specials`. */
export const specialModels: Record<SpecialId, Model> = {
  townHall,
  funPark,
  garden,
  cinema,
  concertHall,
  library,
  workshop,
  panelHouse,
  port,
  market,
  post,
  station,
  warehouse,
  recycling,
  airfield,
  museum,
  fortress,
  factory
}

/** The color that stands for each place, such as on the sign of a house that is too small for a model. */
export const specialColors: Record<SpecialId, string> = {
  townHall: '#5fa08f',
  funPark: '#e4574c',
  garden: '#e0567a',
  cinema: '#93424f',
  concertHall: '#5f8fa3',
  library: '#3f7391',
  workshop: '#b8664c',
  panelHouse: '#a9aca8',
  port: '#e8a02e',
  market: '#e39a34',
  post: '#f0c65a',
  station: '#8f4a3a',
  warehouse: '#8aa07a',
  recycling: '#6f9d5b',
  airfield: '#6fa9c4',
  museum: '#6fa39a',
  fortress: '#4f7fa3',
  factory: '#c98a4b'
}
