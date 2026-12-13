# OpenWorld HQ

Your GitHub, as a living open world. Start anywhere on Earth, walk the real streets, or fly over the city: the whole planet streams in around you from OpenStreetMap, with real terrain, landmarks, traffic, weather and people. Every repository you own becomes a building. Walk in and the people at the desks explain your recent changes; hire an AI coding agent and watch it work at a desk in the Agent Lab, using **Claude, ChatGPT (Codex), Gemini, Grok, or almost any other model**.

You play a robot with a white shell head and a visor face, in a navy suit and rocket shoes.

**Try it in your browser: [openworld-phi.vercel.app](https://openworld-phi.vercel.app)** (the real planet and a city of famous open-source projects, no install). **Download the desktop app for [Windows x64](https://github.com/Shoberman2/openWorld/releases/tag/windows-v1.0.18) or [Mac](https://github.com/Shoberman2/openWorld/releases/latest)** (the city, the chat and your own models in one window, with nothing else to install).

Or run it on your computer with one command:

```bash
npx openworld-hq
```

Free and open source under the [MIT License](LICENSE). Everything runs on your own computer, with your own GitHub account and your own AI keys or logins.

- [Download the app](#download-the-app): OpenWorld for Windows and Mac, in a window of its own
- [Quick start](#quick-start)
- [Connect your AI](#connect-your-ai): Claude, ChatGPT, Gemini, Grok, local models, OpenRouter and more
- [Connect GitHub](#connect-github)
- [Chat in the city](#chat-in-the-city): talk to any model from the chat bar and watch it go to work
- [What's in the world](#whats-in-the-world)
- [Teammates](#teammates): see your team in the world and jump to each other
- [Controls](#controls)
- [VR on Quest](#vr-on-quest)
- [Configuration](#configuration) · [Troubleshooting](#troubleshooting) · [How it's built](#how-its-built) · [Credits](#credits)

## Download the app

OpenWorld for Windows and Mac includes the city, the chat and the server that runs your agents, in a window of its own. You don't need Node.js or a terminal.

- **Windows x64** · Download the [Windows installer](https://github.com/Shoberman2/openWorld/releases/download/windows-v1.0.18/OpenWorld-1.0.18-windows-x64-setup.exe) on an Intel or AMD PC. Run Setup and open OpenWorld from Start. This build is unsigned and Windows may show an unknown publisher warning. Compare the SHA-256 with the [release notes](https://github.com/Shoberman2/openWorld/releases/tag/windows-v1.0.18). Minimize the window to keep agents running. Closing it quits the app and stops the agents it started.
- **Mac** · From the [latest release](https://github.com/Shoberman2/openWorld/releases/latest), take `OpenWorld-…-mac-arm64.dmg` for a Mac with Apple silicon or `OpenWorld-…-mac-x64.dmg` for an Intel Mac (macOS 13 or newer). Open it and drag **OpenWorld** to **Applications**.
- **First launch on Mac**: this build is not notarized by Apple yet, so macOS says it can't check the app. Open **System Settings → Privacy & Security**, find the line about OpenWorld and choose **Open Anyway**. Or run `xattr -dr com.apple.quarantine /Applications/OpenWorld.app` in Terminal. Either one is needed once.
- **Connect a model**: click the chat bar in the upper-right corner and choose **Connect a model**. A signed-in Claude Code, Codex or Grok on your PATH is detected automatically. On Windows, npm-installed tools also need Node.js on PATH. Restart OpenWorld after installing tools. An API key or a local model (Ollama, LM Studio) works too. See [Connect your AI](#connect-your-ai).
- **Background work on Mac**: closing the window leaves OpenWorld running. Agents keep going, a reply can raise a notification, and the Dock icon counts the replies that wait. Click the Dock icon to bring the city back. **Quit** (⌘Q) stops OpenWorld and its agents.
- **Same data as the command line**: chats, keys and settings live in `~/.openworld`. The app uses port 4317, and if an OpenWorld is already running there (say from `npm start`) the window shows that one.

Install newer versions the same way. For Linux or to work on the code, use the quick start below.

To build from source, run `npm ci` in the repository root and again in `desktop`. From `desktop`, run `npm run dist:win` on Windows or `npm run dist` on macOS. Installers go in `desktop/release`. Use `npm start` in `desktop` to run without packaging. `desktop/main.cjs` is the whole app: it starts the server (bundled into one file by `desktop/build.mjs`) and shows it in a window.

## Quick start

You need **Node.js 22.9 or newer**. macOS, Linux and Windows (WSL) work; a computer with a decent GPU makes the city look its best.

```bash
npx openworld-hq
```

That downloads OpenWorld, starts it and opens http://localhost:4317 in your browser. Run the same command whenever you want to play.

To work on the code instead, you also need **git**:

```bash
git clone https://github.com/Shoberman2/openWorld.git
cd openWorld
npm install      # also downloads the two character rigs and the speech recognizer (see Credits)
npm run dev
```

Open **http://localhost:5317**. (The API runs on port 4317; `npm run dev` starts both with hot reload.)

Prefer one process? `npm start` builds the client once and serves everything on http://localhost:4317. Or `node bin/openworld.js`, which builds on first run and opens your browser.

The world works straight away with no accounts at all: until you connect GitHub, the city is filled with famous open-source projects (React, Linux, VS Code, Python, Kubernetes and about 30 more) as buildings you can walk into. Then:

1. **Connect GitHub** so your repos become buildings (below).
2. **Connect an AI** in **Settings → Agents & keys** so the people inside talk back and agents can take tasks.

## Connect your AI

Open **Settings** (**K**, or **Settings** in the chat panel) → **Agents & keys**. There are two kinds of AI in OpenWorld, and you can use different providers for each:

- **Conversations**: the receptionist, the people at the desks, each project's lead, HQ and the boardroom. Any chat model works.
- **Coding agents**: the agents you hire in the Agent Lab, who edit code in an isolated copy of your repo. These run through a coding CLI.

| You have | Conversations | Coding agents |
| --- | --- | --- |
| **Claude** (Pro/Max subscription) | Install Claude Code and run `claude` once to sign in | Claude Code, same login |
| **Claude** (API key) | Paste your Anthropic key (`sk-ant-…`) | Claude Code with the same key |
| **ChatGPT** (Plus/Pro/Team) | Install Codex, run `codex login` and choose **Sign in with ChatGPT**, then pick **ChatGPT login (Codex)** as the voice of the office | Codex, same login. No API key needed |
| **OpenAI** (API key) | Paste your OpenAI key (`sk-…`) | Codex with the same key |
| **Gemini** | Paste your Gemini key (`AIza…`) | Gemini CLI: run `gemini` once, or the same key |
| **Grok** (SuperGrok / X Premium+) | Install Grok Build, run `grok login`, then pick **Grok login** as the voice of the office | Grok Build, same login. No API key needed |
| **Grok** (xAI API key) | Paste your xAI key (`xai-…`) | Grok Build with the same key |
| **Any other model** | **Any other model** card: OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, or a custom URL | OpenCode, same model |
| **A model on your computer** | **Any other model** → Ollama or LM Studio. Free, private, no key | OpenCode, same model |

Install the coding CLIs you want (each is optional):

```bash
npm i -g @anthropic-ai/claude-code   # Claude Code
npm i -g @openai/codex               # Codex (ChatGPT / OpenAI)
npm i -g @google/gemini-cli          # Gemini CLI
curl -fsSL https://x.ai/cli/install.sh | bash   # Grok Build (xAI)
npm i -g opencode-ai                 # OpenCode (any model: uses Any other model or your keys)
```

Settings shows which ones it found, whether they're signed in, and lets you pick the default for new tasks. Every "give a task" box also lets you choose per task.

### Any other model (OpenAI-compatible)

In **Settings → Agents & keys → Any other model**, pick a service, paste a key if it needs one, press **Test connection** (it lists the models the server offers and sends a one-word test), then **Save and use**.

| Service | Server URL | Key |
| --- | --- | --- |
| OpenRouter (hundreds of models, including Claude, GPT and Gemini) | `https://openrouter.ai/api/v1` | [openrouter.ai/keys](https://openrouter.ai/keys) |
| Ollama (on this computer) | `http://localhost:11434/v1` | none. Install from ollama.com, then `ollama pull llama3.2` |
| LM Studio (on this computer) | `http://localhost:1234/v1` | none. Start the server in the Developer tab |
| Groq | `https://api.groq.com/openai/v1` | console.groq.com |
| Mistral | `https://api.mistral.ai/v1` | console.mistral.ai |
| DeepSeek | `https://api.deepseek.com/v1` | platform.deepseek.com |
| xAI (Grok) | `https://api.x.ai/v1` | console.x.ai |
| Together AI | `https://api.together.xyz/v1` | api.together.ai |
| Anything else that speaks the OpenAI chat API (llama.cpp server, vLLM, LiteLLM…) | its `/v1` URL | if it needs one |

Or set it in `.env`: `OPENWORLD_LLM_BASE_URL`, `OPENWORLD_LLM_API_KEY` and `OPENWORLD_LLM_MODEL` (see [.env.example](.env.example)).

With no AI connected, the world, your repos and the buildings all still work: the people inside read from a script, and the Agent Lab waits until you add an agent.

### Where your keys go

Keys you paste are saved only in `~/.openworld/config.json` (readable by your user only), sent only to the service they belong to, never returned to the browser (Settings shows the last 4 characters) and never logged. They can only be changed from the computer running OpenWorld, not from a headset on the network. Environment variables override saved keys. More in [SECURITY.md](SECURITY.md).

## Connect GitHub

Your repos become the buildings, and agents open pull requests through your account. Any one of:

- **Sign in with GitHub** on the title screen or in **Settings → Agents & keys → GitHub**: approve OpenWorld on github.com with a short code. Nothing to copy or paste.
- **GitHub CLI**: run `gh auth login` once. OpenWorld picks it up.
- **Token in `.env`**: `GITHUB_TOKEN=…`
- **Paste a token** in **Settings → Agents & keys → GitHub**.

Before you connect, and afterwards if you turn on **Settings → Agents & keys → Show famous open-source projects**, the city also holds well-known public projects. You can go in, ask reception about the project and talk to the people behind its recent pull requests. They are other people's work, so agents, pull requests, schedules and the boardroom stay off there, and your own repos always pick their buildings first. Their numbers and recent work come from GitHub's public API and are cached for days.

A classic token needs the **`repo`** scope (to see private repos and open pull requests). A fine-grained token needs **Contents** and **Pull requests** (read and write) and **Metadata** (read) on the repos you want. Agents never open a pull request unless you ask.

## Chat in the city

The city opens with chat closed. Choose **Chats** in the upper-right corner for the compact workspace. The expand icon opens the project list beside the conversation on larger screens. Choose **Window** to return to the compact view, or minimize to see the city.

Choose **Projects**, then **New chat** next to a project and type a task. The composer shows the destination, model and mode before you send. Use the pencil or press **Enter** from the city to open the quick bar. You can also type **@** in the small bar to pick a destination without opening the window. The desktop app uses models connected in **Settings → Agents & keys**, including Claude Code, Codex, Grok, vendor keys and local models.

- **Projects** groups chats by folder. Search by project or chat and sort by most recent activity, name or working agents first. Each project's new chat keeps its own draft while you switch.
- **History** shows past conversations across projects, even when their folders are collapsed. Search the title or a message and select a result to continue in the original thread. The desktop app keeps chats on your computer. The web demo keeps them in this tab until you close it.
- **Start in another building** by dragging a chat from Projects, History or Pinned onto a project building. Review the destination, model, access and latest request. Choose **Start chat** to send just that request in a fresh conversation. The original chat, earlier messages and unsent drafts stay in their project. Full access resets to read-only for this handoff. On a phone, drag the six dots. Click the dots or press **Option + Enter** on a focused chat to choose from a list. Finished and missing projects cannot accept drops.
- **Pinned** collects chats across folders. Use the bookmark beside a chat or **Pin chat** in its menu. Pins stay on this device.
- **Chairman** opens the master chat. If you renamed the Chairman, look for the new name.
- **Try the demo** with a one-click TypeScript, JavaScript or Python task. More examples appear below. The replies are scripted and the demo uses sample folders.

- **General** is for conversations without a project folder. Choose **+** next to the project search box to work in a folder on this computer. Coding CLIs (Claude Code, Codex, Grok) work in that folder and keep their session, so a follow-up continues the same conversation. Models connected by key talk only.
- **Access**: each chat is **Read only**, **Can edit** (edits files and runs safe commands) or **Full access** (runs anything in the project without asking).
- **Model settings**: the model's name inside the message box lists every connected model, with a filter when there are many. A model that takes them shows its own settings there: **Effort** (the levels that model really offers, read from the Claude, Codex and Grok CLIs) and **Fast** for Codex models with a priority tier. What you set is remembered per model.
- **Mode**: **Do the work** or **Plan first**. In plan mode the agent only reads, lays out the steps and stops until you say go.
- **Instructions**: open the menu at the top of the chat window (the three dots) and choose **Instructions** to write what your agents should always know or do, for every chat and for one project. They go along with every message, to any model, and a chat already under way hears the change on its next message.
- **Keep typing while it works**: a message sent while the agent is busy waits in line (up to five) and goes out when the turn before it ends. **Remove** takes it back out. **Stop** ends the turn and drops what was waiting.
- **Every chat is an agent** with an apartment and a workplace, known by the subject of its chat (what you first asked it). The agents are small smooth characters, and each one wears the colors and the mark of the company whose model it runs on, so you can tell at a glance who is working: Claude is clay with the cream spark, ChatGPT is white with the black knot, Gemini is white with the four-color star and blue hands and feet, Grok is black with its white mark, a local model is white with black arms and legs, the Ollama llama and its ears, and anything else is a plain steel character with no mark. The small square beside a chat's title, on its tag and in the chat, is the same company's app icon. Send a message and the agent reads it on a card outside its door, trots to its little open car at the curb, drives to the project's building along the real streets, parks and walks in to take a desk. They wave when you walk up, nod to each other in passing and cheer when the work is done. About one agent in three keeps no car: a yellow cab comes up the road, the agent waves it down, rides beside the driver and is set down at the building, and the cab drives on. The windows of the building come on when it walks in. It waits at the desk for a couple of minutes after it answers, then goes home to sleep, the lights go out and the doors lock.
- **See it for yourself**: choose **Watch in the city** on a chat to follow its agent, press **V** for the city map, or walk to the building in first person. The sign over the door says who is in, or that it is locked. Inside, the agent sits at a desk and types, with its task over its head; press **E** beside it to open its chat. Following an agent from the map rides along just behind it, close enough to see its face, and lifts back to its building when it walks in.
- **Run a building from the map**: pick a project's building on the city map and it opens in the chat window, top right, with the agents in it and what each one is doing right now. Pick an agent to follow it, then **Open chat** to tell it what to do next. With nobody there yet, **New chat** sends a new agent on its way.
- **Every project has a mark**: its logo, or its initials on a color of its own. The same mark and color are on its tag on the city map, on the small map and in the list of projects, and the roof of its building is banded and tinted in that color. A building reads as that project from above, with or without a logo.
- **Quick bar** opens from the pencil and shows active projects under the message box. One line per project: its mark, its name, and at the right end what is going on in its building ("Thinking", "2 working", "Waiting for you", "Finished"). Point at a line and its building's tag steps forward on the map. Choose a project to bring its building into view and open it in place: its agents, **New chat**, **Drop in** and **Finish project**. Choose an agent to follow it through the city, with **Open chat** and **Meet** under it (its chat opens beside the map, which stays up); choose it again to stop. Choosing a building that is not one of your projects shows it there too, with **Drop in**. On a phone the window shows a project only once you pick one.
- **Finish a project**: **Finish project** under it in the chat window stops whoever is still working there and sends everyone home. Its tag and its line in the list say Finished, and its chats are kept. **Reopen project**, or any new message to it, opens it again. General stays open.
- **The chat reads like the map**: each project wears its mark, and each chat is one line with its agent's face, what you asked, and at the end what is going on ("Editing src/app.ts · 4m", "Replied", "Hit a problem"). The window is only as tall as what is in it. The message box holds its own settings (project, model, mode, access) as quiet words beside **Send**.
- **The Chairman** has his own conversation in General. Select him before sending from the bar. With every message he is told what each of your other chats is doing, so you can ask him "what is everyone working on?". **Make this the Chairman's chat** in any chat's menu hands the bar to that chat, and **Start over with the Chairman** begins a fresh one.
- **Visit him**: the Chairman keeps a desk in the General building, which is always open and lit. **Visit**, at the top of his chat, in his chat's menu or under General in the list of projects, puts you in front of it: a paneled boardroom lit by candles, a mahogany desk with his title in brass, and him in a buttoned leather chair. Walk up and press **E** to speak to him. Agents working on General chats sit at the board table.
- **Projects fold**: every project is a heading with its chats under it. Fold one shut and its heading says what is going on inside ("2 working", "1 new"). Which ones are folded is remembered.
- **A window you arrange**: drag the top of the chat window, or the bar itself, anywhere on the screen, and drag the window's bottom corner to size it. The line at the top minimizes it back to the bar. The arrows fill the screen, with the list of chats down the side and the open chat beside it; a window dragged wide gets the same layout. **Esc** steps back: full screen, then the window, then the bar. Double-click the top to fill the screen. Where you left it is remembered.
- **See-through**: the window is glass, so the city keeps moving behind it. **Customize** in the menu picks **Solid**, **Glass** or **Clear**, a light or dark window, and the look of the city.
- **The chat bar is the only thing on the screen**: **Instructions**, **Customize**, **Connect a model**, **Inbox**, **Residents** (the agents who live in the city) and **Settings** are in the menu (the three dots) at the top of the list of chats. When work elsewhere waits for you, **Inbox** shows at the top of the list with the count.

Chats are saved in `~/.openworld/chat` and stay on this computer. **Settings → Display & sound** has a light or dark chat, and **Customize** in the chat's menu has the same choice next to how see-through the window is. Fill the screen to give long replies a reading column.

### Talk to the city

Press **Speak** in the chat bar (or **H**) and say what you want. You stop talking and it acts: there is nothing to press after.

- **The city does what it is told.** "Show the map", "Street view", "Make it night", "Set the time to sunset", "Let it snow", "Stop the rain", "Go to Storefront", "Enter Mobile App", "Go outside", "Visit the Chairman", "Open settings", "Show the agents", "Pixel mode", "Dark mode", "Mute", "Fly the plane". "What can I say?" lists more.
- **Everything else is for the Chairman.** A sentence that is not a command goes to him as you said it, and his answer is read aloud when sound is on. With a chat open, the **Speak** under its message box talks to that chat instead.
- **Work for one project** starts a chat there: "Ask Storefront to fix the checkout page".
- **Keep listening** (Settings → Display & sound → Voice) leaves the microphone on until you press the button again or say "Stop listening". Commands still work as they are; to reach the Chairman, start with his name ("Chairman, what is everyone working on?"), so that a room full of other voices does not end up in a chat. **Spoken replies**, in the same place, turns the reading aloud off.
- **Sound is off until you turn it on.** The city's sound, the chime when an agent needs you and the spoken replies all stay silent until you switch **Sound** on in **Settings → Display & sound**. That switch is the only way to turn it on. Once it is on, "Mute" turns it off again and "Volume up" or "Volume down" changes how loud it is; "Unmute" answers that sound is turned on in Settings.
- **Your voice stays on your computer.** It is turned into words here, by Whisper running in the app through Transformers.js: on the graphics card where there is one (about half a second a sentence), on the processor where there is not. The first press downloads the speech model once (about 136 MB, or 41 MB without a graphics card) from Hugging Face. Nothing you say is sent anywhere; only the words you meant for a model go to that model, like anything you type. On a Mac, the first press asks for the microphone.

### The city as a map

A city opens on the map with the whole downtown in view: far enough up to see every project at once, close enough to watch the streets, the cranes and the windows. It is made to be left on a screen. The view centers on your projects and takes in the homes your agents walk from, so a commute stays in the picture from door to door (it centers on you, the black **You** tag, when nobody lives here yet). The map is seen through a long lens, like a model city on a table: the streets stay in view between the towers, and New York, San Francisco and Tokyo open at a steeper angle so their streets show too. From far up the agents are drawn larger than life, each standing on a ring in its own color, and come down to life size as the camera comes down to them. At dusk and at night the map keeps a clear blue hour, so the city keeps its shapes and colors under its lamps; down in the street the night stays the night.

- **The lights tell you who is working.** The building of a project of yours is dark while nobody is in. When an agent starts on it, the windows come on, more of them the more agents are at work, by day as well as at night. Seen from above, the rest of the city turns its own lights down so the offices at work stand out. A building with work in it also carries a white tag with a green dot and the number working, or for your chats what its agent is doing right now (who is on the way, the file being read, a reply that waits for you); the other projects are named in plain text so the buildings stay in view. A tag with the agent's face follows each agent on the move, even behind a tower, and a line of dashes in its color runs along the streets it is about to take.
- **Leave it alone and it turns.** After a few seconds without a touch the view circles the city slowly, about eight minutes a turn. Moving the pointer over the map, picking a place or following a resident holds it still; it stays still if your computer is set to reduce motion.
- **Leave it alone and it visits your agents.** From the whole-city view, after about twelve seconds with nothing pressed, typed, scrolled or pointed at anywhere in the window, the camera glides down beside an agent who is out on the street, rides along for about fifteen seconds, rises back to the city and goes on to the next one. Anything you do stops it where it is, and it carries on when the window has been left alone again. It does not start from a view you zoomed in on, or when your computer is set to reduce motion.
- **Click an agent**, on its figure or on its tag, to ride along with it down in the street. Scroll out to come back up.
- **Time and weather** appear when you select the city name at the top left. The gear beside it opens **Settings**. New users start with daylight that brightens as more agents work, then eases into dusk when the city rests. Choose **My clock** or **24-minute day** in **Settings → Display & sound → City Activity**. The clock menu also offers morning, midday, evening and night.
- **Live weather** follows the map location. Manual conditions reset on a city switch unless you turn on **Keep weather across cities**. Default City uses the island's coordinates. The map credits are on the title screen and in **Settings → Location**.
- **Agent updates** show one short sentence drawn from the task title. The bubble follows the agent to the office. The minimap stays in the bottom-right corner while you watch the city. Select a visible agent to follow it. City Activity also lets you hide bubbles, turn off idle tours and change the map angle.
- **Drag** to move the map, **scroll** or pinch to zoom toward the pointer, and drag with the right button (or hold **Shift**) to turn and tilt. **WASD** pans too. Zoom all the way out to see the whole city; the view stops below the clouds, so the city is never hidden behind them. The map has an edge: in Default City it stops at the island's shore, in New York it takes in Manhattan from the Battery to the top of Central Park and from the Hudson to the East River, and in San Francisco and Tokyo it stops about 900 meters around where you started, so you cannot pan or zoom away from the city into empty map. The city streams in as you move across it. On foot or in the air, Default City ends a little way out to sea and tells you so; the map (**M**) still takes you anywhere else.
- **Click a place**: a building opens in the chat window (in the web preview, which has no agents, it gets a small card), and a street or the water gets a small card. Both offer **Drop in**, which dives to the street and stands you there in first person. A double click drops in at once.
- **V** goes back to where you stand, and **V** again brings the map back. On the street, **B** switches between first and third person. **Settings → Display & sound → A city opens on** picks the map or the street, and `?view=map` or `?view=street` in the URL picks it for one visit.

### Leave it open

OpenWorld is made to sit open while you work somewhere else. The tab's title shows what is going on, for example `(1) Reply: Fix the login test · 3 working · OpenWorld`. **Settings → Display & sound → Reply notifications** adds a desktop notification when a reply lands while OpenWorld is not the window in front; clicking it opens that chat. While another window has the keyboard the city is drawn at 30 frames a second to save power, and when you come back to a hidden tab the agents are where the time away took them. A reply that lands while OpenWorld is in the background stays new until you are back in front of it, even when its chat is the one open. In the [Mac app](#download-the-app), closing the window leaves all of this running and the Dock icon counts the replies that wait.

## What's in the world

**Four cities to start in.** The title screen offers **Default City**, **New York City**, **San Francisco** and **Tokyo**. Default City is an island city made for OpenWorld (about two kilometers across: towers set apart downtown with squares and gardens between them, a city hall, a library and a museum, a central park, blocks of apartments, neighborhoods of houses in gardens, a beach; about a thousand buildings) that needs no map download, so it loads in seconds. New York starts in Times Square, San Francisco in the Financial District and Tokyo at the Shibuya scramble crossing, all three from the real map. Once you are in the world, the map (**M**) still takes you anywhere on Earth: nothing is pre-downloaded, the world streams around you as map tiles.

**Four looks, one 3D city.** **Realistic** is the default for new users. It uses mapped footprints and heights where available, with generated architectural details. **Toy** uses soft ink lines and selective focus for a miniature city. **Animated** draws the same city like an animated film, with ink lines and flat, bright color. **Pixel** draws it as chunky pixels with dark outlines and a short dithered color ramp. **Settings → Display & sound → Look** (or **Customize** in the chat window) switches between them, and `?look=toy`, `?look=smooth`, `?look=animated` or `?look=pixel` in the URL picks one for a visit.

- **Map and terrain**: real building footprints and heights, roads, bridges, water, parks and land use from OpenMapTiles; real elevation from Mapterhorn / Copernicus; Sentinel-2 satellite imagery on the far horizon, so you can fly up and see the coast 20 km away.
- **Streets**: regional building styles (Manhattan brick, limestone and cast iron; Paris sandstone and zinc; Amsterdam gables; Tokyo tile and glass), shopfronts with awnings and canopies, street signs and traffic lights at named corners, subway entrances, newsstands, hydrants and bus shelters, lit windows at night.
- **Landmarks**: hand-built models for places people check first, such as Times Square's screens, the Fifth Avenue glass cube, the Plaza, Rockefeller Center, the Flatiron, Grand Central, the Washington Square Arch, the Arc de Triomphe, the Louvre Pyramid, Notre-Dame, the Colosseum, the Burj Khalifa and the Sydney Opera House.
- **Life**: people of every kind on the sidewalks, cars and taxis driving on the correct side of the road and stopping at the lights, cyclists, container ships at sea.
- **Go inside anything**: walk up to any building and press **E**. It gets an interior that fits its real footprint and what it is: an Apple-style store with long wooden tables, a coffee shop, fast food, a pharmacy, a grocery, a deli, a bank, a clothing store, a bookshop, a bar or restaurant, a hotel lobby, offices, apartments, a church, a mall or a warehouse. Lifts only where real buildings have them, with a roof terrace on offices and towers.
- **Weather and time**: live weather where you are (Open-Meteo): rain with wet, reflective streets, snow, fog, storms, auroras up north. **L** runs a time-lapse.
- **Getting around**: walk and run; hold **Space** in the air to light the rocket shoes, **Shift** for the afterburner, **C** to cut them. Vehicles on **1–8**: on foot, skateboard, bike, jeep, prop plane, kayak, motorboat and a space shuttle. **Q** opens a wingsuit in the air. **O** is autopilot to your waypoint (New York to London in about five minutes).
- **The map** (**M**): search the world, drop anywhere, set a waypoint, or zoom out to a live globe with real clouds and storms.
- **Photo mode** (**F**): free camera, depth of field, time of day; **Space** saves the picture to `~/.openworld/photos`.
- **Record a clip** (**R** in photo mode or at one of your buildings' doors): a 10 second orbit or flyover of the building, wide or tall, with the repo's name and numbers on it, saved to `~/.openworld/clips`. **Replay history** shows the building going up commit by commit from the repo's real history. A building with open pull requests has a crane on its roof.
- **Light and reflections**: after rain the streets mirror the city (lit windows, headlights, the people walking by); glass towers reflect the buildings across the avenue, water reflects the shore, and polished lobby floors reflect the room. After dark every street lamp and headlight really lights the street, walls, cars and people around it. Clouds are a real layer you can fly up through, lit by the sun and thickening with the weather; on a day of broken cloud their shadows drift across the city and the sun's beams come down through the gaps. The camera's exposure adjusts as you walk from a shaded street into the sun.
- **Quality**: Settings → Display offers Auto, Ultra, High and Performance. Ultra renders at up to 4K internally with sharper shadows and a wider detailed city. To hold 60 fps the game first draws the scene with fewer pixels and rebuilds a full-resolution picture from the last several frames (temporal upscaling; `?taa=0` turns it off), and only then lowers the output resolution. Add `?q=low` to the URL on a slow GPU.

## Your projects

Every repository you own becomes a building where you start: big, active projects take the tallest towers with their logo on the crown, small experiments are storefronts. Building size comes from commits, PRs, repo size, a live homepage and recency.

Inside each building:

- **Reception**: a receptionist who knows the project (README, stats, recent work) and points you around.
- **Work floor**: one desk per past PR (or commit). The person at the desk is whoever made the change: you, a teammate, or an AI agent. Press **E** and they explain the change in their own words, with the real diff as context, then answer follow-up questions.
- **Agent Lab**: hire an agent. Type a task and a real coding agent starts working in an isolated git worktree of the repo. It takes a desk in a suit, its monitor shows live progress, and you can watch the diff grow, stop it, or open a pull request when it's done. While a task runs, busy agents get up, walk over to each other and talk through what they're doing.
- **Boardroom**: put a decision to the board (Chair, CTO, Head of Product, Design Lead, Growth). They debate, take positions and record a resolution with next steps.

### See your SSHCode agents in OpenWorld

Enter a real place in your local OpenWorld. Press **V** to watch the city from above. Drag or use WASD to pan, scroll to zoom, and drag with the right button to orbit. Choose **Residents** in the chat panel and select a resident to follow them, see their work details, or meet them at street level in first person. Press **E** near an agent, an apartment entrance, or a project door to interact.

An agent gets an assignment when its run starts. It can walk or drive along the mapped streets, enter its office, and wait there if the run needs input. When work ends, it heads back to its apartment. Off-duty agents alternate between resting and short neighborhood walks. Select a sleeping resident on the city map and choose **Start a walk** to follow one on demand. These movements visualize run events at the game's pace. Jobs keep running in their own apps while the city animates them.

On a Mac running SSHCode, choose **SSHCode activity** in the city directory to see live and recent runs for a project. Choose **Watch arrival** on a run to replay the walk to that building. You can see SSHCode residents at available desks in a connected project's Agent Lab too.

OpenWorld reads the local SSHCode activity database in read-only mode. It groups SSHCode workspace projects automatically and can infer a project from a single Git checkout in a scratch workspace. Other scratch work goes to **Open Work**. To assign specific scratch threads, add a JSON object mapping SSHCode thread IDs to project names in `~/.openworld/sshcode-projects.json`. For a custom database path, set `OPENWORLD_SSHCODE_DB`. The feed is local, and respects the existing setting to hide private projects.

### Run your agents through the city

Open **Agent control** on the title screen to work without loading the 3D world, or choose **Inbox** in the chat panel. The inbox shows requests from SSHCode and OpenWorld. Search by thread or project, read recent messages, send a follow-up, answer a question, respond to a visible approval, stop a run, or delegate a task. **New task** starts a real SSHCode thread using a recent local model and the approval-required runtime. Use the project checkout or start in a new worktree. You can also open the exact thread in SSHCode.

**Auto camera** cuts between meaningful events, and the **Timeline** replays the positions of residents recorded during the last three minutes of this visit. Rewinding the city leaves live tasks running. Agents working on the same project, or connected by a recorded delegation, can meet in office meeting rooms and at cafés or park paths available on the map. These meetups visualize shared work and leave the actual discussion in the thread.

The local control bridge uses the host's SSHCode CLI and requests a short-lived session scoped to reading and operating agent runs. OpenWorld retains that session in memory and releases it on shutdown. The city can read a custom database through `OPENWORLD_SSHCODE_DB`; actions also require the running local SSHCode server for that database.

### The web demo

`npm run build:web` builds a public, read-only version for Vercel (every push to `main` deploys it, through `vercel.json`; or by hand with `vercel deploy --prebuilt --prod`): the real planet and the city of famous open-source projects, with no GitHub, agents, keys or saved data on the server (`server/demo.ts`). `npm run demo` runs the same thing locally on port 4400. No model can be connected to a web page, so the chat there runs on scripted replies, inside the page (`client/src/chat/demoBackend.ts` plays them, `demoScript.ts` holds the words): sample chats to ask with one tap, each reply marked as scripted, whose agents walk to sample projects in the city, with the download beside them. What a visitor does there is kept for the browser tab only. **Speak** works there too: for the city itself (the view, the time, the weather, the look, a project to go to), and anything else goes to the Chairman, who answers from the same script. Set `OPENWORLD_SHOWCASE_TOKEN` (a GitHub token with no scopes) on the host so the showcase's live numbers don't hit GitHub's 60-requests-an-hour limit.

### Straight to the boardroom

From inside any of your repos, `node /path/to/openWorld/bin/boardroom.mjs "Should we ship this week?"` starts the game if it isn't running and opens it at the head of that project's board table, with the question typed in. The link it opens works on its own too: `http://localhost:4317/?repo=my-api&room=boardroom&ask=…` (leave out `room` to land in the lobby). In Claude Code, save the same line as a `/boardroom` command.

### Teleport

The **Teleport** button in the bottom-right corner (or **M**) opens the map with your buildings and home marked. Click one and you land inside it, from anywhere, including from inside another building.

## Teammates

People on the same team see each other in the world: every teammate is a robot in their own suit color, with a name tag that says what they're on. There is no OpenWorld server in the middle. One of you runs a small **team relay** that passes presence and chat, and everyone joins it with an invite.

**Start a team.** Either:

- **Host it from the game**: **Settings → Team → Host a team**. The relay runs inside your OpenWorld on port 4319 for as long as it's open. Teammates must be able to reach your computer: the same Wi-Fi, [Tailscale](https://tailscale.com), or a forwarded port.
- **Run it on its own**: `npm run team-relay` on any machine that stays up (a small VPS, a box on your Tailscale network). It prints an invite. Good for a team that's spread out.

**Join.** Copy the invite (it looks like `ws://host:4319/#code`), send it to a teammate, and they paste it into **Settings → Team → Join a team**. The invite holds the relay's address and the team code. Anyone with it can join, so send it like a password. OpenWorld reconnects on its own after a restart or a dropped connection.

Once you're together:

- **In the world**: teammates walk, run, fly, drive and wave where they really are on Earth. Walk into the same project's building and you see each other inside. Wave with **G**.
- **Messages**: a message from a teammate shows as a note on screen and a speech bubble over their robot. The list of teammates, the box to write to the team and **Call everyone here** were on the phone, which has been removed, so they are not available at the moment.
- **Map**: teammates are on the minimap and the map (**M**); click one to teleport to them.

**What teammates see about you**, each with its own switch in **Settings → Team**:

- **Where I am**: your robot, the name of the place, and teleport to you. Off: you're on the roster and in chat only.
- **What I'm working on**: the project whose building you're in, your running agents there (name, task, status), and, when this computer has a clone of that repo (it looks in `~/code`, `~/src`, `~/Projects`, your home folder and a few more, or the folders in `OPENWORLD_CODE_DIRS`), its current branch and the file you changed last.
- **Share details of private projects**: a private repo's name never leaves your computer. Teammates get a scrambled id that only matches if they have the same repo; everyone else sees "A private project". With this switch on, its branch, file and agent tasks are shared too. It is always off while **Hide private repos** is on.

The relay never sees your GitHub token, your AI keys, your code or your agents, and the browser never talks to it: your own OpenWorld holds the one connection. The relay speaks plain `ws://`, so across the open internet put it behind Tailscale or a TLS proxy (`wss://` invites work). Up to 16 people per team. In the four classic cities there are no real coordinates, so teammates there get the roster and chat, and meet inside project buildings. More in [SECURITY.md](SECURITY.md).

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
| **E** | Enter a building, talk to someone, use a kiosk |
| **Enter** or **/** | Chat with any model, see your agents |
| Option / Alt (hold) | Free the cursor while looking around |
| **M** | Map, and teleport to your buildings |
| Tab | City directory: waypoint or fast travel to any project |
| K | Settings (rebind any key there) |
| H | Speak: say what the city should do, or ask the Chairman |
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
2. Put the Quest on the same Wi-Fi and open that full address, including `?key=…`. The key keeps other people on the network out, since the server drives agents with your GitHub token. It's remembered after the first time.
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
| B, or right trigger | Use / enter / talk; B closes a panel |
| X | Wrist phone |
| Y | Next vehicle |

The wrist phone on your left hand has every thread, with canned replies, the agent roster with Stop buttons, vehicles and VR settings. To stay smooth, VR streams a smaller area and skips some effects. `?vr=0` in the URL turns VR off.

## Configuration

Everything is optional. Copy [.env.example](.env.example) to `.env`; the `npm` scripts load it automatically.

| Variable | What it does |
| --- | --- |
| `GITHUB_TOKEN` | GitHub access (or use `gh auth login`) |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` / `CODEX_API_KEY`, `GEMINI_API_KEY` / `GOOGLE_API_KEY`, `XAI_API_KEY` | AI keys (or paste them in Settings) |
| `OPENWORLD_LLM_BASE_URL`, `OPENWORLD_LLM_API_KEY`, `OPENWORLD_LLM_MODEL` | Any OpenAI-compatible server for conversations |
| `OPENWORLD_MODEL` | Force the chat model by name |
| `PORT` / `HTTPS_PORT` | Server ports (default 4317 / 4318) |
| `OPENWORLD_HTTPS=1` | Also serve over HTTPS on the LAN (VR) |
| `OPENWORLD_GITHUB_CLIENT_ID` | Your own GitHub OAuth app (device flow on) for Sign in with GitHub, instead of OpenWorld's |
| `OPENWORLD_HOME` | Where OpenWorld keeps its data (default `~/.openworld`) |
| `OPENWORLD_TILE_CACHE_MB` | Map tile cache size (default 3000) |
| `OPENWORLD_CODE_DIRS` | Folders to look in for local clones of your repos (separated like `PATH`), for the branch and file teammates see |
| `OPENWORLD_PUBLIC_ONLY=1` | Leave private repos out of the world (also in Settings → Agents & keys → Hide private repos), for streaming and recording |
| `OPENWORLD_FAKE_AGENTS=1`, `OPENWORLD_FAKE_CHAT=1`, `OPENWORLD_DRY_PR=1`, `OPENWORLD_DRY_GITHUB=1` | Testing: scripted agents, scripted chat replies, no real PRs, no GitHub writes |

OpenWorld keeps its state in `~/.openworld/`: settings and keys, the map tile cache, agent worktrees, boardroom minutes, photos and a local event log. Delete the folder to start over. Nothing is sent anywhere except the map, terrain and weather requests, GitHub, and the AI services you connect. If you join a team, what you chose to share and your chat also go to that team's relay.

## Troubleshooting

- **"Nothing is answering at http://localhost:11434"**: start Ollama (`ollama serve`) and pull a model (`ollama pull llama3.2`). For LM Studio, start its server in the Developer tab.
- **"The server rejected that key"**: copy the key again; make sure it belongs to the service you picked.
- **A coding agent shows "Not installed" or "Update needed"**: run the install command Settings shows, then reopen Settings.
- **No buildings for my repos**: connect GitHub (see above), then reload.
- **The city is slow**: choose **High** or **Performance** in Settings → Display, or add `?q=low` to the URL.
- **Port already in use**: something else is on 4317 or 5317. Stop it, or set `PORT`.
- **Can't click the chat or a panel**: while the mouse steers the camera, hold **Option/Alt** first, or press **Enter** for the chat.
- **The Mac app won't open ("Apple could not verify")**: see [Download the app](#download-the-app). If it opens to an error, the server's last lines are in `~/Library/Logs/OpenWorld/server.log`.

## How it's built

- `client/`: Three.js + Vite + TypeScript.
  - `src/earth/`: the streaming world. `frame.ts` (local meters ↔ lat/lon ↔ tiles), `worker.ts` + `build/` (vector tiles and terrain to meshes off the main thread), `chunks.ts` (what to load at which detail), `far.ts` (satellite horizon), `traffic.ts` + `crowd.ts` (cars and people), `landmarks/` (hand-built landmarks, signs, Times Square), `sites.ts` (project HQs), `style.ts` (materials).
  - `src/robot.ts` (the player), `player.ts` (movement, rocket shoes, collisions), `characters.ts` (people indoors and agents), `engine.ts` + `sky.ts` (rendering, quality tiers, sky and light).
  - `src/atmosphere.ts` + `src/post/`: the post chain. The scene is drawn once into a multisampled HDR target; `reflect.ts` (screen-space reflections, driven by a mask materials write into the alpha channel), `lights.ts` (hundreds of lamps and headlights as one deferred pass), `clouds.ts` (ray-marched volumetric clouds), `exposure.ts` (eye adaptation), `bloom.ts` and `final.ts` (tone mapping and grade) add the rest. Low quality and VR skip it and use simpler stand-ins.
  - `src/interior.ts` (project HQs) and `src/rooms/` (interiors for any building, `stores.ts` for shops).
  - `src/ui/`: HUD, minimap and world map, settings, panels. `src/chat/`: the chat bar and window. `src/city/`: the city map, its camera and the agents who live there. `src/landing/`: the title screen and the cities it offers. `src/xr/`: VR.
- `server/`: Express + WebSocket. Map tiles proxied and cached (`tiles.ts`), place search (`geo.ts`), GitHub (`github.ts`), conversations through your chosen provider (`llm.ts`), agent runs in git worktrees (`agents.ts`, one adapter per coding CLI in `providers/`, plus `providers/compat.ts` for OpenAI-compatible servers), HQ (`office.ts`), the boardroom (`boardroom.ts`), HTTPS for headsets (`https.ts`).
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
