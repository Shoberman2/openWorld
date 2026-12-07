# Make It Yours

OpenWorld is MIT licensed and built to be changed. This page is the short way in: run it without spending anything, poke at the running city, then add a city or draw it in a look of your own. For setup and pull request rules, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Run It With Scripted Agents

You need no AI key to work on the city. Scripted chat replies make agents commute and work like real ones:

```bash
npm install
OPENWORLD_FAKE_CHAT=1 npm run dev     # http://localhost:5317
```

Send any message from the chat bar and an agent walks out of its apartment and heads for the project's building. Put `slow 60` in the message to keep it at the desk for about a minute, long enough to watch the commute and the office lights. Add `OPENWORLD_HOME=/tmp/ow-play` to keep your experiments out of your real `~/.openworld`.

A few URL switches help while you work:

| In the URL | What it does |
| --- | --- |
| `?look=toy`, `smooth`, `animated`, `pixel` | Draws this visit in one look |
| `?view=map` or `?view=street` | Opens on the city map or on the street |
| `?q=low` | Light rendering for a slow GPU |

## Poke At The Running City

The page keeps a handle on the world at `window.__ow`. Open the browser console and try:

```js
__ow.dayNight.hour = 21;                    // night: the offices at work light up
__ow.engine.setLook('pixel');               // switch the look until the next reload
__ow.overlook.zoom = 300;                   // pull the map camera in (its distance from the spot it looks at)
__ow.engine.pixel.uniforms.uVibe.value = 3; // turn the toy look's color up, live
__ow.residents.snapshot.map((r) => `${r.name}: ${r.phase}`);               // who is doing what
// On the street: stand a Gemini bot beside you (it moves once something calls its update)
const b = __ow.makeBot({ accent: __ow.botAccent('Gemini', ''), seed: 1, name: 'Juniper' });
b.root.position.copy(__ow.player.position).x += 1.5; __ow.engine.scene.add(b.root); b.update(0.016);
```

Nothing here is a stable API. It is there so you can find out how a part behaves before you change its code.

## Draw A Character

Every agent is a small character built in code, in `client/src/city/bot.ts`: one smooth body with a face drawn on it, the mark of the company whose model it runs on the belly and the back, and an antenna light that says what the work is doing. Each company's models share one character. `botAccent(provider, model)` picks the family's map color, `botFamily(color)` names the family (`claude`, `openai`, `gemini`, `grok`, `local`, `other`), and the `SUIT` table gives each family its body, limbs, hands, feet and eyes. The marks and their tile colors live in `client/src/city/brand.ts` (`BRANDS`), which also draws the small app icons on tags and in the chat.

To add a family, give it a color in `botAccent`, a row in `SUIT` and an entry in `BRANDS`. A company's mark may be used for one thing only: to say whose model an agent runs on. Use the company's own drawing unchanged, in its own colors, and say where it came from in the pull request.

## Add A City

A starting city is one entry in `client/src/landing/cities.ts`:

```ts
{
  id: 'tokyo', name: 'Tokyo', zoom: 16,
  line: 'Shibuya from the real map, starting at the scramble crossing under its big screens.',
  place: { name: 'Shibuya Crossing', label: 'Shibuya Crossing, Tokyo, Japan', lat: 35.6595, lon: 139.7005, countryCode: 'jp', kind: 'square' },
},
```

1. Add your entry to `CITY_CHOICES` and its `id` to the `CityChoice` type above it.
2. That is all the code. The title screen draws the card's map from `place` and `zoom`, and the world streams in around that spot from map tiles, so anywhere on Earth works.
3. Pick a spot with tall buildings close together. The map opens on the whole downtown, and your projects move into real buildings near the start, the biggest into the tallest towers.
4. The cards sit four across (`.lp-cities` in `client/src/landing/landing.css`). With a fifth, change the grid there and the count in the heading in `client/src/landing/index.ts`.

Places within about 30 km of a city's start count as that city, so two entries should be farther apart than that.

Want it to feel like the real place? Hand-built landmarks live in `client/src/earth/landmarks/` (the Shibuya scramble and its screens are in `apac-models.ts` and `apac-street.ts`), and the taxis of a region are tinted in `client/src/earth/apac-traffic.ts`.

## Draw A New Look

The city is one 3D scene. A look is how the finished frame is drawn, and the drawn looks (Toy, Animated, Pixel) share one small shader pass in `client/src/post/pixel.ts`. It reads the frame's color and depth and writes the picture you see.

To add one:

1. In `client/src/post/pixel.ts`, write your look as a function in the fragment shader next to `toy()`, add a uniform that turns it on, and teach the `mode` setter your look's name.
2. Add the name to `Look` and `passMode` in `client/src/engine.ts`, and to `look` in `client/src/prefs.ts`.
3. Give it a button and a line of description in the Look row of `client/src/ui/settings.ts`, and a label in `LOOKS` in `client/src/chat/dock.ts` (the chat window's Customize page).

Tune it live before you write anything down: the uniforms are on `__ow.engine.pixel.uniforms`, so `uBlur`, `uVibe`, `uCel` and `uInk` can be changed from the console while the city runs. The toy look's blur follows the map camera through `focus()` in the same file.

## Change The Chat Window

The chat bar and window are plain TypeScript and CSS, no framework: `client/src/chat/dock.ts` and `dock.css`. The window's colors are tokens at the top of `dock.css` (`--c-bg`, `--c-ink`, `--glass`, `--blur`), with the dark set and the three see-through levels right under them. Change a token and the whole window follows.

## Good First Changes

- A new starting city, with a landmark or two.
- A look of your own: night neon, blueprint, paper cutout.
- A new store interior in `client/src/rooms/stores.ts`.
- A chat provider adapter in `server/providers/`.

Open a pull request with a screenshot. Art must be your own or under a license that allows sharing. Real brand logos stay out, except an AI company's mark on its own agents (see the ground rules in [CONTRIBUTING.md](../CONTRIBUTING.md)).
