/** Контракт між вікном і головним процесом. Методи додаються разом із функціями. */
export interface CityApi {}

declare global {
  interface Window {
    cityApi: CityApi
  }
}
