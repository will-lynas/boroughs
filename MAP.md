# Map data and licence

**Contains OS data © Crown copyright and database right 2026.**

The London borough map and favicon silhouette are derived from Ordnance Survey [Boundary-Line OpenData](https://www.ordnancesurvey.co.uk/products/boundary-line), October 2026, under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). This licence applies to the map data and the data-derived outline, independently of the application code licence. Follow [OS's OpenData attribution guidance](https://www.ordnancesurvey.co.uk/opendata) when displaying or redistributing them.

## Source and processing

- Source: the [official OS Boundary-Line download listing](https://api.os.uk/downloads/v1/products/BoundaryLine/downloads), Great Britain ESRI Shapefile `bdline_essh_gb.zip`, release `2026-10`. MD5 `8ae4efb798d5762dcb2989212ef11d6d`; SHA-256 `acf9f862ae29c13b92d9a8dd89310f2689a704045d4bb70d92398a869e554290`.
- `Data/GB/district_borough_unitary_region.shp`: 32 London boroughs plus the separate City of London, selected by official codes `E09000001`–`E09000033`. The same-release `Data/GB/english_region_region.shp` feature `E12000007` independently checks the unsimplified London extent. These are administrative boundaries, including tidal water where assigned by the source, not a land-only or built-up-area outline.
- Microscopic source gaps and overlaps were repaired jointly with 1 mm snapping and gap-width settings, then shared edges were simplified together with a 5 m Visvalingam–Whyatt tolerance and rounded to the nearest 0.1 m. The final coverage was checked for matching edges, no overlaps and a single London exterior with no holes. Compared with the official district geometries, the largest measured Hausdorff distance was 13.19 m; the largest symmetric difference was about 0.052% of an authority’s area. The favicon uses a further simplified union of the displayed areas.
- Shapes use north-up British National Grid (EPSG:27700) in kilometres with the same origin as Counties: `x = (easting − 75000) / 1000`, `y = (670000 − northing) / 1000`. The London extent is padded by six grid units after rounding each edge outwards. Anchors are interior centres computed with a maximum-inscribed-circle search. The SVG paths are compatible with Counties’ `fill-rule="evenodd"`.
