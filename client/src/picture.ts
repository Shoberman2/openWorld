import * as THREE from 'three';

/*
 * What is painted on a canvas for the graphics card is there twice from then on: on the card, and with the browser, in
 * case somebody wants to paint on it again. For the names and signs of a whole city that is hundreds of megabytes. These
 * are painted at the moment the card asks for them, and not kept. Should it ever lose all it had, it asks again.
 */
export function pictureOf(paint: () => HTMLCanvasElement): THREE.Texture {
  const t = new THREE.Texture();
  let there: HTMLCanvasElement | null = null;
  Object.defineProperty(t.source, 'data', {
    get() {
      if (!there) {
        const c = there = paint();
        // The card has it by the end of this turn. (An empty canvas gives its memory back at once.)
        queueMicrotask(() => { there = null; c.width = c.height = 0; });
      }
      return there;
    },
  });
  t.needsUpdate = true;
  return t;
}

/** A soft white spot: the shape of a light, and of a shadow. */
export function radialTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
