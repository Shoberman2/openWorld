// The sign of a project (its logo, or its initials), and what glows at night.
import { DEMO } from '../demo.ts';
import * as THREE from 'three';
import { onColor } from './logo.ts';
import { projectColor, projectInitials, signName } from './marks.ts';
import type { Repo } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { shared } from '../engine.ts';
import { pictureOf } from '../picture.ts';

const logoCache = new Map<string, Promise<HTMLImageElement | null>>();
export function loadLogo(name: string, hasLogo: boolean): Promise<HTMLImageElement | null> {
  if (!hasLogo) return Promise.resolve(null);
  let pr = logoCache.get(name);
  if (!pr) {
    pr = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
      img.onerror = () => resolve(null);
      // The web demo's city does not wait for a sign that never answers: it gets its initials instead.
      if (DEMO) setTimeout(() => resolve(null), 8000);
      img.src = api.logoUrl(name);
    });
    logoCache.set(name, pr);
  }
  return pr;
}

/** Square sign: the repo logo on a light panel (one that is white itself, on the brand color), or its initials on its own color, as on its tag and its roof (marks.ts). */
export function logoTexture(site: { repo: Repo }, img: HTMLImageElement | null) {
  const t = pictureOf(() => logo(site, img));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function logo(site: { repo: Repo }, img: HTMLImageElement | null) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  if (img) {
    g.fillStyle = onColor(img) ? site.repo.brandColor || '#1a1a18' : '#f7f7f5';
    roundRect(g, 0, 0, 512, 512, 60); g.fill();
    const s = Math.min(400 / img.naturalWidth, 400 / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    g.drawImage(img, 256 - w / 2, 256 - h / 2, w, h);
  } else {
    g.fillStyle = projectColor(site.repo);
    roundRect(g, 0, 0, 512, 512, 60); g.fill();
    g.fillStyle = '#fff';
    g.font = '800 230px Geist, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(projectInitials(signName(site.repo)), 256, 270);
  }
  return c;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Materials whose glow follows the day/night cycle. */
export const glowMaterials: THREE.MeshStandardMaterial[] = [];
export function updateGlow(time: number) {
  const n = shared.uNight.value;
  for (const m of glowMaterials) m.emissiveIntensity = (m.userData.base ?? 1) * (0.35 + n * 0.6) * (m.userData.blink ? (Math.sin(time * 3) > 0.6 ? 1 : 0.05) : 1);
}
