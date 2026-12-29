import * as THREE from 'three';
import type { Repo } from '../../shared/types.ts';
import type { SkyLook } from './engine.ts';
import type { Colliders, PlayerWorld } from './player.ts';

/** A project HQ in the world: where its door is and how tall it stands. */
export interface Site {
  repo: Repo;
  door: THREE.Vector3;
  doorOut: THREE.Vector3; // unit, pointing out of the door
  approach: THREE.Vector3; // where the player stands to enter
  top: THREE.Vector3; // roof center (for labels)
  center: { x: number; z: number };
  height: number;
  footprint?: number[];
}

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

/** The city around where you start, from OpenStreetMap: what you walk around in. */
export interface Place {
  title: string; // "Times Square"
  group: THREE.Object3D;
  colliders: Colliders;
  world: PlayerWorld;
  sites: Site[];
  spawn: THREE.Vector3;
  spawnFacing: number;
  sky: SkyLook;
  /** Local time of day to start at. */
  startHour: number;
  airspace: Rect;
  locationName(x: number, z: number): string;
  update(dt: number, time: number, player: THREE.Vector3): void;
  debug: Record<string, unknown>;
}
