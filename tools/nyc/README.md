# New York's own data

The city in OpenWorld is built from the city's own records, not guessed. The scripts here turn them into one small set of files per map tile in `client/public/nyc` (about 90 MB for all five boroughs, not kept in the repository; another 75 MB are the map itself, so that the city is there without a network). Without those files OpenWorld still runs: it draws the buildings and streets of OpenStreetMap instead.

| What you see | Where it comes from |
| --- | --- |
| The shape of every building: walls, setbacks, roofs, towers | [NYC 3-D Building Model](https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_3DBuildingModel.md), aerial survey of 2014 |
| Buildings since then, those that were half built then, and those torn down | [Building Footprints](https://data.cityofnewyork.us/City-Government/Building-Footprints/5zhs-2jue) |
| How high the newest ones are, and finished ones that are not on that list yet | the city's building permits ([DOB NOW](https://data.cityofnewyork.us/d/w9ak-ipjd), [the older jobs](https://data.cityofnewyork.us/d/ic3t-wcy2)) and [certificates of occupancy](https://data.cityofnewyork.us/d/pkdm-hqz6); those that are not on the list stand on their tax lot ([MapPLUTO](https://www.nyc.gov/content/planning/pages/resources/datasets/mappluto-pluto-change)), cut to the floor area that was filed (`permits.py`). Towers at full height that nobody lives in yet: `standing.json`, with where that was read |
| Their setbacks and roofs | building parts of OpenStreetMap; where there are none, the city's laser scan of May 2021, which [New York State](https://gis.ny.gov/lidar) keeps (`ftp://ftp.gis.ny.gov/elevation/LIDAR/NYC_2021`); towers finished after it, by hand from the city's aerial photo of 2024 (`towers.json`); what stands higher in the scan than the survey and the lists say is added from it (`more.json`) |
| Material, color, floors, year, address | [PLUTO](https://data.cityofnewyork.us/City-Government/Primary-Land-Use-Tax-Lot-Output-PLUTO-/64uk-42ks), the Landmarks Commission's building database, facade inspections, OpenStreetMap, and `known.txt` for well-known towers |
| Roofs, courts and yards | the city's aerial photo of spring 2024, loaded while you look around (it was taken in a low sun: what lies in the shade of a tower gets its light back while it is drawn). Roofs finished since then are plain gray |
| The ground | [Mapterhorn](https://mapterhorn.com), from the survey of 2014; pits that were open then and hills built since come from the laser scan of 2021 (`land.py`) |
| The Staten Island Ferry and the cargo ships | the ferry's timetable and course; the shipping channel through the Narrows and the Kill Van Kull (`client/src/earth/harbor-routes.ts`). Not live: where a ship is follows from the time of day |
| Curbs, sidewalks, medians, squares | [NYC Planimetrics](https://github.com/CityOfNewYork/nyc-planimetrics), 2022 |
| How wide a street is, its lanes | [Street Centerline](https://data.cityofnewyork.us/City-Government/Centerline/3mf9-qshr) |
| Street trees, their kind and trunk | [Forestry Tree Points](https://data.cityofnewyork.us/Environment/Forestry-Tree-Points/hn5i-inap) |
| How tall a tree is and how wide its crown | the laser scan of 2021 (Manhattan up to 110th Street and the parts of the other boroughs with the most new buildings); elsewhere worked out from the trunk |
| Trees in parks and gardens, lawns, bare soil | [Land Cover Raster](https://data.cityofnewyork.us/Environment/Land-Cover-Raster-Data-2017-6in-Resolution/he6d-2qns), laser survey of 2017 |
| Lawns and playing fields newer than that, artificial turf, trees in new parks | what OpenStreetMap says is grass or a field, checked in the city's aerial photo of 2024; trees from the laser scan of 2021 |
| Hydrants, bus shelters, litter baskets, newsstands, LinkNYC kiosks, benches, bicycle racks | the city's lists of each on [NYC Open Data](https://opendata.cityofnewyork.us) |
| Traffic signals, crosswalks, subway entrances, mailboxes, the names of shops | OpenStreetMap |
| Elevated tracks and their stations, subway grates | OpenStreetMap, and [Railroad structures](https://github.com/CityOfNewYork/nyc-planimetrics) of the same survey as the curbs |
| How high the elevated tracks and their stations are | the laser survey of 2014 (USGS 3DEP, `NY_NewYorkCity`), the points beside every track |
| Lamp posts | OpenStreetMap, and the city's list of [poles offered to phone companies](https://data.cityofnewyork.us/d/tbgj-tdd6) |
| Rooftop water tanks, cooling towers | the city's registrations of both |

What is not exact, because nobody publishes it: the outline of some 1,400 buildings that were finished since the list was last brought up to date (their lot, height and floor area are right), towers that are still going up (they are left out until they are at full height), how a facade is laid out in detail (windows follow the building's floors, age and type), the lettering and colors of a shop's sign, and most lamp posts (22,000 are on record, the rest stand as far apart as they usually do). What the screens of Times Square show changes every few seconds in life: here they show inventions of our own. And the season: the city is always in leaf, and the sun climbs at least as high as in the middle of September. (With the real low sun of winter most streets lie in shadow all day.)

## Making the files

Python 3.11 or later with `numpy shapely pyproj pyogrio scipy rasterio`. Put the downloads into `data/`, results go to `out/` (set `NYC_DATA` and `NYC_OUT` for other places).

```
python shape.py <area.gdb> <out.pickle>     # 1: the survey's 20 areas, one after another
python newer.py                             #    what was built or torn down since
python scan.py names 200 && python scan.py fetch 0/1     #    what the laser saw of it (the index of the scan goes to data/scan/)
python tiles.py split && python tiles.py make all      # 2, 3: buildings, with what they are made of (dress.py)
python tiles.py missing all && python tiles.py more    #    parts of buildings that only the laser saw (`more.json`); then `make` those tiles again
python ways.py prepare && python ways.py things        # 4: streets, trees and what stands there
python cover.py <NYC_2017_LiDAR_LandCover.img> all     #    ground and crowns
python lawns.py osm && python lawns.py all             #    lawns and turf that survey does not know (photos go to data/lawns/, 130 MB)
python ways.py make all
python land.py <folder for the terrain tiles>            # where the ground has changed since the terrain was surveyed, into the code
node map.mjs                                # the map and the hills, to ship along
python rails.py points && python rails.py heights       # the heights of the elevated tracks, into the code (needs laspy and lazrs)
python boardwalks.py                        # the boardwalks along the ocean: outlines and measured decks, into the code
python cyclone.py                           # the measured track of the Coney Island Cyclone (goes by hand into landmarks/cyclone.ts)
node --import tsx tools/nyc/check.mts       # from the repository's root, every time after `tiles.py make`: are the buildings whose height is known as high as they should be
node --import tsx tools/nyc/bridge-roads.mts   # from the repository's root, only when the map or a great bridge changes: the map's lines on the bridges, for their test
node --import tsx tools/nyc/landmarks.mts   # from the repository's root, only when a landmark is added: its measured shape into the code
```

`PART=0/2` and `PART=1/2` split the long steps between two runs. The files then go to `client/public/nyc/<x>/<y>.nyc` (buildings) and `.way` (everything else), with a list of them in `client/public/nyc/tiles.json`: `"4825/6156"` for buildings, `"4825/6156w"` for the rest.
