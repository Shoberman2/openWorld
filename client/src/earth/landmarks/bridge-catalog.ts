// The great bridges among the landmarks (pure data, the chunk worker reads it too): where they stand is measured in build/nyc-bridges.ts,
// the models are in bridges.ts. Height: the highest point over the sea (m).
import { BRIDGES, type BridgeId } from '../build/nyc-bridges.ts';
import type { Landmark } from './catalog.ts';

const ALL: [id: string, of: BridgeId, name: string, over: string, height: number][] = [
  ['brooklyn', 'brooklyn', 'Brooklyn Bridge', 'East River', 84], ['manhattanbr', 'manhattan', 'Manhattan Bridge', 'East River', 102.3],
  ['williamsburgbr', 'williamsburg', 'Williamsburg Bridge', 'East River', 102.4], ['queensborobr', 'queensboro', 'Queensboro Bridge', 'East River at 59th St', 111],
  ['gwb', 'gwb', 'George Washington Bridge', 'Hudson River at 178th St', 182.3], ['vnb', 'vnb', 'Verrazzano-Narrows Bridge', 'The Narrows', 211],
  ['whitestone', 'whitestone', 'Bronx-Whitestone Bridge', 'East River', 115.4], ['throgs', 'throgs', 'Throgs Neck Bridge', 'East River', 109.4],
  ['rfk', 'rfk', 'Robert F. Kennedy Bridge', 'Hell Gate', 105.5], ['rfklift', 'rfklift', 'Robert F. Kennedy Bridge', 'Harlem River', 66.8],
  ['hellgate', 'hellgate', 'Hell Gate Bridge', 'Hell Gate', 93.4], ['bayonne', 'bayonne', 'Bayonne Bridge', 'Kill Van Kull', 101.2],
  ['goethals', 'goethals', 'Goethals Bridge', 'Arthur Kill', 83.6], ['outerbridge', 'outerbridge', 'Outerbridge Crossing', 'Arthur Kill', 78.4],
  ['kill', 'kill', 'Arthur Kill Vertical Lift Bridge', 'Arthur Kill', 65.2], ['kosciuszko', 'kosciuszko', 'Kosciuszko Bridge', 'Newtown Creek', 87.5],
  ['pulaski', 'pulaski', 'Pulaski Bridge', 'Newtown Creek', 20.4], ['marine', 'marine', 'Marine Parkway-Gil Hodges Memorial Bridge', 'Rockaway Inlet', 68],
  ['crossbay', 'crossbay', 'Cross Bay Veterans Memorial Bridge', 'Jamaica Bay', 20.7], ['hudson', 'hudson', 'Henry Hudson Bridge', 'Spuyten Duyvil Creek', 56.6],
  ['spuyten', 'spuyten', 'Spuyten Duyvil Bridge', 'Spuyten Duyvil Creek', 17], ['broadway', 'broadway', 'Broadway Bridge', 'Harlem River', 68.3],
  ['uheights', 'uheights', 'University Heights Bridge', 'Harlem River', 24.2], ['washington', 'washington', 'Washington Bridge', 'Harlem River at 181st St', 47.6],
  ['hamilton', 'hamilton', 'Alexander Hamilton Bridge', 'Harlem River', 37.3], ['highbridge', 'high', 'High Bridge', 'Harlem River at 173rd St', 38],
  ['macombs', 'macombs', 'Macombs Dam Bridge', 'Harlem River', 29.1], ['bridge145', 'b145', '145th Street Bridge', 'Harlem River', 25.3],
  ['madisonbr', 'madison', 'Madison Avenue Bridge', 'Harlem River', 22.7], ['parkavebr', 'parkave', 'Park Avenue Bridge', 'Harlem River', 67.7],
  ['thirdave', 'thirdave', 'Third Avenue Bridge', 'Harlem River', 23], ['willis', 'willis', 'Willis Avenue Bridge', 'Harlem River', 25.3],
  ['wards', 'wards', 'Wards Island Bridge', 'Harlem River', 57.2], ['roosevelt', 'roosevelt', 'Roosevelt Island Bridge', 'East River', 51.6],
];

export const BRIDGE_LANDMARKS: Landmark[] = ALL.map(([id, of, name, over, height]) => ({ id, name, addr: over, lat: BRIDGES[of].lat, lon: BRIDGES[of].lon, bearing: BRIDGES[of].bearing, model: `bridge:${of}`, height, road: name }));
