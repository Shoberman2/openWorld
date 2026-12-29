// The kinds of vehicle on the road, and how many there are of each.
import { bus, pickup, sedan, suv, taxi, truck, van, type VehicleShape } from './carShape.ts';

export type TypeId = 'sedan' | 'suv' | 'taxi' | 'pickup' | 'van' | 'bus' | 'truck';

/** A kind of vehicle in the traffic: its shape, and how fast it likes to go. */
export interface CarType extends VehicleShape { id: TypeId; speed: number }

export function makeTypes(): CarType[] {
  return [
    { id: 'sedan', speed: 12, ...sedan() },
    { id: 'suv', speed: 11.5, ...suv() },
    { id: 'taxi', speed: 13, ...taxi() },
    { id: 'pickup', speed: 11.5, ...pickup() },
    { id: 'van', speed: 10.5, ...van() },
    { id: 'bus', speed: 9, ...bus() },
    { id: 'truck', speed: 10, ...truck() },
  ];
}

/** Share of each type in ordinary traffic (taxis come on top of this). */
const MIX: [TypeId, number][] = [['sedan', 40], ['suv', 22], ['pickup', 12], ['van', 12], ['bus', 6], ['truck', 8]];
export function pickType(r: number): TypeId {
  let t = r * MIX.reduce((a, m) => a + m[1], 0);
  for (const [id, w] of MIX) { t -= w; if (t <= 0) return id; }
  return 'sedan';
}
