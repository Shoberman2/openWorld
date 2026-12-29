# Make It Yours

OpenWorld is MIT licensed and built to be changed. This page is the short way in: run it without spending anything, poke at the running city, then add a place to start from or draw the city in a look of your own. For setup and pull request rules, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Run It With Scripted Agents

You need no AI key to work on the city. The web demo plays sample agents that commute and work like real ones:

```bash
npm install
npm run demo     # http://localhost:4400
```

Choose **Follow an agent** and one walks out of its apartment and heads for its project's building. The samples, their steps and how long they work are in `client/src/work/demoFeed.ts`. To see your own sessions, run `npm run dev`. Add `OPENWORLD_HOME=/tmp/ow-play` to keep your experiments out of your real `~/.openworld`.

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

Every AI is a character of its own, built in code. What each one is made of is in `client/src/city/cast.ts`: one shape for each joint (body, head, arms, legs, hands and feet, and what swings on the head), with its colors on its corners. `client/src/city/face.ts` draws the faces, and `client/src/city/bot.ts` has the joints and the manners, which are the same for all of them. `botAccent(provider, model)` picks the family's map color and `botFamily(color)` names the family (`claude`, `openai`, `gemini`, `grok`, `local`, `other`). The marks and their tile colors live in `client/src/city/brand.ts` (`BRANDS`), which draws the small app icons on tags and bubbles.

To add a family, give it a color in `botAccent`, a maker in `cast.ts` and an entry in `BRANDS`. Make its outline its own: people tell the characters apart from far away, and `cast.test.ts` checks that no two are alike, that nobody is too wide for a car seat and that a city full of them stays light. A company's mark may be used for one thing only: to say whose model an agent runs on. Use the company's own drawing unchanged, in its own colors, and say where it came from in the pull request.

## Add A Place To Start In

OpenWorld is New York City. The places under **Where to** are entries of `CITY_PLACES` in `shared/nyc.ts`:

```ts
{ id: 'astoria', short: 'Queens, under the elevated train', place: place('Astoria', 'Queens', 40.7668, -73.9216) },
```

1. Add your entry: a name of its own, what it is known for in a few words, the borough, and a spot on a street or a square there.
2. That is all the code. The start screen, the menu under the name of the place and the map (**M**) have it, and the city streams in around that spot from map tiles. `shared/nyc.test.ts` checks that it is inside the city limits and that no two are alike.
3. Pick a spot with buildings close together. The map opens on the streets around it, and your projects move into real buildings near the start, the ones that matter most into the tallest.

The city limits are in the same file (`CITY_LIMITS`), and `inNewYork` is the one function that decides what lies inside them, for the page and the server.

Want a place to look more like itself? Landmarks live in `client/src/earth/landmarks/`. Most famous buildings need nothing there: they stand as the city measured them, and only their name is given, by building number, in `NAMED` (`catalog.ts`). One that needs more has an entry in `LANDMARKS` (`catalog.ts`, `nyc-catalog.ts`): where it stands, how it is turned, how high it is and which buildings of the map it takes the place of. Its shape is in `exact-models.ts` (the survey's own walls and roofs from `measured.json`, with what a survey from the air cannot see put on by hand), `exact-towers.ts` (newer than the survey), `exact-places.ts`, `exact-parks.ts`, or `bridges.ts` (the great bridges; where they run and how high is in `build/nyc-bridges.ts`, for their roads too). `measured.test.ts` keeps every place, turn and height as measured: a new landmark needs its measurement there first.

## Draw A New Look

The city is one 3D scene. A look is how the finished frame is drawn, and the drawn looks (Toy, Animated, Pixel) share one small shader pass in `client/src/post/pixel.ts`. It reads the frame's color and depth and writes the picture you see.

To add one:

1. In `client/src/post/pixel.ts`, write your look as a function in the fragment shader next to `toy()`, add a uniform that turns it on, and teach the `mode` setter your look's name.
2. Add the name to `Look` and `passMode` in `client/src/engine.ts`, and to `look` in `client/src/prefs.ts`.
3. Give it a button and a line of description in the Look row of `client/src/ui/settings.ts`.

Tune it live before you write anything down: the uniforms are on `__ow.engine.pixel.uniforms`, so `uBlur`, `uVibe`, `uCel` and `uInk` can be changed from the console while the city runs. The toy look's blur follows the map camera through `focus()` in the same file.

## Change What Lies Over The City

The talk with the operator and the line at the foot of the window (`client/src/work/`) and the floors of a building (`client/src/floors/`) are plain TypeScript and CSS, no framework. They share one look: the colors, light and dark, are tokens in `client/src/design/studio.css`, and the rows, buttons and dots are there as well. What may be said about a session, and which links lead back to one, is in `shared/work.ts`. Keep both lists closed: a new app gets a link only when it is known to open exactly that session.

## Good First Changes

- A new place to start from, with a landmark or two.
- A look of your own: night neon, blueprint, paper cutout.
- A new store interior in `client/src/rooms/stores.ts`.
- A provider adapter in `server/providers/`.

Open a pull request with a screenshot. Art must be your own or under a license that allows sharing. Real brand logos stay out, except an AI company's mark on its own agents (see the ground rules in [CONTRIBUTING.md](../CONTRIBUTING.md)).
