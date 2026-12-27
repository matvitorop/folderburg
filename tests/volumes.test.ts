import { afterEach, expect, test, vi } from 'vitest'
import { listVolumes, parseVolumes } from '../src/main/volumes'

afterEach(() => {
  vi.unstubAllEnvs()
})

test('reads an array and drops irrelevant disks', () => {
  vi.stubEnv('SystemDrive', 'C:')
  const json = JSON.stringify([
    { DeviceID: 'C:', DriveType: 3, VolumeName: 'Система', VolumeSerialNumber: 'AAAA1111' },
    { DeviceID: 'D:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'BBBB2222' },
    { DeviceID: 'E:', DriveType: 2, VolumeName: 'USB', VolumeSerialNumber: 'CCCC3333' },
    { DeviceID: 'F:', DriveType: 2, VolumeName: null, VolumeSerialNumber: null }, // empty card reader
    { DeviceID: 'Z:', DriveType: 4, VolumeName: 'NAS', VolumeSerialNumber: 'DDDD4444' }
  ])
  expect(parseVolumes(json)).toEqual([
    { id: 'AAAA1111', root: 'C:\\', label: 'Система (C:)', kind: 'fixed', isSystem: true },
    { id: 'BBBB2222', root: 'D:\\', label: 'Диск D:', kind: 'fixed', isSystem: false },
    { id: 'CCCC3333', root: 'E:\\', label: 'USB (E:)', kind: 'removable', isSystem: false }
  ])
})

test('accepts a single disk as an object instead of an array', () => {
  const json = JSON.stringify({ DeviceID: 'C:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'A' })
  expect(parseVolumes(json)).toHaveLength(1)
})

test('returns an empty list for an empty response', () => {
  expect(parseVolumes('')).toEqual([])
})

test('falls back to the system disk when the query fails', async () => {
  vi.stubEnv('SystemDrive', 'S:')
  const volumes = await listVolumes(() => Promise.reject(new Error('no powershell')))
  expect(volumes).toEqual([{ id: 'S:', root: 'S:\\', label: 'Диск S:', kind: 'fixed', isSystem: true }])
})

test('falls back to the system disk when the list is empty', async () => {
  vi.stubEnv('SystemDrive', 'S:')
  const volumes = await listVolumes(() => Promise.resolve(''))
  expect(volumes).toEqual([{ id: 'S:', root: 'S:\\', label: 'Диск S:', kind: 'fixed', isSystem: true }])
})
