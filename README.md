# Cinnamon Gardens 3D

A navigable 3D map of the NIBM / SSC / Vidya Mawatha block in Colombo 7, built entirely in code (Three.js).

**Open it:** double-click `dist/index.html`. For development: `npm install`, then `npm run dev` (opens your browser). Blank map? Reload the page; if 3D graphics are turned off in the browser, the page says so.

**Controls:** drag to orbit, right-drag to pan, scroll to zoom, double-click to fly to a spot, click a building for its height, footprint and data source. From the keyboard, once the map has focus: arrow keys pan, Shift + arrows orbit, + and - zoom.
**Compare with screenshot** lays the original Google Maps screenshot under see-through buildings to check the match.

## Where the map comes from

| Layer | Source | Date |
|---|---|---|
| Buildings and roads inside the screenshot | traced from the Google Maps screenshot | matched the live map on 25 Dec 2026 |
| Buildings and roads outside it | OpenStreetMap, plus Google Open Buildings | 25 Dec 2026 |
| Building heights | Google Open Buildings Temporal (0.5 m grid, model estimates) | mid 2023 |
| Roof colours, solar panels, tree cover, shape corrections | Esri / Vantor imagery | 26 Feb 2026 |

Windows, floor lines, tree shapes and rooftop units are illustrative.

## Rebuild the data

```
pip install numpy opencv-python-headless shapely
python tools/build_map.py      # writes src/data/map.json
node tools/bake_roofs.mjs      # writes src/data/roofs.json
npm run build                  # writes dist/index.html
```

`data/raw/query.overpassql` is the OpenStreetMap query; rerun it against an Overpass server and replace `data/raw/osm.json` to refresh.
