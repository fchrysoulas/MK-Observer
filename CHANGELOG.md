# Changelog

All notable changes to MK-Observer are documented in this file.

## [0.5.9]

### Fixed

- Keep the Floating Chat Window at its configured height when messages change or D&D roll cards expand, with scrolling inside the window.
- Resynchronize Directed camera views after scene loading and deliver the final GM pan after the sample interval.
- Clear automatic camera targets when no eligible tokens remain and recalculate framing after resizing.
- Respect effective canvas limits without repeatedly chasing an unreachable view; coordinate observer-only limits and snapshot transitions with MK-Scene-Gallery.

## [0.5.8]

### Added

- GM-only JSON settings export and import, with validation, import confirmation, and preservation of the current Observer User when the saved user is unavailable or is a GM.

## [0.5.7]

### Fixed

- Native chat notification anchors now align to the browser viewport, including the left side of the screen, instead of Foundry's transformed right-side UI panel.

## [0.5.6]

### Added

- Added a Native Chat Notifications observer mode that preserves Foundry's transient chat and roll cards without opening a persistent chat window.
- Added nine screen anchors with independent one-pixel horizontal and vertical offsets for positioning native chat notifications.

## [0.5.5]

### Changed

- Scene-limit margins now act as fixed screen-space padding on the locked observer viewport at every zoom level.
- Pixel-based numeric settings now use one-pixel increments.

## [0.5.4]

### Changed

- Scene-limit margins now accept values from -500 to 500 pixels; negative values expand a camera limit outward and positive values move it inward.

## [0.5.3]

### Added

- Added independent top, bottom, left, and right scene-limit margins in pixels.

### Fixed

- Restored the Floating Chat Window on Foundry VTT v13 and v14 by resolving the supported chat UI and sidebar popout references.

### Changed

- Updated the MIT license copyright attribution.

## [0.5.2]

### Changed

- Dropped Foundry VTT v12 compatibility; MK-Observer now requires Foundry VTT v13 or v14.

## [0.5.1]

### Added

- Added an optional observer-only scene camera limit that constrains pan and zoom to the active scene.

## [0.5.0]

### Changed

- Added installation through the Foundry VTT module manifest.
- Updated release downloads to use versioned GitHub release assets.
- Clarified the manual installation steps in the README.

## [0.4.0]

### Added

- Initial public release of MK-Observer.
- Observer camera modes for automatic, GM-directed, and manual operation.
- Manual token and group tracking from the Token HUD.
- Floating Chat Window and Detached Browser Window support, with v12 and v13 fallbacks.
- Observer-only controls for hiding chat inputs and Dice So Nice 3D dice.
