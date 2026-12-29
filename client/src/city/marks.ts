// A project's mark. Every project has one, with or without a logo: its initials on a color of its own.
// The same mark and color are on its building (the band around the roof), on its tag on the city map,
// on the small map and in the list of projects, so a building reads as that project at a glance.
import * as THREE from 'three';
import type { Repo } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { operatorSvg } from '../design/operator.ts';
import { esc } from '../interact.ts';
import { hashStr } from './hash.ts';
import { onColor } from './logo.ts';
import { shared } from '../engine.ts';

/** Colors a project can have: spread around the wheel (no purples), every one dark enough for white letters. */
const PALETTE = ['#2563eb', '#1d4ed8', '#0369a1', '#0e7490', '#0f766e', '#047857', '#15803d', '#4d7c0f', '#a16207', '#b45309', '#c2410c', '#b91c1c',
  '#dc2626', '#e11d48', '#9f1239', '#475569', '#334155', '#78350f'];

/** The headquarters is near-black and wears the face of the operator, as its roof does (headquarters.ts). */
const HQ = '#1a1a18';

/** A public project keeps the color it is known by. Your own get one from their name (a language's color would be shared by half of them). */
export function projectColor(repo: Pick<Repo, 'name' | 'brandColor' | 'showcase' | 'chatProject'>) {
  return repo.chatProject === 'general' ? HQ : repo.showcase && repo.brandColor ? repo.brandColor : PALETTE[hashStr(repo.name) % PALETTE.length];
}

export function projectInitials(name: string) {
  const parts = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s\-_.]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

/**
 * What stands in letters on its building: the name of its business, where the building goes as soon as that may not be shown.
 * One that stays then (it is that of a repo) has the name of the repo.
 */
export const signName = (repo: Pick<Repo, 'name' | 'called' | 'localideProject' | 'business'>) => (repo.localideProject || repo.business ? repo.called : undefined) ?? repo.name;

/** The mark as a small tile: the logo on white (one that is white itself: on the project's color), or the initials on the project's color. */
export function markHtml(repo: Pick<Repo, 'name' | 'called' | 'brandColor' | 'showcase' | 'hasLogo' | 'chatProject'>) {
  const color = projectColor(repo);
  if (repo.chatProject === 'general') return `<i class="pmark hq" style="--pc:${color};--so-eye:${color}">${operatorSvg(16)}</i>`;
  return repo.hasLogo
    ? `<i class="pmark logo" style="--pc:${color}"><img src="${esc(api.logoUrl(repo.name))}" alt=""></i>`
    : `<i class="pmark" style="--pc:${color}">${esc(projectInitials(repo.called ?? repo.name))}</i>`;
}

// (That a picture has loaded is told on the way down to it, not up from it.)
globalThis.document?.addEventListener?.('load', ({ target: img }) => {
  if (img instanceof HTMLImageElement && img.parentElement?.matches('.pmark.logo') && onColor(img)) img.parentElement.classList.add('pale');
}, true);

/**
 * A band in the project's color around the roof line and a wash of it over the roof. Seen from above, the roof is
 * most of what a building shows, so this is where a project says the building is its own.
 * `ring`: the outline (x, z pairs); `top`: the height of the roof. Without the `wash`, the roof itself stays as it is.
 */
export function projectCrown(ring: number[], top: number, color: string, key = color, wash = true): THREE.Group {
  const group = new THREE.Group();
  group.name = 'project-crown';
  const n = ring.length / 2;
  if (n < 3) return group;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]; }
  const out = area > 0 ? 1 : -1;
  const tone = new THREE.Color(color);
  // The band: a little outside the wall, from just under the roof line to a step above it.
  const pos: number[] = [], idx: number[] = [];
  const low = top - .25, high = top + .95, off = .14;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = ring[i * 2], az = ring[i * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < .2) continue;
    const nx = (bz - az) / len * out * off, nz = -(bx - ax) / len * out * off;
    const v = pos.length / 3;
    pos.push(ax + nx, low, az + nz, bx + nx, low, bz + nz, bx + nx, high, bz + nz, ax + nx, high, az + nz);
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  band.setIndex(idx);
  group.add(new THREE.Mesh(band, new THREE.MeshBasicMaterial({ color: tone, side: THREE.DoubleSide })));
  if (!wash) return group;
  // The wash: the roof's own shape, a hand above it, so the vents and tanks still stand out of it.
  const contour = Array.from({ length: n }, (_, i) => new THREE.Vector2(ring[i * 2], ring[i * 2 + 1]));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  if (faces.length) {
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(contour.flatMap((p) => [p.x, top + .22, p.y]), 3));
    roof.setIndex(faces.flat());
    const material = new THREE.MeshBasicMaterial({ color: tone.clone(), transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const wash = new THREE.Mesh(roof, material);
    wash.renderOrder = 1;
    group.add(wash);
    washes.set(key, { material, tone });
  }
  return group;
}

/** The washes over the roofs, one per project (a building that is built again takes its project's place). */
const washes = new Map<string, { material: THREE.MeshBasicMaterial; tone: THREE.Color }>();
let nightShown = -1;
/** An unlit color over a dark roof would shine like a sign: after dark the washes are turned down. */
export function dimCrowns() {
  const night = shared.uNight.value;
  if (Math.abs(night - nightShown) < .02) return;
  nightShown = night;
  for (const { material, tone } of washes.values()) {
    material.color.copy(tone).multiplyScalar(1 - .58 * night);
    material.opacity = .28 - .07 * night;
  }
}
