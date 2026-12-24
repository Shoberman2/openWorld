# OpenWorld HQ

Your GitHub, as a living open world. Start anywhere on Earth, walk the real streets, or fly over the city: the whole planet streams in around you from OpenStreetMap, with real terrain, landmarks, traffic, weather and people. Every repository you own becomes a building. Walk in and each desk shows one of your recent changes. The AI sessions you already have open in **SSHCode, Claude Code, Codex or Grok Build** show up as agents who go to work there, and a click takes you back to the original.

**OpenWorld only shows work.** You start it, answer it, approve it and stop it in your own app or terminal. OpenWorld has no chat, gives agents no tasks and needs no AI key.

You play a robot with a white shell head and a visor face, in a navy suit and rocket shoes.

**Try it in your browser: [openworld-phi.vercel.app](https://openworld-phi.vercel.app)** (the real planet and a city of famous open-source projects, no install). **Download the older 1.0.18 desktop app for [Windows x64](https://github.com/Shoberman2/openWorld/releases/tag/windows-v1.0.18) or [Mac](https://github.com/Shoberman2/openWorld/releases/latest)** (an older version, in a window of its own, with nothing else to install).

**Activity is not in the 1.0.18 downloads.** Seeing your sessions there and [going back to them](#follow-your-agents) needs the current source: see [Quick start](#quick-start). That is also the way on Linux or Windows with WSL.

Free and open source under the [MIT License](LICENSE). Everything runs on your own computer, with your own GitHub account.

- [Download the app](#download-the-app): OpenWorld for Windows and Mac, in a window of its own
- [Quick start](#quick-start)
- [See your agents](#see-your-agents): which apps show up, and what OpenWorld does with them
- [Connect GitHub](#connect-github)
- [Follow your agents](#follow-your-agents): see who is working and go back to the original session
- [What's in the world](#whats-in-the-world)
- [Teammates](#teammates): see your team in the world and jump to each other
- [Controls](#controls)
- [VR on Quest](#vr-on-quest)
- [Configuration](#configuration) · [Troubleshooting](#troubleshooting) · [How it's built](#how-its-built) · [Credits](#credits)

## Download the app

OpenWorld for Windows and Mac includes the city and its server, in a window of its own. You don't need Node.js or a terminal.

| Build | Activity |
| --- | --- |
| Current source ([Quick start](#quick-start)) | Yes |
| Windows installer 1.0.18 and its source ZIP | No |
| Mac app 1.0.18 and its source ZIP | No |

The rest of this page describes the current source. 1.0.18 is older: it has its own chat, starts agents and asks for a model, and some names, keys and pages differ.

- **Windows x64** · Download the [Windows installer](https://github.com/Shoberman2/openWorld/releases/download/windows-v1.0.18/OpenWorld-1.0.18-windows-x64-setup.exe) on an Intel or AMD PC. Run Setup and open OpenWorld from Start. This build is unsigned and Windows may show an unknown publisher warning. Compare the SHA-256 with the [release notes](https://github.com/Shoberman2/openWorld/releases/tag/windows-v1.0.18). Minimize the window to keep it open. Closing it quits the app, and in 1.0.18 stops the agents it started.
- **Mac** · From the [latest release](https://github.com/Shoberman2/openWorld/releases/latest), take `OpenWorld-…-mac-arm64.dmg` for a Mac with Apple silicon or `OpenWorld-…-mac-x64.dmg` for an Intel Mac (macOS 13 or newer). Open it and drag **OpenWorld** to **Applications**.
- **First launch on Mac**: this build is not notarized by Apple yet, so macOS says it can't check the app. Open **System Settings → Privacy & Security**, find the line about OpenWorld and choose **Open Anyway**. Or run `xattr -dr com.apple.quarantine /Applications/OpenWorld.app` in Terminal. Either one is needed once.
- **Leave it open on Mac**: closing the window leaves OpenWorld running. Click the Dock icon to bring the city back. **Quit** (⌘Q) stops OpenWorld. In the current source, your sessions in other apps go on either way.
- **Same data as the command line**: keys, settings and saved data live in `~/.openworld`. The app uses port 4317, and if an OpenWorld is already running there (say from `npm start`) the window shows that one.

Install newer versions the same way. For Linux or to work on the code, use the quick start below.

To build from source, run `npm ci` in the repository root and again in `desktop`. From `desktop`, run `npm run dist:win` on Windows or `npm run dist` on macOS. Installers go in `desktop/release`. Use `npm start` in `desktop` to run without packaging. `desktop/main.cjs` is the whole app: it starts the server (bundled into one file by `desktop/build.mjs`) and shows it in a window.

## Quick start

Use the source instructions below. The `openworld-hq` package is unavailable on npm. The packaging scripts in this repository let maintainers build and test an archive locally.

To run from source on macOS, Linux or Windows with WSL, install **Git** and **Node.js 22.9 or newer**. A computer with a decent GPU makes the city look its best.

```bash
git clone https://github.com/Shoberman2/openWorld.git
cd openWorld
npm ci           # also downloads the two character rigs and the speech recognizer (see Credits)
npm run dev
```

Open **http://localhost:5317**. (The API runs on port 4317; `npm run dev` starts both with hot reload.)

Prefer one process? `npm start` builds the client once and serves everything on http://localhost:4317. Or `node bin/openworld.js`, which builds on first run and opens your browser.

The world works straight away with no accounts at all: until you connect GitHub, the city is filled with famous open-source projects (React, Linux, VS Code, Python, Kubernetes and about 30 more) as buildings you can walk into. Then:

1. **Connect GitHub** so your repos become buildings (below).
2. **Work in your own app** as you do now. Sessions of SSHCode, Claude Code, Codex and Grok Build on this computer show up by themselves (see below).

## See your agents

There is nothing to connect. OpenWorld looks for the sessions of these apps on this computer and shows each one as an agent:

| Your app | What shows up |
| --- | --- |
| **SSHCode** | Its threads, by project |
| **Claude Code** | Sessions that are open, in a terminal or in the Claude desktop app |
| **Codex** | Recent sessions, in a terminal or in the Codex app |
| **Grok Build** | Recent sessions in a terminal |

Work in any other app does not show up yet. OpenWorld reads what these apps keep on this computer and writes nothing to them. It starts no session, sends no prompt and calls no model.

**Settings** (**K**, or **Settings** in Activity) → **GitHub & apps** lists the AI apps it found here.

### Keys from earlier versions

Earlier versions ran agents and a chat of their own, and could save AI keys. This version uses none of them. A key that was saved stays in `~/.openworld/config.json` (readable by your user only) until you remove it in **Settings → GitHub & apps**, which shows its last 4 characters and never the key itself. It can be removed there also when your environment has a key for the same app: that one is shown by itself and never changed. Keys can only be removed from the computer running OpenWorld. More in [SECURITY.md](SECURITY.md).

## Connect GitHub

Your repos become the buildings. OpenWorld reads them and changes nothing on GitHub. Any one of:

- **Sign in with GitHub** on the title screen or in **Settings → GitHub & apps → GitHub**: approve OpenWorld on github.com with a short code. Nothing to copy or paste.
- **GitHub CLI**: run `gh auth login` once. OpenWorld picks it up.
- **Token in `.env`**: `GITHUB_TOKEN=…`
- **Paste a token** in **Settings → GitHub & apps → GitHub**.

Before you connect, and afterwards if you turn on **Settings → GitHub & apps → Show famous open-source projects**, the city also holds well-known public projects. You can go in, read about the project at reception and see its recent pull requests at the desks. Your own repos always pick their buildings first. Their numbers and recent work come from GitHub's public API and are cached for days.

A classic token needs the **`repo`** scope to see private repos. A fine-grained token can be read-only: **Contents**, **Pull requests**, **Issues**, **Actions**, **Commit statuses** and **Metadata** on the repos you want.

## Follow your agents

This is in the current source ([Quick start](#quick-start)), not in the 1.0.18 downloads.

You keep working where you started: in SSHCode, Claude Code, Codex, Grok Build or a terminal. The city shows who is doing what and takes you back to the original session. There is no chat in OpenWorld, so agents are answered in their own app.

Press **Enter**, or choose **Activity** from the city's name in the upper-left corner. The number beside the city's name counts the agents that need you.

- **Each line is one session**: its project, its app, the kind of step it is on ("Editing the files", "Running the tests") and whether it is working, finished, stopped by a problem or needs you. Titles, messages, commands, file names and folders are never shown there. Two sessions in the same project and app also show the end of their IDs.
- **Pick an agent, its speech bubble or a building.** One session opens by itself. A building with several lists them to choose from.
- **Go back to the original.** What is offered depends on the app:

| Where it runs | What Activity offers |
| --- | --- |
| SSHCode | **Open in SSHCode** opens that exact thread |
| Codex desktop | **Open in Codex** asks the Codex app for that exact task. The app decides what it shows, so the session ID is there too |
| Codex in a terminal | The session ID. Go back to that terminal, or run `codex resume` with the ID on the same line if it has stopped |
| Claude Code in a terminal | The session ID. Go back to that terminal, or run `claude --resume` with the ID on the same line if it has stopped |
| Claude desktop | The session ID. Choose the session in the Claude app |
| Grok Build | The session ID. Go back to that terminal, or run `grok --resume` with the ID on the same line if it has stopped |
| Agent Lab (runs saved by an earlier version) | The session ID and the folder the agent worked in, while they are still there |

OpenWorld never runs these commands for you, and never starts a stopped session again by itself. It looks once more that a session is still there and still visible before it follows a link.

- **Follow in the city** rides along behind the agent, close enough to see its face, and lifts back to its building when it walks in. **Go to the building**, **Visit the apartment** and **Watch arrival** are there as well.
- **Every session is an agent** with an apartment and a workplace. The agents are small smooth characters, and each one wears the colors and the mark of the company whose model it runs on, so you can tell at a glance who is working: Claude is clay with the cream spark, ChatGPT is white with the black knot, Gemini is white with the four-color star and blue hands and feet, Grok is black with its white mark, a local model is white with black arms and legs, the Ollama llama and its ears, and anything else is a plain steel character with no mark. When work starts, the agent reads it on a card outside its door, trots to its little open car at the curb, drives to the project's building along the real streets, parks and walks in to take a desk. They wave when you walk up, nod to each other in passing and cheer when the work is done. About one agent in three keeps no car: a yellow cab comes up the road, the agent waves it down, rides beside the driver and is set down at the building, and the cab drives on. The windows of the building come on when it walks in. When the work is done it goes home to sleep.
- **Every project has a mark**: its logo, or its initials on a color of its own. The same mark and color are on its tag on the city map and on the small map, and the roof of its building is banded and tinted in that color.
- **Projects**, in Activity, adds a folder on this computer as a building, or takes it away again. Nothing in the folder is touched. Taken away, its record in `~/.openworld/` stays, and adding the folder again brings the same project back. **Finish project**, there or on the building's card, marks it finished, and **Reopen project** takes that off again. It is a label in OpenWorld and nothing more: sessions in the project go on, stay in Activity and can be gone back to, and the building says so while they work. Projects marked finished in an earlier version still are.
- **The Chairman** keeps a desk in the General building, which is always open and lit: a paneled boardroom lit by candles, a mahogany desk with his title in brass, and him in a buttoned leather chair. Walk up and press **E** to see who is working.
- **Setup**, in Activity, runs by itself the first time: your first project, notifications, and the Chairman's name.
- **Plan usage**, in Activity, shows how much of your Claude, Codex and Grok plans is used.

What earlier versions saved stays in `~/.openworld`: chats, messages with project leads, schedules, agent runs and their folders. This version does not delete or change them, runs no schedule and shows no message. An agent that was still running when OpenWorld closed is listed as finished. One that had asked something is listed as waiting for a week after it began.

### Talk to the city

Press **H** (or **Speak** in Activity) and say what you want. You stop talking and it acts: there is nothing to press after.

- **The city does what it is told.** "Show the map", "Street view", "Make it night", "Set the time to sunset", "Let it snow", "Stop the rain", "Go to Storefront", "Enter Mobile App", "Go outside", "Visit the Chairman", "Open settings", "Show the agents", "Pixel mode", "Dark mode", "Mute", "Fly the plane". "What can I say?" lists more.
- **Agents are answered in their own app.** A sentence that is not a command is not sent anywhere. "Ask Storefront to fix the checkout page" opens Storefront's work, so you can go to the original session and ask there.
- **Keep listening** (Settings → Display & sound → Voice) leaves the microphone on until you press the button again or say "Stop listening". **Say it aloud**, in the same place, turns the spoken answers of the city off.
- **Sound is off until you turn it on.** The city's sound, the chime when an agent needs you and the spoken answers all stay silent until you switch **Sound** on in **Settings → Display & sound**. That switch is the only way to turn it on. Once it is on, "Mute" turns it off again and "Volume up" or "Volume down" changes how loud it is; "Unmute" answers that sound is turned on in Settings.
- **Your voice stays on your computer.** It is turned into words here, by Whisper running in the app through Transformers.js: on the graphics card where there is one (about half a second a sentence), on the processor where there is not. The first press downloads the speech model once (about 136 MB, or 41 MB without a graphics card) from Hugging Face. Nothing you say is sent anywhere. On a Mac, the first press asks for the microphone.

### The city as a map

A city opens on the map with the whole downtown in view: far enough up to see every project at once, close enough to watch the streets, the cranes and the windows. It is made to be left on a screen. The view centers on your projects and takes in the homes your agents walk from, so a commute stays in the picture from door to door (it centers on you, the black **You** tag, when nobody lives here yet). The map is seen through a long lens, like a model city on a table: the streets stay in view between the towers, and New York, San Francisco and Tokyo open at a steeper angle so their streets show too. From far up the agents are drawn larger than life, each standing on a ring in its own color, and come down to life size as the camera comes down to them. At dusk and at night the map keeps a clear blue hour, so the city keeps its shapes and colors under its lamps; down in the street the night stays the night.

- **The lights tell you who is working.** The building of a project of yours is dark while nobody is in. When an agent starts on it, the windows come on, more of them the more agents are at work, by day as well as at night. Seen from above, the rest of the city turns its own lights down so the offices at work stand out. A building with work in it also carries a white tag with a green dot and the number working; the other projects are named in plain text so the buildings stay in view. A tag with the agent's face follows each agent on the move, even behind a tower, and a line of dashes in its color runs along the streets it is about to take.
- **Leave it alone and it turns.** After a few seconds without a touch the view circles the city slowly, about eight minutes a turn. Moving the pointer over the map, picking a place or following a resident holds it still; it stays still if your computer is set to reduce motion.
- **Leave it alone and it visits your agents.** From the whole-city view, after about twelve seconds with nothing pressed, typed, scrolled or pointed at anywhere in the window, the camera glides down beside an agent who is out on the street, rides along for about fifteen seconds, rises back to the city and goes on to the next one. Anything you do stops it where it is, and it carries on when the window has been left alone again. It does not start from a view you zoomed in on, or when your computer is set to reduce motion.
- **Click an agent**, on its figure or on its speech bubble, to open what it is working on and ride along with it down in the street. Scroll out to come back up.
- **Time and weather** appear when you select the city name at the top left. The gear beside it opens **Settings**. New users start with daylight that brightens as more agents work, then eases into dusk when the city rests. Choose **My clock** or **24-minute day** in **Settings → Display & sound → City Activity**. The clock menu also offers morning, midday, evening and night.
- **Live weather** follows the map location. Manual conditions reset on a city switch unless you turn on **Keep weather across cities**. Default City uses the island's coordinates. The map credits are on the title screen and in **Settings → Location**.
- **Speech bubbles** say what every working agent is on: the project, the app and the kind of step ("Editing the files", "Running the tests"). The bubble goes with the agent down the street, over its building and to its desk. Several agents in one building take turns. One who needs you calls out in a yellow burst, and one who is done says so. A title, a message, a command and a file name never end up on the screen. **Settings → Display & sound → City Activity** turns the bubbles off, turns off idle tours and changes the map angle. The minimap stays in the bottom-right corner while you watch the city.
- **Drag** to move the map, **scroll** or pinch to zoom toward the pointer, and drag with the right button (or hold **Shift**) to turn and tilt. **WASD** pans too. Zoom all the way out to see the whole city; the view stops below the clouds, so the city is never hidden behind them. The map has an edge: in Default City it stops at the island's shore, in New York it takes in Manhattan from the Battery to the top of Central Park and from the Hudson to the East River, and in San Francisco and Tokyo it stops about 900 meters around where you started, so you cannot pan or zoom away from the city into empty map. The city streams in as you move across it. On foot or in the air, Default City ends a little way out to sea and tells you so; the map (**M**) still takes you anywhere else.
- **Click a place**: a building, a street or the water gets a small card. All offer **Drop in**, which dives to the street and stands you there in first person. A double click drops in at once.
- **V** goes back to where you stand, and **V** again brings the map back. On the street, **B** switches between first and third person. **Settings → Display & sound → A city opens on** picks the map or the street, and `?view=map` or `?view=street` in the URL picks it for one visit.

### Leave it open

OpenWorld is made to sit open while you work somewhere else. The tab's title shows what is going on, for example `(1) 1 needs you · 3 working · OpenWorld`. **Settings → Display & sound → Agent notifications** adds a desktop notification when an agent finishes or needs you while OpenWorld is not the window in front; clicking it opens that session's line in Activity. While another window has the keyboard the city is drawn at 30 frames a second to save power, and when you come back to a hidden tab the agents are where the time away took them. In a Mac app built from the current source, closing the window leaves all of this running and the Dock icon counts the agents that need you.

## What's in the world

**Four cities to start in.** The title screen offers **Default City**, **New York City**, **San Francisco** and **Tokyo**. Default City is an island city made for OpenWorld (about two kilometers across: towers set apart downtown with squares and gardens between them, a city hall, a library and a museum, a central park, blocks of apartments, neighborhoods of houses in gardens, a beach; about a thousand buildings) that needs no map download, so it loads in seconds. New York starts in Times Square, San Francisco in the Financial District and Tokyo at the Shibuya scramble crossing, all three from the real map. Once you are in the world, the map (**M**) still takes you anywhere on Earth: nothing is pre-downloaded, the world streams around you as map tiles.

**Four looks, one 3D city.** **Realistic** is the default for new users. It uses mapped footprints and heights where available, with generated architectural details. **Toy** uses soft ink lines and selective focus for a miniature city. **Animated** draws the same city like an animated film, with ink lines and flat, bright color. **Pixel** draws it as chunky pixels with dark outlines and a short dithered color ramp. **Settings → Display & sound → Look** switches between them, and `?look=toy`, `?look=smooth`, `?look=animated` or `?look=pixel` in the URL picks one for a visit.

- **Map and terrain**: real building footprints and heights, roads, bridges, water, parks and land use from OpenMapTiles; real elevation from Mapterhorn / Copernicus; Sentinel-2 satellite imagery on the far horizon, so you can fly up and see the coast 20 km away.
- **Streets**: regional building styles (Manhattan brick, limestone and cast iron; Paris sandstone and zinc; Amsterdam gables; Tokyo tile and glass), shopfronts with awnings and canopies, street signs and traffic lights at named corners, subway entrances, newsstands, hydrants and bus shelters, lit windows at night.
- **Landmarks**: hand-built models for places people check first, such as Times Square's screens, the Fifth Avenue glass cube, the Plaza, Rockefeller Center, the Flatiron, Grand Central, the Washington Square Arch, the Arc de Triomphe, the Louvre Pyramid, Notre-Dame, the Colosseum, the Burj Khalifa and the Sydney Opera House.
- **Life**: people of every kind on the sidewalks, cars and taxis driving on the correct side of the road and stopping at the lights, cyclists, container ships at sea.
- **Go inside anything**: walk up to any building and press **E**. It gets an interior that fits its real footprint and what it is: an Apple-style store with long wooden tables, a coffee shop, fast food, a pharmacy, a grocery, a deli, a bank, a clothing store, a bookshop, a bar or restaurant, a hotel lobby, offices, apartments, a church, a mall or a warehouse. Lifts only where real buildings have them, with a roof terrace on offices and towers.
- **Weather and time**: live weather where you are (Open-Meteo): rain with wet, reflective streets, snow, fog, storms, auroras up north. **L** runs a time-lapse.
- **Getting around**: walk and run; hold **Space** in the air to light the rocket shoes, **Shift** for the afterburner, **C** to cut them. Vehicles on **1–8**: on foot, skateboard, bike, jeep, prop plane, kayak, motorboat and a space shuttle. **Q** opens a wingsuit in the air. **O** is autopilot to your waypoint (New York to London in about five minutes).
- **The map** (**M**): search the world, drop anywhere, set a waypoint, or zoom out to a live globe with real clouds and storms.
- **Photo mode** (**F**): free camera, depth of field, time of day; **Space** saves the picture to `~/.openworld/photos`.
- **Record a clip** (**R** in photo mode or at one of your buildings' doors): a 10 second orbit or flyover of the building, wide or tall, with the repo's name and numbers on it, saved to `~/.openworld/clips`. While **Hide private repos** is on, OpenWorld plays, lists and hands out only clips of repos it knows to be public, and does not say where they are saved; the others stay in that folder. It tells a repo by its GitHub id, not by its name, so clips saved by earlier versions, which have only the name, count as unknown and are back when you show private repos. **Replay history** shows the building going up commit by commit from the repo's real history. A building with open pull requests has a crane on its roof.
- **Light and reflections**: after rain the streets mirror the city (lit windows, headlights, the people walking by); glass towers reflect the buildings across the avenue, water reflects the shore, and polished lobby floors reflect the room. After dark every street lamp and headlight really lights the street, walls, cars and people around it. Clouds are a real layer you can fly up through, lit by the sun and thickening with the weather; on a day of broken cloud their shadows drift across the city and the sun's beams come down through the gaps. The camera's exposure adjusts as you walk from a shaded street into the sun.
- **Quality**: Settings → Display offers Auto, Ultra, High and Performance. Ultra renders at up to 4K internally with sharper shadows and a wider detailed city. To hold 60 fps the game first draws the scene with fewer pixels and rebuilds a full-resolution picture from the last several frames (temporal upscaling; `?taa=0` turns it off), and only then lowers the output resolution. Add `?q=low` to the URL on a slow GPU.

## Your projects

Every repository you own becomes a building where you start: big, active projects take the tallest towers with their logo on the crown, small experiments are storefronts. Building size comes from commits, PRs, repo size, a live homepage and recency.

Inside each building:

- **Reception**: what the project is, with its numbers.
- **Work floor**: one desk per past PR (or commit). The person at the desk is whoever made the change: you, a teammate, or an AI agent. Press **E** to see what they changed, with its files and a link to GitHub.
- **Agent Lab**: who is working on this project now. The screen on the wall lists the sessions, and the kiosk opens them in Activity, with the way back to each one.
- **Boardroom**: the board's table, and what was decided there in earlier versions, with the date. The questions and what was said stay in their files, and a decision that only repeats its question is left out.

### See your SSHCode agents in OpenWorld

Enter a real place in your local OpenWorld. Press **V** to watch the city from above. Drag or use WASD to pan, scroll to zoom, and drag with the right button to orbit. Choose **Residents** in Activity and select a resident to follow them, see which step they are on, or meet them at street level in first person. Press **E** near an agent, an apartment entrance, or a project door to interact.

An agent gets an assignment when its run starts. It can walk or drive along the mapped streets, enter its office, and wait there if the run needs input. When work ends, it heads back to its apartment. Off-duty agents alternate between resting and short neighborhood walks. Select a sleeping resident on the city map and choose **Start a walk** to follow one on demand. These movements visualize run events at the game's pace. Jobs keep running in their own apps while the city animates them.

On a Mac running SSHCode, choose **Agent activity** in the city directory to see a project's work. Choose **Watch arrival** to replay the walk to that building. You can see SSHCode residents at available desks in a connected project's Agent Lab too.

OpenWorld reads the local SSHCode activity database in read-only mode. It groups SSHCode workspace projects automatically and can infer a project from a single Git checkout in a scratch workspace. Other scratch work goes to **Open Work**. To assign specific scratch threads, add a JSON object mapping SSHCode thread IDs to project names in `~/.openworld/sshcode-projects.json`. For a custom database path, set `OPENWORLD_SSHCODE_DB`. The feed is local, and respects the existing setting to hide private projects.

### Every AI session on your computer

OpenWorld also finds the sessions other apps are running, so you can keep working where you like and see them all in one city: **Claude Code** and **Codex**, in a terminal or in their desktop apps, and **Grok Build**. Each project folder gets a building, and each session an agent who says what it is doing. Pick one to go [back to it](#follow-your-agents).

Nothing is installed in those apps and nothing is written to them. OpenWorld asks Claude Code for its own list of open sessions and reads the session files Codex and Grok Build keep on this computer. Claude Code sessions are listed while they are open. From Codex and Grok Build, and from Claude Code's own background sessions, the ones nobody used for a day are left out. The list holds up to 60 sessions, the latest first (40 at most from Codex). Two projects whose folders have the same name also say where they are, like “web (acme)”. Codex and Grok Build do not say when a session was cut off, so one that has written nothing for 30 minutes is shown as finished, even in the middle of a long command. A speech bubble names the project, the app and the step by its kind, never the title, the words, the command or the file. A project whose name looks like a password, a command or a folder path is called “A project”. Ordinary chats in the Claude, ChatGPT and Grok apps are kept on their makers' servers, not on your computer, so they cannot appear. For a saved Agent Lab run that waits for an answer, it also looks in the session file of Claude Code, Codex or Grok Build for whether you went on after the question; when that is not to be seen, and the session was not seen at work since either, the run goes on waiting. Set `OPENWORLD_LOCAL_SESSIONS=0` to turn this off.

**Auto camera** cuts between meaningful events, and the **Timeline** replays the positions of residents recorded during the last three minutes of this visit. Rewinding the city changes nothing about the work itself. Agents working on the same project, or connected by a recorded delegation, can meet in office meeting rooms and at cafés or park paths available on the map. These meetups visualize shared work and leave the actual discussion in the thread.

### The web demo

`npm run build:web` builds a public, read-only version for Vercel (every push to `main` deploys it, through `vercel.json`; or by hand with `vercel deploy --prebuilt --prod`): the real planet and the city of famous open-source projects, with no GitHub, agents, keys or saved data on the server (`server/demo.ts`). `npm run demo` runs the same thing locally on port 4400. A web page cannot see anyone's sessions, so the agents there are samples in sample projects, played inside the page (`client/src/work/demoFeed.ts`) and marked as samples. **Follow an agent** sends one to work and rides along. **Speak** works there too, for the view, the time, the weather, the look and a project to go to. Set `OPENWORLD_SHOWCASE_TOKEN` (a GitHub token with no scopes) on the host so the showcase's live numbers don't hit GitHub's 60-requests-an-hour limit.

### Straight to the boardroom

From inside any of your repos, `node /path/to/openWorld/bin/boardroom.mjs` starts the game if it isn't running and opens it at the head of that project's board table. The link it opens works on its own too: `http://localhost:4317/?repo=my-api&room=boardroom` (leave out `room` to land in the lobby). In Claude Code, save the same line as a `/boardroom` command.

### Teleport

The **Teleport** button in the bottom-right corner (or **M**) opens the map with your buildings and home marked. Click one and you land inside it, from anywhere, including from inside another building.

## Teammates

People on the same team see each other in the world: every teammate is a robot in their own suit color, with a name tag that says what they're on. There is no OpenWorld server in the middle. One of you runs a small **team relay** that passes presence, and everyone joins it with an invite.

**Start a team.** Either:

- **Host it from the game**: **Settings → Team → Host a team**. The relay runs inside your OpenWorld on port 4319 for as long as it's open. Teammates must be able to reach your computer: the same Wi-Fi, [Tailscale](https://tailscale.com), or a forwarded port.
- **Run it on its own**: `npm run team-relay` on any machine that stays up (a small VPS, a box on your Tailscale network). It prints an invite. Good for a team that's spread out.

**Join.** Copy the invite (it looks like `ws://host:4319/#code`), send it to a teammate, and they paste it into **Settings → Team → Join a team**. The invite holds the relay's address and the team code. Anyone with it can join, so send it like a password. OpenWorld reconnects on its own after a restart or a dropped connection.

Once you're together:

- **In the world**: teammates walk, run, fly, drive and wave where they really are on Earth. Walk into the same project's building and you see each other inside. Wave with **G**.
- **Map**: teammates are on the minimap and the map (**M**); click one to teleport to them.

**What teammates see about you**, each with its own switch in **Settings → Team**:

- **Where I am**: your robot, the name of the place, and teleport to you. Off: you're on the roster only.
- **What I'm working on**: the project whose building you're in, the names of agents saved there that need input, and, when this computer has a clone of that repo (it looks in `~/code`, `~/src`, `~/Projects`, your home folder and a few more, or the folders in `OPENWORLD_CODE_DIRS`), its current branch and the file you changed last.
- **Share details of private projects**: a private repo's name never leaves your computer. Teammates get a scrambled id that only matches if they have the same repo; everyone else sees "A private project". With this switch on, its branch, file and agent names are shared too. It is always off while **Hide private repos** is on.

The relay never sees your GitHub token, your code or your sessions, and the browser never talks to it: your own OpenWorld holds the one connection. The relay speaks plain `ws://`, so across the open internet put it behind Tailscale or a TLS proxy (`wss://` invites work). Up to 16 people per team. In the four classic cities there are no real coordinates, so teammates there get the roster, and meet inside project buildings. More in [SECURITY.md](SECURITY.md).

| Relay setting | What it does |
| --- | --- |
| `TEAM_RELAY_PORT` | Port for `npm run team-relay` (default 4319) |
| `TEAM_RELAY_HOST` | Interface to listen on (default: all) |
| `TEAM_RELAY_CODES` | Comma-separated team codes to let in (default: any code makes its own room) |
| `TEAM_RELAY_MAX` | People per team (default 16) |

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Move (steer while flying) |
| Shift | Run (afterburner while flying) |
| **Space** | Jump; hold in the air to light the rocket shoes |
| C | Cut the rocket shoes (dive) |
| 1–8 | On foot, skateboard, bike, jeep, prop plane, kayak, motorboat, space shuttle |
| Q | Wingsuit (in the air) |
| O | Autopilot to the waypoint (shuttle or plane) |
| **E** | Enter a building, see someone's work, use a kiosk |
| **Enter** or **/** | Activity: who is working, and the way back to their work |
| Option / Alt (hold) | Free the cursor while looking around |
| **M** | Map, and teleport to your buildings |
| Tab | City directory: waypoint or fast travel to any project |
| K | Settings (rebind any key there) |
| H | Speak: say what the city should do |
| V | The city map, or back to the street |
| B | First or third person (on the street) |
| F | Photo mode |
| L | Time-lapse |
| T | Skip ahead 3 hours |
| G / X | Wave / sit down |
| Mouse | Click the game to look around, or drag |
| Wheel | Camera distance |
| Esc | Close a panel or release the mouse |

## VR on Quest

OpenWorld runs in a Meta Quest's browser (WebXR). WebXR needs a secure page, so the headset needs either an HTTPS address or a USB tunnel to `localhost`.

**Over Wi-Fi (HTTPS):**

1. On your computer: `npm run vr`. This serves the game on http://localhost:4317 and over HTTPS on port 4318, with a self-signed certificate made once in `~/.openworld/certs`. It prints a line like `On your Quest, open: https://192.168.1.20:4318/?key=…`.
2. Put the Quest on the same Wi-Fi and open that full address, including `?key=…`. The key keeps other people on the network out, since the server shows your private repos and sessions. It's remembered after the first time.
3. The browser warns about the certificate the first time: **Advanced → Proceed**.
4. Pick a place, enter the world, then press **Enter VR**.

**Over USB instead:** with the Quest in developer mode and plugged in, run `adb reverse tcp:4317 tcp:4317` and open http://localhost:4317 on the Quest. `npm start` is enough.

| Controller | Action |
| --- | --- |
| Left stick | Walk; steer vehicles |
| Left stick click / grip / trigger | Run |
| Right stick left/right | Turn (snap or smooth) |
| Right stick down | Dive (in the air) |
| Right stick click | First person or behind the robot |
| A | Jump; hold in the air for rocket shoes |
| B, or right trigger | Use / enter; B closes a panel |
| X | Wrist phone |
| Y | Next vehicle |

The wrist phone on your left hand has Activity (who is working and who needs you), vehicles and VR settings. To stay smooth, VR streams a smaller area and skips some effects. `?vr=0` in the URL turns VR off.

## Configuration

Everything is optional. Copy [.env.example](.env.example) to `.env`; the `npm` scripts load it automatically.

| Variable | What it does |
| --- | --- |
| `GITHUB_TOKEN` | GitHub access (or use `gh auth login`) |
| `PORT` / `HTTPS_PORT` | Server ports (default 4317 / 4318) |
| `OPENWORLD_HTTPS=1` | Also serve over HTTPS on the LAN (VR) |
| `OPENWORLD_GITHUB_CLIENT_ID` | Your own GitHub OAuth app (device flow on) for Sign in with GitHub, instead of OpenWorld's |
| `OPENWORLD_HOME` | Where OpenWorld keeps its data (default `~/.openworld`) |
| `OPENWORLD_LOCAL_SESSIONS=0` | Leave the sessions of Claude Code, Codex and Grok Build out of the city |
| `OPENWORLD_TILE_CACHE_MB` | Map tile cache size (default 3000) |
| `OPENWORLD_CODE_DIRS` | Folders to look in for local clones of your repos (separated like `PATH`), for the branch and file teammates see |
| `OPENWORLD_PUBLIC_ONLY=1` | Leave private repos and all work on this computer (sessions, saved runs, project folders, board decisions) out of the world, for streaming and recording. Also in Settings → GitHub & apps → Hide private repos, where it takes effect in every open window at once |
| `OPENWORLD_FAKE_CHAT=1` | Testing: made-up plan usage instead of your own |

OpenWorld keeps its state in `~/.openworld/`: settings, the map tile cache, photos, a local event log, and what earlier versions saved (keys, chats, agent folders, boardroom minutes). Delete the folder to start over. Nothing is sent anywhere except the map, terrain and weather requests, GitHub, the download of the speech model, and the plan usage you open, which is asked of Claude, Codex and Grok with the login their own apps hold. If you join a team, what you chose to share also goes to that team's relay.

## Troubleshooting

- **My session is not in Activity**: only SSHCode, Claude Code, Codex and Grok Build show up, from this computer and this user. A Claude Code session has to be open. If **Hide private repos** is on, all work on this computer is hidden, in public projects too.
- **No buildings for my repos**: connect GitHub (see above), then reload.
- **The city is slow**: choose **High** or **Performance** in Settings → Display, or add `?q=low` to the URL.
- **Port already in use**: something else is on 4317 or 5317. Stop it, or set `PORT`.
- **Can't click a panel**: while the mouse steers the camera, hold **Option/Alt** first, or press **Enter** for Activity.
- **The Mac app won't open ("Apple could not verify")**: see [Download the app](#download-the-app). If it opens to an error, the server's last lines are in `~/Library/Logs/OpenWorld/server.log`.

## How it's built

- `client/`: Three.js + Vite + TypeScript.
  - `src/earth/`: the streaming world. `frame.ts` (local meters ↔ lat/lon ↔ tiles), `worker.ts` + `build/` (vector tiles and terrain to meshes off the main thread), `chunks.ts` (what to load at which detail), `far.ts` (satellite horizon), `traffic.ts` + `crowd.ts` (cars and people), `landmarks/` (hand-built landmarks, signs, Times Square), `sites.ts` (project HQs), `style.ts` (materials).
  - `src/robot.ts` (the player), `player.ts` (movement, rocket shoes, collisions), `characters.ts` (people indoors and agents), `engine.ts` + `sky.ts` (rendering, quality tiers, sky and light).
  - `src/atmosphere.ts` + `src/post/`: the post chain. The scene is drawn once into a multisampled HDR target; `reflect.ts` (screen-space reflections, driven by a mask materials write into the alpha channel), `lights.ts` (hundreds of lamps and headlights as one deferred pass), `clouds.ts` (ray-marched volumetric clouds), `exposure.ts` (eye adaptation), `bloom.ts` and `final.ts` (tone mapping and grade) add the rest. Low quality and VR skip it and use simpler stand-ins.
  - `src/interior.ts` (project HQs) and `src/rooms/` (interiors for any building, `stores.ts` for shops).
  - `src/boot.ts`: the page's first script. It draws the title screen, then fetches the game (`src/main.ts` and the 3D engine) behind it. `src/loading.ts` is the screen in between.
  - `src/ui/`: HUD, minimap and world map, settings, panels. `src/work/`: Activity, the way back to a session, and the setup. `src/city/`: the city map, its camera and the agents who live there. `src/landing/`: the title screen and the cities it offers. `src/xr/`: VR.
- `server/`: Express + WebSocket. Map tiles proxied and cached (`tiles.ts`), place search (`geo.ts`), GitHub, read only (`github.ts`), the sessions of other apps (`sshcode.ts`, `local-sessions.ts`), your project folders (`local-projects.ts`), what earlier versions saved (`agents.ts`, `boardroom.ts`, `providers/`), HTTPS for headsets (`https.ts`).
- `server/team/` and `client/src/team/`: teammates. `relay.ts` is the relay (also `npm run team-relay`), `protocol.ts` the few messages it passes and the cleaners both ends run, `index.ts` this player's connection to it and the `/api/team` routes; on the client, `avatars.ts` draws teammates, `phoneApp.ts` and `settingsTab.ts` are the UI.
- `shared/types.ts`: the contract between them.
- `desktop/`: the Windows and Mac app (Electron). `main.cjs` starts the server and shows it in a window; `build.mjs` stages the built client and bundles the server into one file.

Want to help, or to make the city your own? See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/make-it-yours.md](docs/make-it-yours.md): add a city, draw a new look or poke at the running world from the console. Product experiments and local analytics are described in [docs/experiments.md](docs/experiments.md).

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © OpenMapTiles (served by OpenFreeMap); terrain © Mapterhorn, Copernicus; imagery Sentinel-2 cloudless 2016 by EOX (CC BY 4.0); weather from Open-Meteo (CC BY 4.0); place search by Nominatim. Built with three.js, Vite, Express and ws; every npm dependency is MIT, ISC or BSD-3-Clause.

The two character rigs (`Xbot.glb`, `Soldier.glb`) come from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) and were made with Adobe Mixamo. Mixamo allows them in games but not redistribution of the raw files, so they aren't in this repository: `npm install` downloads them (`npm run models` to retry), and the game loads them from the same place if they're missing. The water normal map (`client/public/textures/waternormals.jpg`) is from the three.js examples (MIT).

Speech is recognized by [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0) on [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT), running OpenAI's [Whisper](https://github.com/openai/whisper) models (MIT) as converted by the ONNX community on Hugging Face. The two libraries are not in this repository either: `npm install` downloads them from npm into `client/public/speech/`, pinned by checksum (`npm run speech` fetches them again), and the app serves them itself.

The marks on the agents (Claude, ChatGPT, Gemini, Grok, Ollama) are trademarks of Anthropic, OpenAI, Google, xAI and Ollama. They are used only to show whose model an agent is running on, and OpenWorld is not affiliated with or endorsed by any of them. The drawings come from the [Lobe Icons](https://github.com/lobehub/lobe-icons) set.

OpenWorld's own code and assets are released under the [MIT License](LICENSE). Map data, terrain, imagery and the character rigs above keep their own terms (see [NOTICE](NOTICE)).
