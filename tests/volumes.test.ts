import { afterEach, expect, test, vi } from 'vitest'
import { listVolumes, parseVolumes } from '../src/main/volumes'

afterEach(() => {
  vi.unstubAllEnvs()
})

test('читає масив і відкидає зайве', () => {
  const json = JSON.stringify([
    { DeviceID: 'C:', DriveType: 3, VolumeName: 'Система', VolumeSerialNumber: 'AAAA1111' },
    { DeviceID: 'D:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'BBBB2222' },
    { DeviceID: 'E:', DriveType: 2, VolumeName: 'USB', VolumeSerialNumber: 'CCCC3333' },
    { DeviceID: 'F:', DriveType: 2, VolumeName: null, VolumeSerialNumber: null }, // порожній картридер
    { DeviceID: 'Z:', DriveType: 4, VolumeName: 'NAS', VolumeSerialNumber: 'DDDD4444' }
  ])
  expect(parseVolumes(json)).toEqual([
    { id: 'AAAA1111', root: 'C:\\', label: 'Система (C:)', kind: 'fixed' },
    { id: 'BBBB2222', root: 'D:\\', label: 'Диск D:', kind: 'fixed' },
    { id: 'CCCC3333', root: 'E:\\', label: 'USB (E:)', kind: 'removable' }
  ])
})

test('один диск приходить об’єктом, а не масивом', () => {
  const json = JSON.stringify({ DeviceID: 'C:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'A' })
  expect(parseVolumes(json)).toHaveLength(1)
})

test('порожня відповідь дає порожній список', () => {
  expect(parseVolumes('')).toEqual([])
})

test('виклик не вдався: лишається системний диск', async () => {
  vi.stubEnv('SystemDrive', 'S:')
  const volumes = await listVolumes(() => Promise.reject(new Error('немає powershell')))
  expect(volumes).toEqual([{ id: 'S:', root: 'S:\\', label: 'Диск S:', kind: 'fixed' }])
})

test('список порожній: лишається системний диск', async () => {
  vi.stubEnv('SystemDrive', 'S:')
  const volumes = await listVolumes(() => Promise.resolve(''))
  expect(volumes).toEqual([{ id: 'S:', root: 'S:\\', label: 'Диск S:', kind: 'fixed' }])
})
