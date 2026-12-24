# Contributing

Thanks for helping build OpenWorld. Bug reports, places that look wrong, new interiors, landmark models and ways back to more apps are all welcome.

## Getting set up

```bash
git clone https://github.com/<you>/openWorld.git && cd openWorld
npm install
cp .env.example .env   # optional
npm run dev            # http://localhost:5317 (API on :4317)
```

You need no AI key and no AI app to work on the world. `npm run demo` plays sample agents that commute and work in the city.

## Before you open a pull request

- `npm run typecheck`, `npm test` and `npm run build` pass.
- Look at your change in the game. Add `?q=low` to the URL on a slow GPU.
- Keep pull requests focused: one feature or fix each, with a screenshot for anything visual.
- Match the surrounding code: TypeScript, no new runtime dependencies without a good reason, comments that explain *why*.

## Ground rules

- **OpenWorld only shows work.** It starts, answers, approves and stops nothing, and has no chat. Work goes on in the app it was started in.
- **Keys never reach the browser and never get logged.** Anything that touches `~/.openworld/config.json`, `server/providers/` or the reading of other apps' sessions gets extra review.
- **Original art only.** Models, textures and characters must be your own work or under a license that allows redistribution (CC0, CC BY, MIT…). Say where they come from in the pull request. No logos or trademarks of real brands, with one exception: an agent wears the mark of the AI company whose model it runs on, unchanged and in the company's own colors, only to show whose model is working.
- **Respect the map data licenses.** Map data is © OpenStreetMap contributors and must stay attributed.
- **Be kind.** Assume good intent, review the code, not the person.

## Where things live

See "How it's built" in [README.md](README.md). Good first areas: a new starting city or a new look for the city (both walked through in [docs/make-it-yours.md](docs/make-it-yours.md)), store interiors (`client/src/rooms/stores.ts`), landmarks (`client/src/earth/landmarks/`), and the sessions of more apps (`server/local-sessions.ts`).

By contributing you agree that your contributions are licensed under the MIT License in [LICENSE](LICENSE).
