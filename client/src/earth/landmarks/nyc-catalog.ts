// More New York landmarks (pure data, the chunk worker reads it too). Positions are measured: the city's
// survey, its outlines or its aerial photo of 2022; builders in exact-models.ts and exact-places.ts (the bridges: bridge-catalog.ts).
import type { Landmark } from './catalog.ts';


export const NYC_LANDMARKS: Landmark[] = [
  { id: 'citigroup', name: 'Citigroup Center', addr: '601 Lexington Ave', lat: 40.758359, lon: -73.969966, zone: { r: 40 }, claimMinH: 200, exact: 'base', bearing: 28.8, model: 'citigroup', height: 279.6 },
  { id: 'hearst', name: 'Hearst Tower', addr: '300 W 57th St', lat: 40.766565, lon: -73.983614, zone: { r: 30 }, claimMinH: 150, exact: 'base', bearing: 29.11, model: 'hearst', height: 182.6 },
  { id: 'guggenheim', name: 'Solomon R. Guggenheim Museum', addr: '1071 Fifth Ave', lat: 40.783011, lon: -73.958887, zone: { r: 22 }, claimMinH: 35, exact: 'base', bearing: 28.75, model: 'guggenheim', height: 41.1 },
  // On record with the height of its hall only (78 m); the stacked, cantilevered floors are the whole point.
  { id: 'leonard56', name: '56 Leonard Street', addr: '56 Leonard St', lat: 40.717638, lon: -74.006296, zone: { r: 24 }, claimMinH: 70, exact: 'base', bearing: 29, model: 'leonard56', height: 250 },
  { id: 'oculus', name: 'The Oculus (WTC Transportation Hub)', addr: '185 Greenwich St', lat: 40.711538, lon: -74.011425, zone: { r: 30 }, claimMinH: 20, exact: 'base', bearing: 38.28, model: 'oculus', height: 52 },
  { id: 'unisphere', name: 'Unisphere', addr: 'Flushing Meadows Corona Park', lat: 40.746408, lon: -73.845069, exact: [0, 0], bearing: 0, model: 'unisphere', height: 42.7 },
  { id: 'wonderwheel', name: "Deno's Wonder Wheel", addr: 'Coney Island', lat: 40.57405, lon: -73.979128, exact: [0, 0], bearing: 5, model: 'wonderWheel', height: 45.7 },
  // Its station is a building of the map; the shed under its south turn stays the map's own.
  { id: 'cyclone', name: 'Coney Island Cyclone', addr: '834 Surf Ave', lat: 40.5745956, lon: -73.977704, zone: { w: 26, d: 104 }, exact: [0, 0], bearing: 4.906, model: 'cyclone', height: 26.4 },
  { id: 'jump', name: 'Parachute Jump', addr: 'Coney Island', lat: 40.572964, lon: -73.984417, exact: [0, 0], bearing: 0, model: 'parachuteJump', height: 76.2 },
];
