import { contextBridge } from 'electron'
import type { CityApi } from '../shared/api'

const cityApi: CityApi = {}

contextBridge.exposeInMainWorld('cityApi', cityApi)
