# Changelog

All notable changes to this project are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Special folders, such as downloads, git projects, browsers or photo albums, get larger lots of their own in a new city. When such a folder is a whole district, a landmark shows it.
- Your git projects have buildings of their own even among hundreds of other folders.
- Buildings look like houses: tile roofs, chimneys, doors towards the street, and more windows where there are more files. Skyscrapers are glass with a golden top, and closed houses have planks across the door.
- Special folders look like what they are: 18 models such as a town hall for Windows, a port for downloads, a garden for photos, or a fun park with different rides for games. On a small lot the model is smaller, and on a tiny one there is a house with a colored sign. A golden gear on a roof means that your git projects are inside.
- Warm sunlight and shadows. The new `Вигляд` button opens a panel where shadows can be turned off, for example on a weak graphics card; the choice is remembered.
- Special places have names of their own, such as `Мерія` or `Парк розваг`, in the information window and in a second group of the glossary. A house with git projects inside shows how many there are.
- The cursor finds the high parts of special places, such as the spire of the town hall, the top of the wheel, the airship and chimneys, and no longer finds the empty air above the market stalls.
- Pictures, videos and documents inside programs, games and git projects no longer make gardens, cinemas or libraries; only personal files do.
- One folder has at most two gardens, two cinemas and so on: its largest ones. The other folders of the same kind are ordinary houses, and a garden inside a garden has no landmark of its own. Games and git projects are not limited.
- In a new city a special place is as large as its folder deserves: under 100 MB and under 2 GB its lot and its model are smaller. An antivirus, browser, messenger, developer tool or cache under 50 MB is an ordinary house.
- There are three different gardens: with flower beds and a greenhouse, an orchard, and a park with a pond and a pavilion.
- In a new city the town hall stands in the middle of its bank, not at the edge of the city.
- The first start shows what is happening: a row of houses that grows with the scan, how much is done, the state of every drive, and the number of folders and files. If no drive is found, a button tries again.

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
