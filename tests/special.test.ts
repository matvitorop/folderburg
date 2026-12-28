import { expect, test } from 'vitest'
import { addKinds } from '../src/core/fileKinds'
import { holdsPersonalFiles, isOwnProject, specialByContent, specialByName, specialFor } from '../src/core/special'
import type { Surroundings } from '../src/core/special'
import { config } from '../src/shared/config'
import type { FolderNode, KindCounts, SpecialId, Volume } from '../src/shared/types'

const HOME = 'C:\\Users\\me'

const systemDrive: Volume = { id: 'AAAA1111', root: 'C:\\', label: 'C:', kind: 'fixed', isSystem: true, usedBytes: 0 }
const dataDrive: Volume = { id: 'BBBB2222', root: 'D:\\', label: 'D:', kind: 'fixed', isSystem: false, usedBytes: 0 }

const onSystem: Surroundings = {
  volume: systemDrive,
  known: {
    desktop: `${HOME}\\OneDrive\\Стіл`,
    downloads: 'D:\\Завантаження',
    temp: 'C:\\Scratch',
    home: 'D:\\Moved home',
    cloud: ['C:\\Sky\\Work files']
  }
}
const onData: Surroundings = { ...onSystem, volume: dataDrive }

interface FolderOptions {
  size?: number
  files?: number
  kinds?: KindCounts
  hasGit?: boolean
  hasLibrary?: boolean
}

const MIB = 1024 ** 2
/** Enough for every place by name. */
const LARGE = 50 * MIB

/** A made-up folder with one large ordinary file, unless told otherwise. */
function folder(path: string, options: FolderOptions = {}, children: FolderNode[] = []): FolderNode {
  const { size = LARGE, files = 1, kinds: ownKinds = {}, hasGit = false, hasLibrary = false } = options
  const kinds = { ...ownKinds }
  for (const child of children) addKinds(kinds, child.kinds)
  return {
    name: path.split('\\').pop() || path,
    path,
    size: children.reduce((sum, child) => sum + child.size, size),
    fileCount: children.reduce((sum, child) => sum + child.fileCount, files),
    ownSize: size,
    ownFileCount: files,
    bigFiles: [],
    kinds,
    ownKinds,
    hasGit,
    hasLibrary,
    createdMs: 1000,
    modifiedMs: 2000,
    denied: false,
    children
  }
}

const placeOf = (node: FolderNode, around = onSystem): SpecialId | null => specialFor(node, around, config)
const nameOf = (path: string, around = onSystem): SpecialId | null => specialByName(folder(path), around, config)

test('Windows in the root of the system drive is the town hall', () => {
  expect(nameOf('C:\\Windows')).toBe('townHall')
  expect(nameOf('C:\\WINDOWS')).toBe('townHall')
  expect(nameOf('D:\\Windows', onData)).toBeNull()
  expect(nameOf('C:\\Backup\\Windows')).toBeNull()
  expect(nameOf('C:\\Windows.old')).toBeNull()
})

test('the desktop and the downloads are where the system says', () => {
  expect(nameOf(`${HOME}\\OneDrive\\Стіл`)).toBe('market')
  expect(nameOf('d:\\завантаження', onData)).toBe('port')
  // Only the names look right.
  expect(nameOf('C:\\Backup\\Desktop')).toBeNull()
  expect(nameOf('C:\\Backup\\Downloads')).toBeNull()
  expect(nameOf('D:\\Завантаження\\Нове', onData)).toBeNull()
})

test('a known folder is found with a slash at the end', () => {
  const known = { desktop: 'E:\\Desk\\', cloud: ['E:\\Sky\\'] }
  expect(nameOf('E:\\Desk', { volume: dataDrive, known })).toBe('market')
  expect(nameOf('E:\\Sky', { volume: dataDrive, known })).toBe('airfield')
})

test('a computer without known folders works', () => {
  const around = { volume: systemDrive, known: { cloud: [] } }
  expect(nameOf('C:\\Desktop', around)).toBeNull()
  expect(nameOf('C:\\Temp', around)).toBe('recycling')
})

test('cloud folders are the airfield', () => {
  const names = ['OneDrive', 'OneDrive - Firma', 'dropbox', 'Google Drive', 'My Drive', 'iCloudDrive', 'MEGA']
  for (const name of names) expect(nameOf(`${HOME}\\${name}`), name).toBe('airfield')
  expect(nameOf('C:\\Sky\\Work files')).toBe('airfield')
  for (const name of ['MyDropboxBackup', 'Dropbox old', 'MyOneDrive', 'Megaphone', 'Drive']) {
    expect(nameOf(`${HOME}\\${name}`), name).toBeNull()
  }
})

test('game libraries and games are the fun park', () => {
  const paths = ['D:\\SteamLibrary\\steamapps', 'D:\\SteamLibrary\\SteamApps\\Common\\Some Game', 'D:\\Epic Games']
  for (const path of [...paths, 'D:\\GOG Games', 'D:\\Riot Games', 'D:\\XboxGames']) {
    expect(nameOf(path, onData), path).toBe('funPark')
  }
  expect(nameOf('C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher')).toBe('funPark')
  expect(nameOf('D:\\Games', onData)).toBeNull()
  expect(nameOf('D:\\common\\Some Game', onData)).toBeNull()
  expect(nameOf('D:\\SteamLibrary\\steamapps\\common\\Some Game\\Data', onData)).toBeNull()
})

test('node_modules is the panel house', () => {
  expect(nameOf('D:\\Code\\shop\\node_modules', onData)).toBe('panelHouse')
  expect(nameOf('D:\\Code\\shop\\node_modules_old', onData)).toBeNull()
  expect(nameOf('D:\\Code\\shop\\node_modules\\pad', onData)).toBeNull()
})

test('an antivirus is the fortress', () => {
  const names = ['Windows Defender', 'ESET', 'Avast Software', 'AVG', 'Bitdefender', 'Malwarebytes']
  for (const name of [...names, 'Kaspersky Lab', 'McAfee', 'Norton']) {
    expect(nameOf(`C:\\Program Files\\${name}`), name).toBe('fortress')
  }
  expect(nameOf('C:\\Program Files\\Windows Mail')).toBeNull()
  expect(nameOf('C:\\Program Files\\Nortonia')).toBeNull()
})

test('browsers are the station', () => {
  const names = ['Google\\Chrome', 'Microsoft\\Edge', 'Mozilla', 'Mozilla Firefox', 'BraveSoftware']
  for (const name of [...names, 'Opera Software', 'Vivaldi']) {
    expect(nameOf(`C:\\Program Files\\${name}`), name).toBe('station')
  }
  // Both parts of the name are needed, as whole folders.
  for (const path of ['D:\\Chrome', 'D:\\Google', 'D:\\Edge', 'D:\\NotGoogle\\Chrome']) {
    expect(nameOf(path, onData), path).toBeNull()
  }
})

test('messengers and mail are the post', () => {
  const names = ['Telegram Desktop', 'Viber', 'ViberPC', 'WhatsApp', 'Discord', 'Slack', 'Signal', 'Thunderbird']
  for (const name of [...names, 'Microsoft\\Teams', 'Microsoft\\Outlook']) {
    expect(nameOf(`${HOME}\\AppData\\Roaming\\${name}`), name).toBe('post')
  }
  for (const path of ['D:\\Teams', 'D:\\Outlook', 'D:\\Signals', 'D:\\Telegram']) {
    expect(nameOf(path, onData), path).toBeNull()
  }
})

test('tools for making programs are the factory', () => {
  const names = ['dotnet', 'nodejs', 'Microsoft Visual Studio', 'Microsoft SDKs', 'Windows Kits', 'JetBrains']
  for (const name of [...names, 'Docker', 'Java', 'Android\\Sdk', '.nuget', '.cargo', '.rustup', '.gradle']) {
    expect(nameOf(`C:\\Tools\\${name}`), name).toBe('factory')
  }
  for (const path of ['D:\\Sdk', 'D:\\Android', 'D:\\cargo', 'D:\\JavaScript']) {
    expect(nameOf(path, onData), path).toBeNull()
  }
})

test('temporary files are recycling', () => {
  for (const name of ['$Recycle.Bin', 'Temp', 'tmp', 'cache', 'Caches', '.cache', 'npm-cache']) {
    expect(nameOf(`D:\\${name}`, onData), name).toBe('recycling')
  }
  expect(nameOf('C:\\Scratch')).toBe('recycling')
  expect(nameOf('D:\\Code\\shop\\src\\cache', onData)).toBe('recycling')
  for (const name of ['Templates', 'cached', 'my-cache', 'Scratch']) {
    expect(nameOf(`D:\\${name}`, onData), name).toBeNull()
  }
})

test('a small program or a small cache is an ordinary house', () => {
  const names = ['ESET', 'Mozilla', 'Discord', 'nodejs', 'temp']
  for (const name of names) {
    expect(placeOf(folder(`D:\\${name}`, { size: LARGE }), onData), name).not.toBeNull()
    // Not a garden either, even with nothing but pictures inside.
    const small = folder(`D:\\${name}`, { size: LARGE - 1, files: 100, kinds: { photo: 100 } })
    expect(placeOf(small, onData), name).toBeNull()
    expect(placeOf(folder('D:\\Vendor', { size: 0 }, [small]), onData), name).not.toBe('station')
  }
  expect(placeOf(folder('C:\\Scratch', { size: LARGE - 1 }))).toBeNull()

  // The other places do not depend on the size.
  const others: [string, SpecialId][] = [
    ['C:\\Windows', 'townHall'],
    [`${HOME}\\OneDrive\\Стіл`, 'market'],
    ['D:\\Завантаження', 'port'],
    ['D:\\Dropbox', 'airfield'],
    ['D:\\Epic Games', 'funPark'],
    ['D:\\Code\\shop\\node_modules', 'panelHouse']
  ]
  for (const [path, place] of others) expect(placeOf(folder(path, { size: 1 })), path).toBe(place)
})

test('a small folder with such a name is ordinary, whatever is inside', () => {
  for (const name of ['nodejs', 'temp', 'cache', 'Discord', 'ESET', 'Mozilla']) {
    for (const inside of ['node_modules', 'Epic Games']) {
      const child = folder(`D:\\${name}\\${inside}`, { size: 8 * MIB })
      expect(placeOf(folder(`D:\\${name}`, { size: 2 * MIB }, [child]), onData), `${name}, ${inside}`).toBeNull()
    }
  }
  // Any other folder still takes the place of its largest child.
  const child = folder('D:\\tools\\node_modules', { size: 8 * MIB })
  expect(placeOf(folder('D:\\tools', { size: 2 * MIB }, [child]), onData)).toBe('panelHouse')
})

test('a git project of the user is a workshop', () => {
  const project = folder('D:\\Code\\shop', { hasGit: true })
  expect(isOwnProject(project, onData, config)).toBe(true)
  expect(placeOf(project, onData)).toBe('workshop')

  const plain = folder('D:\\Code\\shop')
  expect(isOwnProject(plain, onData, config)).toBe(false)
  expect(placeOf(plain, onData)).toBeNull()
})

test('git projects of programs are not workshops', () => {
  const paths = [
    `${HOME}\\AppData\\Local\\Editor\\plugin`,
    `${HOME}\\.vscode`,
    `${HOME}\\.vscode\\extensions\\plugin`,
    'C:\\Program Files\\Editor',
    'C:\\program files (x86)\\Editor',
    'C:\\ProgramData\\Editor',
    'C:\\Windows\\Editor',
    'D:\\Code\\shop\\node_modules\\pad'
  ]
  for (const path of paths) {
    const node = folder(path, { hasGit: true })
    expect(isOwnProject(node, onSystem, config), path).toBe(false)
    expect(placeOf(node), path).toBeNull()
  }
  // Whole names only.
  const similar = folder('D:\\Windows apps\\shop.net', { hasGit: true })
  expect(isOwnProject(similar, onData, config)).toBe(true)
})

test('many files of one kind decide the place', () => {
  const places = [
    ['photo', 30, 'garden'],
    ['video', 5, 'cinema'],
    ['music', 30, 'concertHall'],
    ['document', 30, 'library'],
    ['archive', 10, 'warehouse']
  ] as const
  for (const [kind, enough, place] of places) {
    expect(specialByContent({ [kind]: enough }, enough, config), kind).toBe(place)
    expect(specialByContent({ [kind]: enough - 1 }, enough - 1, config), kind).toBeNull()
    // Exactly half of all files, and just below it.
    expect(specialByContent({ [kind]: enough }, enough * 2, config), kind).toBe(place)
    expect(specialByContent({ [kind]: enough }, enough * 2 + 1, config), kind).toBeNull()
  }
  expect(specialByContent({ photo: 30 }, 100, config)).toBeNull()
  expect(specialByContent({}, 0, config)).toBeNull()
})

test('only personal files decide the place by their kind', () => {
  const photos = { files: 100, kinds: { photo: 100 } }
  const personal = ['D:\\Photos\\2024', `${HOME}\\Pictures`, 'D:\\Windows photos', 'D:\\Steamboats', 'D:\\Games\\maps']
  for (const path of personal) expect(placeOf(folder(path, photos)), path).toBe('garden')

  const foreign = [
    'D:\\Steam\\userdata\\1\\760\\remote\\2\\screenshots',
    'D:\\SteamLibrary\\steamapps\\common\\Some Game\\Textures',
    'D:\\Epic Games\\Some Game\\Textures',
    'C:\\Windows\\Web',
    'C:\\Program Files\\Editor\\icons',
    'c:\\program files (x86)\\Editor\\icons',
    'C:\\ProgramData\\Editor\\icons',
    `${HOME}\\AppData\\Local\\Editor\\icons`,
    `${HOME}\\.editor\\icons`,
    'D:\\Tools\\.icons',
    'D:\\Old\\node_modules\\pad\\icons'
  ]
  for (const path of foreign) expect(placeOf(folder(path, photos)), path).toBeNull()
  for (const [kind, files] of [['video', 5], ['music', 30], ['document', 30], ['archive', 10]] as const) {
    expect(placeOf(folder('C:\\ProgramData\\Editor\\files', { files, kinds: { [kind]: files } })), kind).toBeNull()
  }
})

test('a folder with a library is a program, but not the desktop and the downloads', () => {
  const photos = { files: 100, kinds: { photo: 100 } }
  expect(holdsPersonalFiles(folder('D:\\Editor', photos), onData, config)).toBe(true)
  const program = folder('D:\\Editor', { ...photos, hasLibrary: true })
  expect(holdsPersonalFiles(program, onData, config)).toBe(false)
  expect(placeOf(program, onData)).toBeNull()
  for (const path of [`${HOME}\\OneDrive\\Стіл`, 'D:\\Завантаження']) {
    expect(holdsPersonalFiles(folder(path, { hasLibrary: true }), onData, config), path).toBe(true)
  }
  // A drive is not a folder: a stray file in its root says nothing about the rest.
  expect(holdsPersonalFiles(folder('D:\\', { hasLibrary: true, hasGit: true }), onData, config)).toBe(true)
})

test('of two equal kinds the first in the list wins', () => {
  expect(specialByContent({ archive: 30, document: 30 }, 60, config)).toBe('library')
  expect(specialByContent({ music: 30, video: 30 }, 60, config)).toBe('cinema')
  expect(specialByContent({ video: 30, photo: 30 }, 60, config)).toBe('garden')
})

test('a folder is the place of its largest child', () => {
  const google = (chrome: number, rest: number): FolderNode =>
    folder('C:\\Program Files\\Google', { size: 0, files: 0 }, [
      folder('C:\\Program Files\\Google\\Drive File Stream', { size: rest * MIB }),
      folder('C:\\Program Files\\Google\\Chrome', { size: chrome * MIB })
    ])
  expect(placeOf(google(60, 40))).toBe('station')
  expect(placeOf(google(59, 41))).toBeNull()

  const steam = folder('D:\\SteamLibrary', { size: 1 }, [folder('D:\\SteamLibrary\\steamapps')])
  expect(placeOf(steam, onData)).toBe('funPark')
})

test('a folder with many subfolders is not the place of its largest child', () => {
  const vendor = (others: number): FolderNode =>
    folder('D:\\Vendor', { size: 0 }, [
      folder('D:\\Vendor\\Mozilla', { size: LARGE }),
      ...Array.from({ length: others }, (_, i) => folder(`D:\\Vendor\\part${i}`, { size: 1 }))
    ])
  expect(placeOf(vendor(4), onData)).toBe('station')
  expect(placeOf(vendor(5), onData)).toBeNull()
})

test('the home folder and Users are never the place of their largest child', () => {
  const withTools = (path: string): FolderNode => folder(path, { size: 0 }, [folder(`${path}\\.gradle`)])
  for (const path of [HOME, 'C:\\Users', 'c:\\users\\Somebody else']) {
    expect(placeOf(withTools(path)), path).toBeNull()
  }
  expect(placeOf(withTools('D:\\Moved home'), onData)).toBeNull()
  // Folders inside the home folder and folders that are only called so are like any other.
  for (const path of [`${HOME}\\tools`, 'C:\\Backup\\Users']) expect(placeOf(withTools(path)), path).toBe('factory')
  expect(placeOf(withTools('D:\\Users'), onData)).toBe('factory')
})

test('only some places pass to the parent', () => {
  const parentOf = (child: FolderNode): FolderNode =>
    folder(child.path.slice(0, child.path.lastIndexOf('\\')), { size: 1, files: 100 }, [child])
  const children: [FolderNode, SpecialId][] = [
    [folder('C:\\Windows'), 'townHall'],
    [folder(`${HOME}\\OneDrive\\Стіл`), 'market'],
    [folder('D:\\Files\\Dropbox'), 'airfield'],
    [folder('D:\\Code\\shop', { hasGit: true }), 'workshop'],
    [folder('D:\\Files\\2019', { files: 30, kinds: { photo: 30 } }), 'garden']
  ]
  for (const [child, place] of children) {
    expect(placeOf(child), child.path).toBe(place)
    // The desktop lies in OneDrive, which is a place by its own name.
    expect(placeOf(parentOf(child)), child.path).toBe(place === 'market' ? 'airfield' : null)
  }
  // Only from a child, not from a grandchild.
  const library = folder('D:\\Games\\Steam', { size: 0 }, [folder('D:\\Games\\Steam\\steamapps')])
  expect(placeOf(library, onData)).toBe('funPark')
  expect(placeOf(folder('D:\\Games', { size: 0 }, [library]), onData)).toBeNull()
})

test('the first rule wins', () => {
  const photos = { files: 100, kinds: { photo: 100 } }
  expect(placeOf(folder('D:\\Code\\pictures', { ...photos, hasGit: true }), onData)).toBe('workshop')
  expect(placeOf(folder('D:\\Завантаження', { files: 100, kinds: { archive: 100 } }), onData)).toBe('port')
  expect(placeOf(folder(`${HOME}\\OneDrive`, photos))).toBe('airfield')
  expect(placeOf(folder('D:\\cache', { hasGit: true }), onData)).toBe('recycling')

  // A project with heavy packages is still a project.
  const packages = folder('D:\\Code\\shop\\node_modules', { size: 9000 })
  expect(placeOf(folder('D:\\Code\\shop', { hasGit: true }, [packages]), onData)).toBe('workshop')
  // Content is more important than the largest child.
  const album = folder('D:\\Album', photos, [folder('D:\\Album\\cache', { size: 9000 })])
  expect(placeOf(album, onData)).toBe('garden')
})

test('an empty and a denied folder are ordinary', () => {
  const nothing = { size: 0, files: 0 }
  expect(placeOf(folder('D:\\Dropbox', nothing), onData)).toBeNull()
  expect(placeOf(folder('D:\\New', nothing, [folder('D:\\New\\cache', nothing)]), onData)).toBeNull()
  expect(placeOf({ ...folder('D:\\$Recycle.Bin', nothing), denied: true }, onData)).toBeNull()
  // The files are empty: no child is the largest.
  const zeros = folder('D:\\Zeros', { size: 0 }, [folder('D:\\Zeros\\cache', { size: 0 })])
  expect(placeOf(zeros, onData)).toBeNull()
})

test('an ordinary folder and a drive are ordinary', () => {
  expect(placeOf(folder('D:\\Notes'), onData)).toBeNull()
  expect(placeOf(folder('D:\\'), onData)).toBeNull()
})
