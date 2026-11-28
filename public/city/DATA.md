# Geographic database

Contains information from OpenStreetMap, which is made available under the Open Database License (ODbL). The derived geographic database in this directory is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The source export, bounding box, hash and counts are in [manifest.json](manifest.json). The distributed JSON tiles are the accessible machine-readable derived database.

- Tile `b`: OSM identifier, outer footprint, interior rings, resulting height, palette index, and base height.
- Tile `r`: two projected endpoints, width in meters, road class, distance along source way, and deterministic seed.
- Tile `t`: projected positions of mapped trees.
- `overview.json`: simplified map strokes from the same road centerlines.

Unmapped heights and some roadway dimensions are approximations. Windows, lighting poles and markings are generated representations.
