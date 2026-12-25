# G1729: Geyser Chronograph

A single-screen, browser-native arcade game about synchronizing chronograph relays across geothermal basins.

Players operate vent-steam chronograph rigs across geothermal geyser basins, synchronizing staggered relays to a master beat as ambient temperatures shift and eruption pressure blocks routes.

## Run

Open `index.html` in a modern browser, or serve this directory with any static HTTP server. No build step, dependencies, or external assets are required.

## Objective

Synchronize each relay hand with the master beat by venting when their needles meet. Level 1 is a steady, two-relay tutorial. Level 2 adds expanding and contracting temperatures, four relays across two split lanes, and paired locks: match both relays in a lane within the pair window. Steam recharges over time; avoid the telegraphed eruption wall and finish before the basin timer expires.

Synchronize both stages to win. Losing all three hull points or letting a stage timer expire ends the run. Your best score is saved in local browser storage when available.

## Project

- `index.html` contains the accessible game shell and overlays.
- `styles.css` provides the responsive interface.
- `game.js` contains the Canvas renderer, simulation, input, and audio.

## Controls

- **Space / click:** Vent a steam pulse and synchronize the selected relay. Space also starts from the menu.
- **Left / Right or click a relay:** Select a relay.
- **Enter:** Start or retry.
- **P / Esc:** Pause or resume.
- **M:** Toggle sound.
- **Pointer / touch:** Tap a relay to select and vent; press and drag elsewhere to steer.

The game is dependency-free and can be hosted as a static GitHub Pages site.
