import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { channels, type CityApi } from '../shared/api'

/** The window gets only the data, never the IPC event itself. */
function subscribe<T>(channel: string, callback: (data: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, data: T): void => callback(data)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const cityApi: CityApi = {
  getState: () => ipcRenderer.invoke(channels.state),
  rebuild: () => ipcRenderer.invoke(channels.rebuild),
  onSnapshot: (callback) => subscribe(channels.snapshot, callback),
  onStatus: (callback) => subscribe(channels.status, callback)
}

contextBridge.exposeInMainWorld('cityApi', cityApi)
