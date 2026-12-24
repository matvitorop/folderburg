/** Contract between the window and the main process. Methods are added along with features. */
export interface CityApi {}

declare global {
  interface Window {
    cityApi: CityApi
  }
}
