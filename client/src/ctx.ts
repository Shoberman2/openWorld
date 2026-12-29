import type * as THREE from 'three';
import type { Repo, AgentInfo } from '../../shared/types.ts';
import type { Engine, DayNight } from './engine.ts';
import type { Input } from './input.ts';
import type { Player } from './player.ts';
import type { Interactions, Labels } from './interact.ts';
import type { CityViewFn } from './rooms/cityView.ts';

/** Everything game systems share. Created in main.ts. */
export interface GameCtx {
  engine: Engine;
  input: Input;
  player: Player;
  interactions: Interactions;
  labels: Labels;
  dayNight: DayNight | null;
  repos: Repo[];
  /** The runs that Agent Lab left in earlier versions (by their id). */
  agents: Map<string, AgentInfo>;
  /** Capture the city from a world point (what an interior's windows look out at). */
  cityView?: CityViewFn;
  /** The agents that are at work in this project's office, whichever app they run in. */
  residentOffice?(name: string): { id: string; name: string; title: string; waiting: boolean; /** In line: it has not begun. */ queued?: boolean; seed: number; /** The color of the model family they run on (their bot wears it). */ accent?: number; open(): void; /** What it is doing, in words that are safe for anyone to read. */ status: string }[];
  /** What was done on this computer may not be shown now, for any project: private ones are hidden, or nobody could say yet. */
  masked(): boolean;
  /** Open a building, to see who is at work in it. */
  openWork?(building: string): void;
  /** Go inside a repo's building. */
  enterBuilding(repo: Repo): Promise<void>;
  /** Leave the current interior and return to the city at that building's door (or onto its roof). */
  exitBuilding(how?: 'door' | 'roof'): void;
}

export interface Scene3D {
  scene: THREE.Scene;
  update(dt: number): void;
  dispose(): void;
}
