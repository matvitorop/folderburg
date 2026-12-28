# Changelog

All notable changes to this project are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-12-28

Buildings now show what your folders are. After the update your city keeps its design: no street and no building moves. Special places appear at once on the lots they have, often smaller than they should be. Press `Перебудувати місто` to give them their full size and land of their own; that also moves everything else.

The first launch of this version scans the drives again before it shows the city.

### Added

- 18 special places that you can recognize from above, such as a town hall for Windows, a port for downloads, a market for the desktop, a fun park for games, workshops for your git projects, and gardens, cinemas and libraries for your photos, videos and documents. The oldest of your personal folders is a museum.
- Special places have names of their own in the information window, and a second group in the glossary explains them.
- Your git projects are visible even among hundreds of other folders. A golden gear on a roof means that there are projects inside, and the information window says how many.
- A screen for the first launch: a row of houses grows with the scan, and you see how much is done, the state of every drive, and the number of folders and files. If no drive is found or the scan stops, it says so and a button tries again.
- The `Вигляд` button opens a panel where shadows can be turned off, for example on a weak graphics card. The choice is remembered.

### Changed

- Buildings are houses instead of plain blocks: they have tile roofs, chimneys and doors towards the street, and more files mean more windows. Skyscrapers are glass with a golden top, and closed houses have planks across the door.
- The city has warm sunlight and shadows.
- In a narrow window the buttons show only their icons.

### Fixed

- When a scan crashed, the app could look as if it were still scanning, and the city could not be rebuilt until a restart.

## [0.2.0] - 2026-12-27

The shape of a city: streets, a river, the sea and hills. The first launch of this version scans the drives and builds a new city.

### Added

- Every place in the city is kept between launches: new, deleted and resized folders do not move the others.
- The `Перебудувати місто` button gives the city a new character and new places after a confirmation. Your files do not change.
- Trees in the blocks and parks, woods around the city, three bridges between the banks, a monument on the plaza, boats, and piers in a port.

### Changed

- Buildings stand along curved streets and are turned to face them, instead of a grid of rectangles. System folders and personal files stand on different banks.
- The city has real ground: a river, the sea with a sandy shore, low hills under the streets and high ones around the city, painted streets, lawns, parks and a plaza, and fog in the distance. A district under the cursor gets an outline on the ground.
- The camera follows the ground and never goes under it.

## [0.1.0] - 2026-12-27

The first public version: the whole computer as one 3D city of plain blocks.

### Added

- A scan of all fixed drives in the background. It reads only names and metadata, and never follows links.
- A 3D city: drives and large folders become districts, smaller folders become buildings, and a bigger folder gets a taller building.
- The saved city appears at once on the next launch and is updated in the background.
- An information panel for the place under the cursor: type, path, size, number of files and dates.
- City words for every place, such as «Округ · диск» and «Хмарочос · великий файл», and a glossary that explains all nine.
- A camera that cannot leave the city. The `До центру` button and the `Home` key return to the first view.
- A script that creates a desktop shortcut.

### Changed

- The app is now called `folderburg` instead of `disk-city`. This moves its data folder, so the first launch scans the drives again. The old folder `%APPDATA%\disk-city` is no longer used and can be deleted.
