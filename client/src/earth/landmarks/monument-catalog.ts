// Where the monuments stand (monuments.ts and its neighbors). Middles and turns are measured: laser survey of 2014, OpenStreetMap's lines.
import type { Landmark } from './catalog.ts';

/** Models that are an island of their own. So many meters around the middle, what the map and the terrain have there is left out: the ground
 * as it was surveyed (a hill in the river), paths, and with them the people and trees. */
export const ISLANDS = [{ id: 'littleisland', lat: 40.742005, lon: -74.01061, r: 88 }];

/** Piers that a model draws itself, and how high over the sea they are: a spot on each. (All others: build/piers.ts.) */
export const PIERS = [{ id: 'intrepid', lat: 40.764549, lon: -74.001206, top: 2.6 }];

/** Lots that were dug level for a building after the terrain was measured: so far around the middle nothing is higher than this over the sea.
 * (The surveyors saw heaps of earth, up to 7 m, where the pitch of the stadium at Willets Point is.) */
export const LEVELED = [{ id: 'willets', lat: 40.758331, lon: -73.843295, r: 84, high: 2.3 },
  // Lincoln Center's plaza is level (25.2 m, laser scan of 2021): the terrain's grid has it a hand higher here and there. A little lower, so that the squares the app lays on it stay under the pattern of the paving.
  { id: 'revson', lat: 40.772315, lon: -73.983395, r: 42, high: 24.82 }];

export const MONUMENTS: Landmark[] = [
  // The map has the pools as water at street level; the ground is asked for beside them.
  { id: 'poolnorth', name: '9/11 Memorial, North Pool', addr: '180 Greenwich St', lat: 40.7121394, lon: -74.0131757, exact: [33, 0], bearing: 29.06, model: 'memorialPool', height: 1.1 },
  { id: 'poolsouth', name: '9/11 Memorial, South Pool', addr: '180 Greenwich St', lat: 40.7110295, lon: -74.0130803, exact: [33, 0], bearing: 29.06, model: 'memorialPool', height: 1.1 },
  { id: 'bkarch', name: "Soldiers' and Sailors' Arch", addr: 'Grand Army Plaza, Brooklyn', lat: 40.6729897, lon: -73.9699029, zone: { r: 14 }, exact: [0, 8], bearing: -8.87, model: 'brooklynArch', height: 30.8 },
  { id: 'prisonship', name: "Prison Ship Martyrs' Monument", addr: 'Fort Greene Park', lat: 40.6917894, lon: -73.9755317, exact: [0, 10], bearing: 43, model: 'prisonShipMonument', height: 44.2 },
  { id: 'haupt', name: 'Enid A. Haupt Conservatory', addr: 'New York Botanical Garden', lat: 40.8639378, lon: -73.8819426, zone: { r: 26 }, exact: [24, 0], bearing: -32.6, model: 'hauptConservatory', height: 26.7 },
  { id: 'nyspavilion', name: 'New York State Pavilion', addr: 'Flushing Meadows Corona Park', lat: 40.7435305, lon: -73.8443652, zone: { r: 14 }, exact: [0, 0], bearing: -24.3, model: 'statePavilion', height: 31.1 },
  { id: 'nystowers', name: 'New York State Pavilion Observation Towers', addr: 'Flushing Meadows Corona Park', lat: 40.7439466, lon: -73.8449647, zone: { r: 14 }, exact: [-8, 6], bearing: 0, model: 'pavilionTowers', height: 68.9 },
  // The roof, and the outside under the stands: the bowl with its seats is the survey's, and stays.
  { id: 'asheroof', name: 'Arthur Ashe Stadium', addr: 'Flushing Meadows Corona Park', lat: 40.7498901, lon: -73.8470478, exact: [0, 82], bearing: -23.5, model: 'asheRoof', height: 52.4 },
  // The cathedral's walls and roofs are the survey's; its front and windows are laid on them.
  { id: 'stjohn', name: 'Cathedral of St. John the Divine', addr: '1047 Amsterdam Ave', lat: 40.8038, lon: -73.9619, exact: [-60, 0], bearing: 29, model: 'stJohnFront', height: 53.5 },
  { id: 'riverside', name: 'Riverside Church', addr: '490 Riverside Dr', lat: 40.8119116, lon: -73.9631324, zone: { w: 34, d: 60 }, exact: [-18, 0], bearing: 29, model: 'riversideChurch', height: 119.6 },
  { id: 'domino', name: 'The Refinery at Domino', addr: '292 Kent Ave', lat: 40.7144285, lon: -73.9673203, zone: { r: 40 }, exact: [26, 0], bearing: 19.4, model: 'dominoRefinery', height: 80 },
  { id: 'armory', name: 'Kingsbridge Armory', addr: '29 W Kingsbridge Rd', lat: 40.8684105, lon: -73.8981574, zone: { w: 170, d: 112 }, exact: [0, 70], bearing: 30.4, model: 'kingsbridgeArmory', height: 41.7 },
  { id: 'penn2', name: 'PENN 2', addr: '2 Penn Plaza', lat: 40.7499806, lon: -73.9921901, zone: { r: 20 }, exact: [30, 0], bearing: 28.9, model: 'penn2', height: 131.5 },
  { id: 'bergdorf', name: 'Bergdorf Goodman', addr: '754 Fifth Ave', lat: 40.7634824, lon: -73.9740635, zone: { w: 36, d: 60 }, exact: [22, 0], bearing: 29, model: 'bergdorf', height: 47.5 },
  { id: 'solow', name: 'Solow Building', addr: '9 W 57th St', lat: 40.7638292, lon: -73.9749457, zone: { r: 24 }, exact: [0, 30], bearing: 29, model: 'solow', height: 204.5 },
  // The museum itself is the survey's: only its porch and the glass entrance.
  { id: 'bkmuseum', name: 'Brooklyn Museum', addr: '200 Eastern Pkwy', lat: 40.6713, lon: -73.9637, exact: [0, -34], bearing: 15.3, model: 'brooklynMuseum', height: 32.7 },
  { id: 'snugharbor', name: "Sailors' Snug Harbor", addr: '1000 Richmond Terrace', lat: 40.6444031, lon: -74.1020966, zone: { w: 134, d: 22 }, exact: [0, -24], bearing: 16.2, model: 'snugHarbor', height: 18.7 },
  // What no survey of buildings has (monuments-famous.ts).
  { id: 'littleisland', name: 'Little Island', addr: 'Pier 55, Hudson River Park', lat: 40.742005, lon: -74.01061, exact: [0, 0], bearing: 0, sea: 0, model: 'littleIsland', height: 21 },
  { id: 'pepsi', name: 'Pepsi-Cola Sign', addr: 'Gantry Plaza State Park', lat: 40.747475, lon: -73.957695, exact: [0, 0], bearing: 20.6, model: 'pepsiSign', height: 21.5 },
  { id: 'intrepid', name: 'USS Intrepid', addr: 'Pier 86, W 46th St', lat: 40.764734, lon: -74.000829, zone: { r: 60 }, exact: [-40, 0], sea: 2.6, bearing: 115.6, model: 'intrepid', height: 53 },
  { id: 'citycenter', name: 'New York City Center', addr: '131 W 55th St', lat: 40.763838, lon: -73.979477, zone: { r: 34 }, exact: [0, 18], bearing: 29, model: 'cityCenter', height: 52.6 },
  { id: 'twa', name: 'TWA Flight Center', addr: 'JFK Airport', lat: 40.6459, lon: -73.7776, zone: { r: 45 }, exact: [-42, 10], bearing: 0, model: 'twa', height: 16.3 },
  { id: 'halloffame', name: 'Hall of Fame for Great Americans', addr: '2155 University Ave', lat: 40.858816, lon: -73.914177, exact: [-4, 8], bearing: 0, model: 'hallOfFame', height: 9 },
  { id: 'willets', name: 'Etihad Park', addr: '126-87 Willets Point Blvd', lat: 40.758331, lon: -73.843295, zone: { r: 32 }, exact: 'base', bearing: -21, model: 'willetsStadium', height: 31.3 },
  { id: 'silvercup', name: 'Silvercup Sign', addr: '42-22 22nd St', lat: 40.751338, lon: -73.943696, exact: [-36, -8], bearing: 30.6, model: 'silvercupSign', height: 43.5 },
  { id: 'gantries', name: 'Long Island Gantries', addr: 'Gantry Plaza State Park', lat: 40.744784, lon: -73.95875, zone: { r: 8 }, exact: [9, 0], bearing: 13.9, model: 'gantries', height: 16.9 },
  { id: 'redlight', name: 'Little Red Lighthouse', addr: 'Fort Washington Park', lat: 40.850255, lon: -73.946963, exact: [0, 0], bearing: 29, model: 'littleRedLighthouse', height: 12.25 },
  { id: 'bethesda', name: 'Bethesda Fountain', addr: 'Central Park', lat: 40.774316, lon: -73.970833, exact: [17, 0], bearing: 29, model: 'bethesdaFountain', height: 8.5 },
  { id: 'fourfreedoms', name: 'Four Freedoms Park', addr: 'Roosevelt Island', lat: 40.74976, lon: -73.96135, exact: [0, 0], sea: 3.78, bearing: 0, model: 'fourFreedoms', height: 3.7 },
  { id: 'revson', name: 'Revson Fountain', addr: 'Lincoln Center', lat: 40.772315, lon: -73.983395, exact: [0, 0], sea: 25.12, bearing: 29, model: 'revsonFountain', height: 4.4 },
  { id: 'navycranes', name: 'Brooklyn Navy Yard Cranes', addr: 'Brooklyn Navy Yard', lat: 40.7009, lon: -73.9708, exact: [0, 22], bearing: 0, model: 'navyYardCranes', height: 48.1 },
];
