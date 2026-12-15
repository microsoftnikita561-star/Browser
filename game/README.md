# Vilnius: Gedimino

Browser open-world game: central Vilnius at 1:1 scale, from the Seimas along Gedimino pr. to Cathedral Square.

- Real building footprints, heights, streets, trees, benches, crossings and ~1100 real venues (OpenStreetMap / Overture Maps data).
- Walk, drive traffic or parked cars, rent Bolt-style e-scooters through the in-game phone.
- Pedestrians, traffic, day/night cycle.

## Run

    npm install
    npm run build
    python3 -m http.server 8377   # then open http://localhost:8377

## Rebuild the map

`tools/fetch.py` downloads Overture Maps layers for the bounding box, `tools/build_map.py` converts them to `game/data/map.json`
(needs `pyarrow`, `shapely`, `numpy`).

## Credits and licences

- Map data © OpenStreetMap contributors (ODbL) via Overture Maps; places from Overture (CDLA-Permissive-2.0).
- three.js (MIT). Animations: Mixamo Xbot from the three.js examples.
- Avatars: Ready Player Me (CC BY-NC 4.0), AvatarSDK and Avaturn samples (non-commercial). **Non-commercial use only.**
- Cars: Kenney Car Kit (CC0), Sketchbook car (MIT). Details in `assets/models/ASSETS.md`.
- Facade, ground and sign textures are generated procedurally in `src/textures.js`; they are not photographs of the real buildings.
