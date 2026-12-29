// Where New York's great bridges run and how high: the middle of each roadway, from one end of the bridge to the other. The map only
// knows that a road is "a bridge" (a few meters over the water, on pillars). Read by the worker that draws the map's roads and tracks
// on them (realDecks, below) and by the models that carry them (landmarks/bridges.ts), so the two always agree.
//
// Measured, not drawn by eye. The line: the map's two carriageways (OpenStreetMap). The height: the laser survey of the city of 2014
// (USGS 3DEP, NY_NewYorkCity; for the far ends of the Outerbridge New Jersey's of the same year), whose points every 10 m along the
// line are taken where the roadway lies; for the bridges built anew since, the city's own points on them, one every 200 feet
// (NYC Planimetric Database, elevation points, sub code 300020). Where both exist they agree to 0.3 m. Heights are above the sea
// (NAVD 88), which lies about 0.7 m under the "mean high water" the clearances in the documents are counted from.
import { WORLD, mercX, mercY } from '../frame.ts';
import type { ChunkJob } from './types.ts';

export interface Bridge {
  /** The middle of the main span, and where the bridge heads from there (degrees clockwise from north). */
  lat: number; lon: number; bearing: number;
  /** How far from the middle its roads and tracks run (m). */
  w: number;
  /** The middle of the roadway: meters along the bridge from the middle of the main span, meters to the right of that line, height. */
  way: [number, number, number][];
  /** Roads the map has on another layer run this much higher or lower. */
  levels?: Record<number, number>;
  /** Walks run this much higher. */
  foot?: number;
  /** Stretches (along) where the map does not say "bridge", though the road is still up there: on top of an anchorage. */
  solid?: [number, number][];
}

export const BRIDGES = {
  // George Washington: the lower roadway 9 m under the upper one.
  gwb: {
    lat: 40.851661, lon: -73.952654, bearing: 104.47, w: 20, levels: { 1: -9 },
    way: [[-700.8, 0.1, 75.6], [-660.8, 0.1, 75.2], [-190.8, -0.2, 76.9], [89.2, -0.2, 76.7], [239.2, -0.1, 75.7], [439.2, 0, 72.8], [719.2, 0.1, 66.8], [789.2, 1.2, 65.2], [839.2, 1.1, 63.7], [979.2, 0.6, 58.1]],
  },
  // Verrazzano-Narrows.
  vnb: {
    lat: 40.606344, lon: -74.045445, bearing: 67.04, w: 20, levels: { 2: -7.3 },
    way: [[-1260.4, -2.8, 40.9], [-1240.5, -0.6, 42.3], [-1230.5, 0.1, 42.5], [-1200.5, 0.2, 43.7], [-1120.5, 0.5, 46.5], [-630.5, 0, 66.1], [-400.5, -0.2, 74], [-310.5, -0.2, 76.4], [-210.5, -0.1, 78.3], [-100.5, -0.1, 79.6], [-0.5, 0, 79.9], [109.5, 0, 79.4], [219.5, 0, 78.1], [309.5, 0, 76.3], [399.5, 0, 73.9], [659.5, 0, 64.8], [1169.5, 1.1, 44.5], [1199.4, 2, 43.3], [1209.4, 2.2, 42.3]],
  },
  // Bronx-Whitestone.
  whitestone: {
    lat: 40.802045, lon: -73.829763, bearing: 153.96, w: 15,
    way: [[-1210.3, -4, 7.5], [-1200.3, -3.1, 8.6], [-1190.4, -2.4, 8.9], [-1150.4, -1.1, 10.3], [-1140.4, -1.1, 10.9], [-1130.4, -1.1, 10.9], [-1040.4, -1.1, 14.2], [-730.4, -1, 26.1], [-460.4, -0.3, 37.3], [-320.4, 0.1, 42.6], [-230.4, 0.2, 45.5], [-110.4, 0.2, 47.3], [99.6, 0.3, 47.3], [229.6, 0.2, 45.6], [309.6, 0.1, 43.1], [479.6, -0.2, 36.5], [669.6, -1.7, 28.6], [889.6, -2, 19.7]],
  },
  // Throgs Neck.
  throgs: {
    lat: 40.800279, lon: -73.793625, bearing: 179.64, w: 17,
    way: [[-1787.7, 387.8, 10], [-1769.9, 363.6, 11.1], [-1738.6, 324.6, 12.1], [-1705.4, 287.3, 12.5], [-1655.3, 238.4, 12.9], [-1617.6, 205.6, 13.1], [-1561.6, 163.5, 13.6], [-1536.7, 146.9, 13.6], [-1476.7, 110.8, 14], [-1450.1, 97, 14.2], [-1404.8, 75.8, 14.3], [-1367.7, 60.8, 14.8], [-1320.6, 44.1, 16.1], [-1282.3, 32.7, 17.4], [-1223.9, 18.8, 19.1], [-1174.7, 10.2, 20.7], [-1135, 5.1, 21.9], [-1095.1, 1.7, 23.1], [-1045.2, 0.1, 24.5], [-245.2, 0, 48.4], [-95.2, 0.1, 51.2], [-5.2, 0.2, 51.8], [84.8, 0.1, 51.5], [174.8, 0.1, 50.2], [244.8, 0, 48.5], [684.8, -0.3, 35.3], [754.8, -1, 33.3], [804.7, -4.5, 31.7], [834.5, -7.9, 30.9], [874, -13.9, 29.7], [903.5, -19.4, 28.6], [932.8, -26, 27.5], [961.8, -33.7, 26.7], [990.6, -42.1, 25.6], [1000.1, -45.1, 24.8]],
  },
  // Robert F. Kennedy (Triborough), over Hell Gate; the walks 3.5 m over the roadway. On the anchorages the map has it on the ground.
  rfk: {
    lat: 40.779669, lon: -73.926696, bearing: 149.91, w: 20, foot: 3.5, solid: [[-475, -410], [408, 530]],
    way: [[-827.9, -271.2, 25.8], [-787.5, -190.8, 26.7], [-766.7, -156.6, 27.4], [-748.7, -132.6, 28], [-729.2, -109.8, 28.7], [-700.4, -82.1, 29.5], [-684.7, -69.7, 29.9], [-659.8, -53, 30.5], [-633.7, -38.1, 31.1], [-615.6, -29.7, 31.5], [-587.6, -19, 32.1], [-558.9, -10.3, 32.7], [-529.5, -4.4, 33.2], [-509.6, -2.1, 33.7], [-469.7, -0.2, 34.4], [-429.7, 0, 35.5], [-169.7, 0, 45], [-99.7, 0, 46.9], [-49.7, 0, 47.7], [10.3, 0, 47.9], [70.3, 0, 47.4], [130.3, 0, 46.2], [600.3, 0.4, 29.6], [650.3, -1.2, 27.8], [700, -6.4, 26], [759, -17.3, 23.8], [797.7, -27.2, 22.4], [883.8, -53.4, 18.8]],
  },
  // Hell Gate, with the viaducts on both sides.
  hellgate: {
    lat: 40.782519, lon: -73.922034, bearing: 134.55, w: 14,
    way: [[-826.6, -1830.7, 19], [-853.1, -1441.6, 24], [-858.5, -1351.8, 25], [-860.2, -1271.8, 25.9], [-859.8, -1231.8, 26.4], [-857.5, -1181.9, 27], [-852.5, -1112, 27.8], [-845.6, -1052.4, 28.5], [-839.9, -1012.8, 28.9], [-785.3, -677.3, 33], [-759.2, -509.3, 35], [-742.7, -420.8, 36.1], [-725.3, -363.4, 36.8], [-706.6, -317, 37.3], [-683.1, -272.9, 37.9], [-673, -255.6, 38.1], [-650.4, -222.6, 38.5], [-612.4, -176.2, 39.2], [-569.5, -134.4, 39.9], [-531, -102.4, 40.4], [-480.3, -70.5, 41.1], [-434.8, -49.8, 41.6], [-378.7, -28.4, 42.3], [-320.8, -12.8, 43], [-271.5, -4.4, 43.5], [-221.6, -1.1, 44], [-131.7, 0.5, 44.6], [78.3, 0.5, 44.8], [208.3, -0.8, 44.1], [758.3, -1.8, 40.3], [878.2, 2.8, 39.4], [947.9, 9.3, 38.9], [1027.4, 18.2, 38.3], [1136, 35.7, 37.4], [1243.7, 58, 36.6], [1331, 80, 36.2], [1445.9, 114.7, 35.3], [1540, 148.4, 34.5], [1708.1, 212.7, 33.3], [1952.4, 301.7, 31.3]],
  },
  // Bayonne, since its roadway was raised (2019): the city's own heights.
  bayonne: {
    lat: 40.641853, lon: -74.14223, bearing: 17.3, w: 16,
    way: [[-993.2, 28, 22.3], [-953.7, 22.2, 25.7], [-874.5, 10.6, 30.2], [-824.9, 4.3, 32.6], [-775, 0.7, 35.2], [-745, -0.3, 36.6], [-465.1, -0.2, 50.3], [-405.1, -0.2, 53.8], [-285.1, 0, 59.6], [-95.1, 0.1, 67.7], [-35.1, 0.2, 68.6], [24.9, 0.2, 68.5], [84.9, 0.2, 67.8], [144.9, 0.1, 65.6], [264.9, 0, 59.7], [514.9, 0.2, 48.2], [574.9, 1, 45.1], [634.9, 3.8, 42.3], [704.5, 10.6, 38.9], [773.6, 21.7, 35.5], [1077.2, 84.7, 20.4]],
  },
  // Goethals, the new one (2018): the city's own heights; west of the river's bank as steep as east of it.
  goethals: {
    lat: 40.635455, lon: -74.197323, bearing: 124.84, w: 32,
    way: [[-973, -112.1, 12.7], [-943.4, -107.5, 13.6], [-874.8, -93.3, 16.3], [-661.6, -39, 24.9], [-612.9, -27.6, 26.8], [-563.8, -18.2, 28.8], [-504.5, -9.6, 31.1], [-424.8, -2.3, 34.2], [-364.9, -0.1, 36.6], [-194.9, 0, 43.2], [-74.9, 0, 46.3], [5.1, 0, 46.9], [45.1, 0, 46.7], [175.1, 0, 43.9], [615.1, 0, 26.4], [735.1, -1.1, 21.4], [785.1, -2.8, 19.5], [855, -6, 17.2], [924.9, -10.8, 15.3], [1084.2, -24.9, 10], [1153.9, -31.3, 8.3]],
  },
  // Kosciuszko, the new ones (2019): the city's own heights.
  kosciuszko: {
    lat: 40.727791, lon: -73.928917, bearing: 40.83, w: 40,
    way: [[-468.7, -88, 25.1], [-424.9, -63.9, 26.5], [-379.9, -42.1, 26.9], [-342.4, -28.2, 27.9], [-304.1, -16.9, 28.5], [-265, -8.5, 28], [-225.4, -3.1, 28.9], [-205.5, -1.3, 29.5], [-185.5, -0.4, 29.7], [-155.5, 0.1, 29.8], [-55.5, 0.7, 31.2], [34.5, 1.1, 30.6], [124.5, 1.4, 28.7], [184.4, -1.3, 26.9], [244, -8.2, 25.2], [293.2, -17.3, 24.1], [370.9, -36.1, 22.7], [438.8, -53.1, 22.4], [526.1, -75.1, 23.8]],
  },
  // Outerbridge Crossing.
  outerbridge: {
    lat: 40.524732, lon: -74.24805, bearing: 85.85, w: 16,
    way: [[-1764.2, -280.5, 26.2], [-1694.1, -241.9, 26.7], [-1667.2, -228.8, 26.8], [-1639.6, -216.9, 27], [-1592.8, -199.3, 27.2], [-1564.3, -190.1, 27.4], [-1535.2, -182.8, 27.6], [-802.3, -23.4, 31.3], [-733.3, -11.7, 31.7], [-663.7, -4.3, 32], [-623.8, -1.8, 32.2], [-583.8, -0.7, 32.6], [-493.8, -0.6, 34.2], [-413.8, -0.4, 36.4], [-213.8, 0, 43.8], [-63.8, 0, 46.6], [76.2, 0, 46.3], [236.2, 0, 43.1], [906.2, 0.4, 16.2], [916.2, 0.4, 15.2]],
  },
  // Marine Parkway-Gil Hodges.
  marine: {
    lat: 40.573474, lon: -73.884918, bearing: 155.2, w: 18,
    way: [[-606, -1, 6.1], [-596, -0.9, 7.1], [-476, 0, 11.4], [-376, 0, 14.9], [-306, 0, 16.8], [-96, 0, 19.2], [4, 0, 19.4], [84, 0, 19.3], [174, 0, 18.6], [304, 0, 16.8], [374, 0.1, 15], [574, 0.3, 7.9], [594, 0.3, 7.2], [604, 0.2, 6.1]],
  },
  // Cross Bay.
  crossbay: {
    lat: 40.592224, lon: -73.819918, bearing: 168.17, w: 18,
    way: [[-352.1, -0.6, 8.4], [-162.1, -0.1, 15.3], [-72.1, 0, 18.2], [27.9, 0, 19.9], [117.9, 0, 19.9], [167.8, -3.3, 19.2], [207.8, -4.7, 18.5], [257.7, -7.5, 17.1], [297.6, -9, 15.6], [327.5, -10.7, 14.1], [377.1, -14.6, 11], [456, -25, 5.8]],
  },
  // Henry Hudson.
  hudson: {
    lat: 40.877927, lon: -73.921961, bearing: 49.0, w: 13, levels: { 1: -5.9 },
    way: [[-357.8, 1, 51.5], [-297.8, -0.6, 51.6], [-257.8, -0.5, 51.7], [-187.9, 0, 52.4], [-57.9, 0, 55.3], [12.1, 0, 55.8], [62.1, 0, 55.2], [192.1, 0.1, 52.3], [212.1, 0.9, 52.1], [281.8, 7.7, 51.6], [311.8, 7.9, 51.4]],
  },
  // High Bridge (for walkers).
  high: {
    lat: 40.842349, lon: -73.930507, bearing: 96.95, w: 8,
    way: [[-112, 0, 37.2], [-69.2, 0, 37.1], [260.8, 0, 36.9]],
  },
  // Washington Bridge, 181st Street.
  washington: {
    lat: 40.846767, lon: -73.927884, bearing: 120.79, w: 18,
    way: [[-161, 0, 47.4], [-103, 0, 46.7], [167, 0, 46.8], [297, 0, 46.5], [327, 0, 46]],
  },
  // Alexander Hamilton.
  hamilton: {
    lat: 40.84559, lon: -73.92882, bearing: 107.4, w: 24,
    way: [[-90.5, 0, 35.3], [-40.5, 0.1, 36.4], [29.5, 0.2, 36.5], [79.5, 0, 35.8], [129.5, 1, 34.6], [219.5, 1.3, 32.5], [259.5, -0.3, 31.4], [299.2, -4.5, 30.7], [328.9, -9.1, 30]],
  },
  // Queensboro: the lower roadways 6.3 m under the upper ones.
  queensboro: {
    lat: 40.756982, lon: -73.954758, bearing: 119.75, w: 20, levels: { 1: -6.3, 2: -6.3 },
    way: [[-690.9, 0.6, 32.1], [-630.9, 0.3, 35.9], [-560.9, 0, 39.2], [-220.9, 0, 50.1], [-50.9, 0, 50.8], [259.1, 0, 50.5], [299.1, 0, 50.2], [379.1, 0, 47.8], [899.1, 0.8, 30.2], [1008.9, 7, 26.4], [1058.9, 7.5, 24.8], [1108.9, 7.4, 25.3], [1138.9, 7.4, 26], [1148.9, 7.4, 26.6]],
  },
  // Manhattan: the tracks, the middle roadway and the walks 6.2 m under the outer roadways.
  manhattan: {
    lat: 40.706967, lon: -73.990455, bearing: 157.03, w: 22, levels: { 2: -6.2 },
    way: [[-931.2, -0.1, 26.7], [-901.2, -0.1, 27.3], [-891.2, 0, 28], [-561.2, 0, 38.4], [-381.2, 0, 43.2], [-221.2, 0, 48.4], [-131.2, 0, 50], [8.8, 0, 50.8], [108.8, 0, 50.4], [218.8, 0, 48.5], [688.8, 0, 34.1], [728.8, 0, 32.7], [748.8, 0, 31.5], [758.8, 0, 31.9], [858.8, 0, 27.3], [868.8, 0, 26.3]],
  },
  // Williamsburg: the walks 4.9 m over the roadways and the tracks.
  williamsburg: {
    lat: 40.713604, lon: -73.972126, bearing: 111.69, w: 22, levels: { 3: 4.9 },
    way: [[-1098, 2.2, 12.2], [-818, 2.8, 20.2], [-608, 3.1, 26.7], [-558.2, -0.7, 28.3], [-458.2, 0, 31.3], [-268.2, 0, 38.3], [-98.2, 0, 42.5], [-28.2, 0, 43.7], [31.8, 0, 43.8], [91.8, 0, 42.8], [221.8, 0, 39.6], [451.8, 0, 31.6], [561.8, 0.1, 28.5], [611.7, 3.2, 27.1], [641.7, 3.9, 26.3], [831.7, 4.4, 21.6], [941.7, 4.8, 18]],
  },
  // Brooklyn: the promenade 3.1 m over the roadways.
  brooklyn: {
    lat: 40.705692, lon: -73.99634, bearing: 136.28, w: 17, levels: { 4: 3.1 }, solid: [[-566, -524], [494, 530], [574, 624]],
    way: [[-775.7, 1, 19.1], [-615.7, 0.1, 24.5], [-455.7, 0, 29.5], [-325.7, 0, 34.7], [-125.7, 0, 40.1], [-25.7, 0, 41.4], [44.3, 0, 41.4], [144.3, 0, 39.8], [254.3, 0, 36.4], [324.3, 0, 34.7], [464.3, 0, 29.3], [674.3, 0, 23.2]],
  },
  // Robert F. Kennedy, over the Harlem River.
  rfklift: {
    lat: 40.800489, lon: -73.928181, bearing: 299.05, w: 20,
    way: [[-370.6, 0.2, 17.8], [-330.6, 0.9, 18.2], [-270.7, 0.8, 18.6], [-160.7, -0.2, 19.1], [-10.7, 0, 19.9], [39.3, 0, 19.4], [100, 0, 18]],
  },
  // Park Avenue (railroad).
  parkave: {
    lat: 40.811176, lon: -73.933396, bearing: 61.91, w: 14,
    way: [[-225.5, 42.5, 10], [-199.3, 27.8, 10.1], [-171.6, 16.3, 10.1], [-142.9, 7.8, 10.2], [-123.3, 3.9, 10.2], [-103.4, 1.5, 10.2], [-53.5, 0, 10.3], [46.5, 1.9, 10.2], [54.4, -0.1, 10.2], [194.4, 2.5, 9.4]],
  },
  // Broadway: the subway over the street.
  broadway: {
    lat: 40.873626, lon: -73.911096, bearing: 44.59, w: 17, levels: { 1: -5.4 },
    way: [[-90, 0, 15.6], [90, 0, 15.5]],
  },
  // Roosevelt Island.
  roosevelt: {
    lat: 40.763463, lon: -73.945833, bearing: 124.18, w: 10,
    way: [[-110, 0, 12], [-68.5, 0, 12.8], [-58.5, 0, 13.8], [-18.5, 0, 14.2], [61.5, 0, 13.7], [141.5, 0.1, 11.1], [161.5, -0.7, 10.3], [171.4, -1.3, 9.3]],
  },
  // Wards Island (for walkers).
  wards: {
    lat: 40.786159, lon: -73.937285, bearing: 120.87, w: 5,
    way: [[-132, 0, 13.5], [-82, 0, 17.4], [-52, 0, 19], [-22, 0, 19.9], [18, 0, 19.9], [48, 0, 19.2], [88, 0, 17.1], [128, 0, 13.9], [158, 0, 10.9]],
  },
  // Arthur Kill (railroad).
  kill: {
    lat: 40.637555, lon: -74.195603, bearing: 112.76, w: 6,
    way: [[-303, 7.7, 11.4], [-203, 0.3, 11.4], [91, 0, 11.4], [200, 0.2, 11]],
  },
  // Spuyten Duyvil (railroad).
  spuyten: {
    lat: 40.878353, lon: -73.925505, bearing: 219.65, w: 6,
    way: [[-115, 0, 2.6], [-75, 0, 3.3], [105, 0, 3.3]],
  },
  // Willis Avenue.
  willis: {
    lat: 40.80345, lon: -73.929012, bearing: 57.88, w: 15,
    way: [[-193.9, 27.7, 6.1], [-175.8, 19.2, 7.5], [-157.2, 11.9, 8.3], [-147.6, 8.9, 8.9], [-128.1, 4.5, 9.8], [-98.4, 0.6, 10.6], [-58.4, -0.3, 10.8], [-18.5, 2.2, 11.2], [111.4, -1.3, 10.6], [211.4, -3.5, 12.9], [221.4, -3.7, 13.7]],
  },
  // Third Avenue.
  thirdave: {
    lat: 40.807551, lon: -73.932532, bearing: 60.36, w: 16,
    way: [[-152.9, 0.1, 7.2], [-142.9, 0.1, 8.2], [-82.9, 0, 10.2], [-22.9, 0, 11], [37.1, 0, 10.9], [67.1, 0, 10.5], [106.9, -3.9, 9.9], [156.9, -5.7, 9], [176.7, -8, 8.4], [186.6, -9.7, 7.4]],
  },
  // Madison Avenue.
  madison: {
    lat: 40.814141, lon: -73.933152, bearing: 91.76, w: 16,
    way: [[-120, 0, 9.3], [-70, 0, 9.8], [50, 0, 9.8], [90, 0, 8.9]],
  },
  // 145th Street.
  b145: {
    lat: 40.819507, lon: -73.93311, bearing: 88.2, w: 16,
    way: [[-120.8, -29.3, 9], [-112.2, -24.2, 9.6], [-86.2, -9.1, 10.3], [-77, -5.2, 10.4], [-57.6, -0.7, 10.5], [-47.6, 0, 10.6], [52.4, 0.2, 10.6], [82, 4.5, 10.3], [111.7, 9.1, 9]],
  },
  // Macombs Dam.
  macombs: {
    lat: 40.828106, lon: -73.933838, bearing: 84.33, w: 18,
    way: [[-266.4, -138.5, 20.4], [-258.2, -132.8, 19.6], [-110.5, -29.9, 11.2], [-68.3, -3.2, 11.1], [-59.3, 0.3, 11.1], [110.7, -0.1, 11], [190.7, -0.3, 10.3], [210.7, -1.2, 10.5], [240.5, -4.1, 10.7], [270.2, -8.2, 10.6], [309.2, -17.2, 10.5], [347.1, -29.9, 10.5], [374.8, -41.4, 10.4], [392.7, -50.3, 10.4]],
  },
  // University Heights.
  uheights: {
    lat: 40.862767, lon: -73.914857, bearing: 299.09, w: 13,
    way: [[-123.2, 0.2, 10.1], [56.8, 0, 9.7], [116.8, -0.1, 7.6], [136.8, -0.1, 6.5], [146.8, -0.1, 5.5]],
  },
  // Pulaski.
  pulaski: {
    lat: 40.739235, lon: -73.952599, bearing: 14.31, w: 17,
    way: [[-265.2, 46.7, 7.6], [-181.4, 13.8, 11.5], [-152.7, 5.2, 12.7], [-133.1, 1.6, 13.5], [-123.1, 0.8, 13.9], [-83.1, 0, 15.5], [-53.1, 0, 16.2], [6.9, 0, 16.4], [196.9, -0.5, 15.4], [216.9, -0.4, 14.9], [336.9, -0.1, 10.1]],
  },
} satisfies Record<string, Bridge>;

export type BridgeId = keyof typeof BRIDGES;

/**
 * Where a bridge ends its road often goes on up there, on a solid ramp between walls. The map says "on the ground" of it, but the ground
 * it knows is several meters lower. The middle of that road from the bridge's end outward, as in `way`, down to where the two meet;
 * heights by the same laser survey. `w`: half as wide as the ramp is; `foot`: for walkers, not for cars.
 */
export interface Ramp { of: BridgeId; w: number; way: [number, number, number][]; foot?: boolean }
export const RAMPS: Ramp[] = [
  // (The High Bridge: the walk to University Avenue.)
  { of: 'high', w: 4, foot: true, way: [[260.8, 0, 36.9], [298, 0, 37], [320, 0, 38]] },
  { of: 'gwb', w: 17.8, way: [[-700.8, 0.1, 75.6], [-748, -0.5, 76.5]] },
  { of: 'gwb', w: 19, way: [[979.2, 0.6, 58.1], [1019, 0, 57], [1049, 0, 56.2]] },
  { of: 'vnb', w: 27, way: [[-1260.4, -2.8, 40.9], [-1313, -13, 38.6], [-1366, -26, 36.4]] },
  { of: 'whitestone', w: 13.5, way: [[889.6, -2, 19.7], [999.6, -1.6, 15.2], [1019.6, -1.5, 14]] },
  { of: 'bayonne', w: 13.5, way: [[-993.2, 28, 22.3], [-1101.9, 44.1, 18.4], [-1151.2, 52.5, 16.7], [-1190.4, 60.4, 13.8]] },
  { of: 'goethals', w: 26.5, way: [[1153.9, -31.3, 8.3], [1243.5, -39.5, 4.2]] },
  { of: 'kosciuszko', w: 26, way: [[-468.7, -88, 25.1], [-548.8, -130.3, 16.4]] },
  { of: 'outerbridge', w: 10.5, way: [[916.2, 0.4, 15.2], [926.2, 0.4, 15.6], [966.2, 0.5, 14.3]] },
  { of: 'outerbridge', w: 10.5, way: [[-1764.2, -280.5, 26.2], [-1790.4, -295.1, 25.5]] },
  { of: 'marine', w: 11, way: [[604, 0.2, 6.1], [613.9, -0.1, 6.4], [633.8, -1.8, 5.4]] },
  { of: 'crossbay', w: 15, way: [[-352.1, -0.6, 8.4], [-402.1, -1.7, 5.6]] },
  { of: 'hudson', w: 8.7, way: [[311.8, 7.9, 51.4], [331.7, 6.1, 51.3]] },
  { of: 'washington', w: 13, way: [[-161, 0, 47.4], [-171, -0.1, 46.9], [-191, -0.2, 47.2]] },
  { of: 'washington', w: 13, way: [[327, 0, 46], [351.3, -4.5, 45], [394.9, -15.6, 41], [463.2, -56.8, 35.1]] },
  { of: 'hamilton', w: 21, way: [[328.9, -9.1, 30], [348.5, -13.1, 29.3]] },
  { of: 'queensboro', w: 14.6, way: [[-690.9, 0.6, 25.8], [-700.9, -0, 25.8], [-810.9, 0.6, 19.3]] },
  { of: 'manhattan', w: 18.6, way: [[868.8, 0, 20.1], [898.8, -0.5, 21.9]] },
  { of: 'williamsburg', w: 17.8, way: [[-1098, 2.2, 12.2], [-1127.6, 2, 10.2], [-1187.6, 1.7, 6.1]] },
  { of: 'broadway', w: 13, way: [[-90, 0, 10.2], [-130, 4, 7.5]] },
  { of: 'broadway', w: 13, way: [[90, 0, 10.1], [130, 3, 8.2]] },
  { of: 'roosevelt', w: 7.5, way: [[171.4, -1.3, 9.3], [191.3, -2.8, 9], [231, -7.8, 7.5], [270.6, -13.4, 6]] },
  { of: 'thirdave', w: 14, way: [[-152.9, 0.1, 7.2], [-163, 0.1, 7.6], [-192.6, 1, 6.2], [-202.5, 0.3, 5.7]] },
  { of: 'thirdave', w: 11, way: [[186.6, -9.7, 7.4], [206, -14.5, 7.2], [254.3, -27.5, 5.1], [264, -30, 4.2]] },
  { of: 'madison', w: 13.5, way: [[90, 0, 8.9], [96.1, 9.6, 8.6], [139.7, 34, 7.4]] },
  { of: 'b145', w: 14, way: [[-120.8, -29.3, 9], [-189.7, -70, 4.8]] },
  { of: 'b145', w: 14, way: [[111.7, 9.1, 9], [161.1, 16.7, 6.2]] },
  { of: 'macombs', w: 11, way: [[392.7, -50.3, 10.4], [427.3, -70.3, 4.9]] },
  { of: 'uheights', w: 10, way: [[146.8, -0.1, 5.5], [156.8, -0.2, 5.6], [176.8, -0.2, 4.1]] },
  { of: 'pulaski', w: 13, way: [[-265.2, 46.7, 7.6], [-321, 68.7, 5.1]] },
  { of: 'pulaski', w: 13, way: [[336.9, -0.1, 10.1], [356, -0.1, 9.2], [377.1, -0.4, 7.9]] },
];

/** The nearest spot of a line of points to (x, z): how far along the line's pieces (piece + share), how far to its right, past an end by how much. */
function nearest(line: number[], x: number, z: number) {
  let best = Infinity, at = 0, aside = 0, past = 0, tx = 1, tz = 0;
  for (let i = 0; i + 5 < line.length; i += 3) {
    const ex = line[i + 3] - line[i], ez = line[i + 4] - line[i + 1], l = Math.hypot(ex, ez), dx = x - line[i], dz = z - line[i + 1];
    const t = (dx * ex + dz * ez) / (l * l), c = Math.max(0, Math.min(1, t)), d = Math.hypot(dx - ex * c, dz - ez * c);
    if (d >= best) continue;
    best = d; at = i / 3 + c; tx = ex / l; tz = ez / l; aside = dz * tx - dx * tz;
    past = i === 0 && t < 0 ? t * l : i + 6 >= line.length && t > 1 ? (t - 1) * l : 0;
  }
  return { at, aside, past, tx, tz };
}
/** Past the end of what was measured a road comes to the map's own height this steeply, and beside the bridge (a ramp) this steeply. */
const EASE = 0.05, OFF = 0.15;

/** What a bridge says about a spot: the height of the roadway there, and past its ends and beside it how far from that a road may be. */
export interface OnDeck { y: number; loose: number }

/** The bridges that touch this tile. */
export function realDecks(job: ChunkJob) {
  const s = WORLD / 2 ** job.z, mxW = job.tx * s - WORLD / 2, myN = WORLD / 2 - job.ty * s, size = s * job.k;
  const all: (Bridge & { ramp?: 'cars' | 'walks' })[] = [...Object.values(BRIDGES as Record<string, Bridge>), ...RAMPS.map((r) => { const { lat, lon, bearing } = BRIDGES[r.of]; return { lat, lon, bearing, w: r.w + 1, way: r.way, ramp: r.foot ? 'walks' as const : 'cars' as const }; })];
  const near = all.map((b) => {
    // (The map's meters are a little longer than real ones, the farther north the more.)
    const a = (b.bearing * Math.PI) / 180, k = job.k / Math.cos((b.lat * Math.PI) / 180), x = (mercX(b.lon) - mxW) * job.k, z = (myN - mercY(b.lat)) * job.k, line: number[] = [];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [t, o, y] of b.way) {
      const px = x + (Math.sin(a) * t + Math.cos(a) * o) * k, pz = z + (-Math.cos(a) * t + Math.sin(a) * o) * k;
      line.push(px, pz, y - job.e0); x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
    }
    const along = (at: number) => { const i = Math.min(b.way.length - 2, Math.floor(at)), f = at - i; return b.way[i][0] + (b.way[i + 1][0] - b.way[i][0]) * f; };
    return { b, line, along, near: x1 > -600 && x0 < size + 600 && z1 > -600 && z0 < size + 600 };
  }).filter((d) => d.near);
  const here = near.filter((d) => !d.b.ramp), ramps = near.filter((d) => d.b.ramp);
  type Here = (typeof near)[number];
  /** The bridge a line of points runs on: beside its middle, and the same way as it, for more than half of its length (a ramp leaves it, a walk may turn off its end). */
  const on = (pts: number[]): Here | null => {
    for (const d of here) {
      // (Looked at every few meters, not only at the map's own points: there can be a kilometer between two of them, or none at all
      // where a tile's edge cuts the line twice.)
      let inside = 0, same = 0, all = 0, left = 0, right = 0;
      for (let q = 2; q < pts.length; q += 2) {
        const ex = pts[q] - pts[q - 2], ez = pts[q + 1] - pts[q - 1], l = Math.hypot(ex, ez), n = Math.ceil(l / 12);
        for (let i = 0; i < n; i++) {
          const c = nearest(d.line, pts[q - 2] + (ex * (i + 0.5)) / n, pts[q - 1] + (ez * (i + 0.5)) / n);
          // (Only the part between the bridge's ends counts: a ramp that begins right at an end is not the bridge.)
          if (c.past) continue;
          all += l / n; left = Math.min(left, c.aside); right = Math.max(right, c.aside);
          if (Math.abs(c.aside) <= d.b.w) { inside += l / n; same += Math.abs(ex * c.tx + ez * c.tz) / n; }
        }
      }
      // (What comes from one side and leaves by the other passes under it.)
      if (inside > 2 && !(left < -d.b.w && right > d.b.w) && inside > all * 0.5 && same > inside * 0.85) return d;
    }
    return null;
  };
  return {
    any: near.length > 0,
    /** For a bridge road or track (x,z pairs) on the map's `layer`: how high it runs, when it runs on one of the great bridges. */
    of(pts: number[], layer: number, foot = false): ((x: number, z: number) => OnDeck) | null {
      const d = on(pts);
      if (!d) return null;
      const more = (d.b.levels?.[layer] ?? 0) + (foot ? d.b.foot ?? 0 : 0), l = d.line;
      return (x, z) => {
        const c = nearest(l, x, z), i = Math.min(l.length / 3 - 2, Math.floor(c.at)) * 3, f = c.at - i / 3;
        return { y: l[i + 2] + (l[i + 5] - l[i + 2]) * f + more, loose: Math.abs(c.past) * EASE + Math.max(0, Math.abs(c.aside) - d.b.w) * OFF };
      };
    },
    /** How high the roadway of a bridge passes over a spot, or null. */
    over(x: number, z: number) {
      for (const d of here) {
        const c = nearest(d.line, x, z), i = Math.min(d.line.length / 3 - 2, Math.floor(c.at)) * 3;
        if (!c.past && Math.abs(c.aside) <= d.b.w + 2) return d.line[i + 2] + (d.line[i + 5] - d.line[i + 2]) * (c.at - i / 3);
      }
      return null;
    },
    /** A road the map has on the ground, cut where it comes onto a bridge's ramp or leaves it. */
    ramps(pts: number[], foot = false): { pts: number[]; y: ((x: number, z: number) => OnDeck) | null }[] {
      for (const d of ramps) {
        if ((d.b.ramp === 'walks') !== foot) continue;
        const far = d.line.length / 3 - 1, end = far * 3, on = (x: number, z: number) => { const c = nearest(d.line, x, z); return { ...c, yes: c.past > -12 && c.past < 0.5 && Math.abs(c.aside) <= d.b.w }; };
        const out: number[][] = [[pts[0], pts[1]]], up: boolean[] = [];
        for (let q = 2; q < pts.length; q += 2) {
          // Where along this piece of the road does the ramp begin, where does it end? (Looked for every meter.)
          const ax = pts[q - 2], az = pts[q - 1], bx = pts[q], bz = pts[q + 1], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l);
          for (let i = 0; i < n; i++) {
            const m = on(ax + ((bx - ax) * (i + 0.5)) / n, az + ((bz - az) * (i + 0.5)) / n), yes = m.yes && Math.abs((bx - ax) * m.tx + (bz - az) * m.tz) > l * 0.85, now = up.length === out.length ? up[up.length - 1] : undefined;
            if (now === undefined) up.push(yes);
            else if (now !== yes) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; out[out.length - 1].push(x, z); out.push([x, z]); up.push(yes); }
          }
          out[out.length - 1].push(bx, bz);
        }
        if (!up.some((u) => u) || up.length !== out.length) continue;
        const l = d.line, y = (x: number, z: number) => {
          const c = nearest(l, x, z), i = Math.min(far - 1, Math.floor(c.at)) * 3;
          // (Over its last meters it gives way to the ground as the map has it.)
          return { y: l[i + 2] + (l[i + 5] - l[i + 2]) * (c.at - i / 3), loose: Math.max(0, 25 - Math.hypot(x - l[end], z - l[end + 1])) * OFF };
        };
        return out.map((p, i) => ({ pts: p, y: up[i] ? y : null }));
      }
      return [{ pts, y: null }];
    },
    /** A road the map has on the ground, though it runs on top of a bridge's anchorage. */
    solid(pts: number[]) {
      const d = here.some((h) => h.b.solid) ? on(pts) : null;
      if (!d?.b.solid) return false;
      const t = [0, pts.length - 2].map((q) => d.along(nearest(d.line, pts[q], pts[q + 1]).at));
      return d.b.solid.some(([a, b]) => Math.min(...t) >= a - 4 && Math.max(...t) <= b + 4);
    },
  };
}
