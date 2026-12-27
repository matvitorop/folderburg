# Folderburg

A local Windows app that shows the folders of your computer as a 3D city. Drives and large folders become districts, smaller folders become buildings, and a bigger folder gets a taller building. Point at any place to see its name, path, size, number of files and dates. The glossary in the app explains what each place really is.

![A made-up city in Folderburg](docs/images/city.jpg)

*A made-up city, not a real computer.*

This is an early version: one city for all fixed drives, with streets, parks and a river, but the buildings are still plain blocks. The interface is in Ukrainian, and the window is called «Місто з диска».

## Your files are safe

- The app reads only names and metadata: sizes, dates and types. It never opens the contents of a file.
- It never changes, moves or deletes your files. It writes only to its own data folder, where it keeps the last city and its design.
- It does not follow symbolic links and does not need administrator rights.
- It has no local server, and the window has no access to the file system.

## Start

You need Windows and Node.js 22.12 or newer.

```powershell
npm install
npm run shortcut
```

The second command builds the app and puts the shortcut «Місто з диска» on the desktop. Run it again after you change the code or move the project folder.

The first launch scans the drives and shows the progress. Later launches show the saved city at once and update it in the background.

| Action | Mouse |
|---|---|
| Move across the city | drag with the left button |
| Turn and tilt | drag with the right button |
| Zoom to the cursor | wheel |
| Return to the first view | the `До центру` button or the `Home` key |

## The city

A river divides the city. Windows and programs stand on one bank; personal files, Steam libraries and other drives stand on the other.

Every city has one of three characters:

- **Old town**: narrow winding streets and a hill at the plaza.
- **Port**: a wide city around a bay, with piers and boats.
- **Avenues**: wide, almost straight streets and a large plaza.

Every place stays where it is between launches: new, deleted and resized folders do not move the others. For a different city, press `Перебудувати місто` and confirm. The city gets another character and new places, and the old city cannot be brought back. Your files do not change.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | starts the app for development |
| `npm run shortcut` | builds the app and creates the desktop shortcut |
| `npm run typecheck` | checks types |
| `npm test` | runs the unit tests |
| `npm run e2e` | builds the app and tests its real window on a made-up disk |

All thresholds, such as the number of buildings and the width of streets, are in [src/shared/config.ts](src/shared/config.ts).

## Known limits

- A new folder is one building until you rebuild the city, even if it is large.
- A drive that is not connected during a rebuild loses its places. When it returns, it stands in the suburbs.
- Sizes of system folders are incomplete, because some of them are closed without administrator rights.
- USB drives that Windows reports as fixed stand among the ordinary drives. Other removable drives are not shown yet.

## Documentation

The [design](docs/superpowers/specs/2026-12-22-disk-city-design.md) and the [stage 1 plan](docs/superpowers/plans/2026-12-23-disk-city-stage-1.md) are in Ukrainian. The [changelog](CHANGELOG.md) lists what each version added.

## License

[MIT](LICENSE)
