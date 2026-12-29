# OpenWorld HQ

Your GitHub, as a living New York City. Start anywhere in the five boroughs, walk the real streets, or fly over the city: it is built from the city's own records and OpenStreetMap, with real terrain, landmarks, traffic, weather and people. Every repository you own becomes a building. Walk in and each desk shows one of your recent changes. Your AI coding sessions on this computer (Claude Code, Codex, Cursor, Copilot, Gemini CLI, Antigravity, OpenCode, Grok Build, Local IDE, T3 Code and many other agents in a terminal) show up there as agents, with a button that takes you back to each session.

OpenWorld also has one [operator](#talk-to-the-operator) for all your sessions: the round face in the corner. It can tell you what is going on, open a session, pass on a message, start a new session or stop one, using each app's own official way. Plain rules answer most requests on this computer; only what they do not understand goes to an AI app you are already signed in to, with no AI key needed. OpenWorld never answers an approval or a question of an agent for you, and never types into a session that is at work, waits or hit a problem.

You play a robot with a white shell head and a visor face, in a navy suit and rocket shoes.

[Try the web demo](https://openworld-phi.vercel.app) with sample agents or [download OpenWorld 1.1.5](#download-the-app) for Mac or Windows to follow your own work.

On the street or inside a building, press **Back to map** at the top left or use **Esc**. If a panel is open, Esc closes it first. Hold **Alt** to free the mouse without leaving the street.

Free and open source under the [MIT License](LICENSE). Everything runs on your own computer, with your own GitHub account.

- [Download the app](#download-the-app): OpenWorld for Windows and Mac, in a window of its own
- [Quick start](#quick-start)
- [See your agents](#see-your-agents): which apps show up, and what OpenWorld does with them
- [Connect GitHub](#connect-github)
- [Follow your agents](#follow-your-agents): see who is working and the way back to the original session
- [Talk to the operator](#talk-to-the-operator): check in, pass on messages, start and stop sessions
- [Beside Operations](#beside-operations)
- [What's in the world](#whats-in-the-world)
- [Teammates](#teammates): see your team in the world and jump to each other
- [Controls](#controls)
- [VR on Quest](#vr-on-quest)
- [Configuration](#configuration) · [Troubleshooting](#troubleshooting) · [How it's built](#how-its-built) · [Credits](#credits)

## Download the app

OpenWorld for Windows and Mac includes the city and its server, in a window of its own. You don't need Node.js or a terminal.

- **Windows x64** · Download the [Windows installer](https://github.com/Shoberman2/openWorld/releases/download/windows-v1.1.5/OpenWorld-1.1.5-windows-x64-setup.exe) on an Intel or AMD PC. Run Setup and open OpenWorld from Start. This build is unsigned and Windows may show an unknown publisher warning. Compare the SHA-256 with the [release notes](https://github.com/Shoberman2/openWorld/releases/tag/windows-v1.1.5). Minimize the window to keep it open. Closing it quits OpenWorld.
- **Mac** · From the [latest release](https://github.com/Shoberman2/openWorld/releases/latest), take `OpenWorld-…-mac-arm64.dmg` for a Mac with Apple silicon or `OpenWorld-…-mac-x64.dmg` for an Intel Mac (macOS 13 or newer). Open it and drag **OpenWorld** to **Applications**.
- **First launch on Mac**: this build is not notarized by Apple yet, so macOS says it can't check the app. Open **System Settings → Privacy & Security**, find the line about OpenWorld and choose **Open Anyway**. Or run `xattr -dr com.apple.quarantine /Applications/OpenWorld.app` in Terminal. Either one is needed once.
- **Leave it open on Mac**: closing the window leaves OpenWorld running. Click the Dock icon to bring the city back. **Quit** (⌘Q) stops OpenWorld. Your sessions in other apps go on either way.
- **Two copies on one Mac**: only one OpenWorld can be open at a time. When you open a newer one while an older one is still running, it says which one that is and where it lies, and offers to quit it for you. Before, you got the window of the old one. (On Windows and Linux the app shows the OpenWorld that already runs on that computer, whichever version it is.)
- **Same data as the command line**: keys, settings and saved data live in `~/.openworld`. The app uses port 4317, and if this version (or a newer one) is already running there, say from `npm start`, the window shows that one.

Install newer versions the same way. For Linux or to work on the code, use the quick start below.

To build from source, run `npm ci` in the repository root and again in `desktop`. From `desktop`, run `npm run dist:win` on Windows or `npm run dist` on macOS. Installers go in `desktop/release`. Use `npm start` in `desktop` to run without packaging. `desktop/main.cjs` is the whole app: it starts the server (bundled into one file by `desktop/build.mjs`) and shows it in a window.

## Quick start

Use the source instructions below. The `openworld-hq` package is unavailable on npm. The packaging scripts in this repository let maintainers build and test an archive locally.

To run from source on macOS, Linux or Windows with WSL, install **Git** and **Node.js 22.9 or newer**. A computer with a decent GPU makes the city look its best.

```bash
git clone https://github.com/Shoberman2/openWorld.git
cd openWorld
npm ci           # also downloads the character rig and the speech recognizer (see Credits)
npm run city     # fetch and verify the city data used by the desktop app
npm run dev
```

The [city archive](https://github.com/Shoberman2/openWorld/releases/tag/nyc-1.1.5) is about 179 MB. Use `npm run city -- /path/to/archive.tar.gz` for an offline copy. The download script verifies its SHA-256 before extracting it with `tar`. Without it, development uses a less detailed online map. [Data sources](tools/nyc/README.md) and [licenses](NOTICE).

Open **http://localhost:5317**. (The API runs on port 4317; `npm run dev` starts both with hot reload.)

Prefer one process? `npm start` builds the client once and serves everything on http://localhost:4317. Or `node bin/openworld.js`, which builds on first run and opens your browser.

The world works straight away with no accounts at all: until you connect GitHub, the city is filled with famous open-source projects (React, Linux, VS Code, Python, Kubernetes and about 30 more) as buildings you can walk into. Then:

1. **Connect GitHub** so your repos become buildings (below).
2. **Work in your own app** as you do now. Supported coding agents on this computer show up by themselves (see [See your agents](#see-your-agents)).

## See your agents

OpenWorld finds your coding sessions on this computer by itself, with nothing to install or connect.

| App | The way back | The operator can |
| --- | --- | --- |
| **Local IDE**, **T3 Code** (0.1.0 or later) | A link to the exact thread | Send, start and stop |
| **Claude Code**, **Codex** | The window it is open in. A closed one goes on in your terminal | Send and start. Stop: Codex in a terminal, Claude Code in the background |
| **Claude desktop** (its Code tab), **Codex desktop** (that app is now called ChatGPT) | A link to the exact session | Send. A new one starts as Claude Code or Codex |
| **Grok Build**, **Copilot CLI**, **Gemini CLI**, **Antigravity CLI** | The window it is open in. A closed one goes on in your terminal | Send and start. Stop what it started itself |
| **Cursor CLI** | The window it is open in. A closed one goes on in your terminal | Send |
| **OpenCode** | In a terminal: its window. In its desktop app (2.4.4 or later): a link | Send, start and, on a Mac, stop (OpenCode 2) |
| **Cursor**, **Antigravity IDE** | A link to the exact agent or conversation | Open it |
| **Copilot in VS Code** | Opens that chat in VS Code | Open it |
| **Antigravity app**, **Zed** (its agent), **Grok Bot** (while it works on this computer) | Brings the app to the front | Open it |
| **Kimi Code** | The window it is open in. A closed one goes on in your terminal | Send and start. Stop what it started itself |
| **Goose**, **Qwen Code** | The window it is open in. A closed one goes on in your terminal | Send to a closed one, and start. Stop what it started itself |
| **Cline** | The window it is open in. A closed one goes on in your terminal | Start. Stop what it started itself |
| **Kiro**, **Droid**, **Crush** | The window it is open in. A closed one goes on in your terminal | Open it |

The operator can tell you about all of them. In your terminal means a new window in the session's folder on a Mac, and a command to copy on the other systems.

About 30 more are found while they run in a terminal, with their project, their window and whether they are at work: Amp, Aider, Amazon Q, Kilo Code CLI, Mistral Vibe, Auggie, OpenHands, Pi, Oh My Pi, Plandex, gptme, Warp Oz, Devin CLI, Trae Agent, Codebuff, Freebuff, Continue, Junie CLI, Rovo Dev, Forge, MiMo Code, Letta Code, Hermes Agent, Nanocoder, iFlow CLI, Every Code, Qoder CLI, CodeBuddy Code, Command Code, Deep Agents Code and Codewhale.

See [Follow your agents](#follow-your-agents) for how the buttons back to a session work, [Talk to the operator](#talk-to-the-operator) for what the operator can and cannot do, and [What is read, app by app](#what-is-read-app-by-app) for limits and how each app was tried.

**Settings** (**K**, or the gear at the top left) → **Connections** lists every app it found here, what goes on in each, and the AI app that the operator asks.

### Keys from earlier versions

Earlier versions ran agents and a chat of their own, and could save AI keys. This version uses none of them. A key that was saved stays in `~/.openworld/config.json` (readable by your user only) until you remove it in **Settings → Connections**, which shows its last 4 characters and never the key itself. It can be removed there also when your environment has a key for the same app: that one is shown by itself and never changed. Keys can only be removed from the computer running OpenWorld. More in [SECURITY.md](SECURITY.md).

## Connect GitHub

Your repos become the buildings. OpenWorld reads them and changes nothing on GitHub. Any one of:

- **Sign in with GitHub** in **Settings → Connections**: approve OpenWorld on github.com with a short code. Nothing to copy or paste.
- **GitHub CLI**: run `gh auth login` once. OpenWorld picks it up.
- **Token in `.env`**: `GITHUB_TOKEN=…`
- **Paste a token** in **Settings → Connections**.

Before you connect, and afterwards if you turn on **Famous projects next to yours** there, the city also holds well-known public projects. You can go in, read about the project at reception and see its recent pull requests at the desks. Your own repos always pick their buildings first. Their numbers and recent work come from GitHub's public API and are cached for days.

A classic token needs the **`repo`** scope to see private repos. A fine-grained token can be read-only: **Contents**, **Pull requests**, **Issues**, **Actions**, **Commit statuses** and **Metadata** on the repos you want.

## Follow your agents

You keep working where you started, in your own app or terminal. The city shows who is doing what and gives you a button back to the original session. You can also use [the operator](#talk-to-the-operator) to ask what is going on, pass on a message, start a session or stop one. Approvals and questions from an agent are always answered in its own app.

The city is the whole window. A card over a building says how things stand in it: how many need you, with what the first of them asks (orange), what failed (red), and what is being done (green).

- **Everybody at work is one session.** Pick one, on its figure or its speech bubble, and one line at the foot of the window says what it is about, its project, its app, the kind of step it is on ("Editing the files", "Running the tests") and how it stands: working, finished, stopped (somebody stopped it, or it was cut off in the middle), hit a problem, or needs you. What it is about is the title its app has for it, cut to one line, without web addresses, email addresses and folders; one that looks like it holds something private is left out. Messages and commands are not shown there. Two sessions with one title, or without any, also show the end of their IDs. **Esc** closes the line.
- **Press a building of yours** and it opens up right where it stands, floor by floor: Product, Engineering, Sales, Marketing, Finance, Support and Operations, with everybody who works there at a desk. Press a floor to go close to it, and somebody to see what they are on. A floor has four desks: where more are at work, a button beside **All floors** (**3 more**) lets the next ones sit down. Which floor a coding session is on is guessed from its title. **Walk in** takes you there in first person. A press beside the building, or **Esc**, closes it.
- **The way back** is the main button on that line. The server picks which one fits:
  - **Open in `<app>`**: opens a link to that exact session in Local IDE, T3 Code, Claude desktop, Codex desktop (as **Open in ChatGPT**), Cursor, Antigravity IDE, OpenCode desktop (2.4.4 or later) or Goose desktop.
  - **Go to `<terminal>`**: brings the window the session is open in to the front. In Terminal, iTerm2 and Ghostty (on Mac), tmux, WezTerm and kitty (with remote control on), that is the exact tab or pane. A tmux session that no window shows opens in a new one. In other apps (VS Code, Cursor, Warp and so on) it brings the app to the front and says so. For GitHub Copilot in VS Code, **Go to VS Code** opens that chat there; the link holds a folder path, so it stays on the server and the page never gets it.
  - **Continue in Terminal** (or **Continue in iTerm2**, whichever you use): for a closed terminal session on Mac, opens a new window in the session's folder with the app's own command to take it up again (for example `claude --resume <id>`).
  - **Copy command**: puts that same command on the clipboard. Works on every system.

Before any of these, the server looks the session up again, and does nothing if it is gone, hidden or could not be read. A session that is at work or waits for you is never opened a second time, and pressing **Continue in** twice opens one window. Where none of these leads to a session, the line says where to go back to, with its ID when it has one.

The first time on Mac, macOS asks whether OpenWorld may control Terminal, iTerm2 or Ghostty. Allow it once (or change it later in **System Settings → Privacy & Security → Automation**). On Linux, and in WSL, **Go to** works for tmux, WezTerm and kitty. Links work where the app registers them, also on Windows.

- **Picking an agent rides along** behind it, close enough to see its face, and lifts back to its building when it walks in.
- **Every session is an agent** with an apartment and a workplace. Each AI is a character of its own, so you can tell at a glance whose model is working: Claude is a small sun of clay, ChatGPT and Codex a woven ring around a dark glass, Gemini a star of many colors with its twin beside it, Grok a black planet in its ring, a model on your own computer a llama, and anything else an old computer with a prompt for a face. The small light on the chest is green at work and amber when the agent needs you. When work starts, the agent reads it on a card outside its door, trots to its little open car at the curb, drives to the project's building along the real streets, parks and walks in to take a desk. They wave when you walk up, nod to each other in passing and cheer when the work is done. About one agent in three keeps no car: a yellow cab comes up the road, the agent waves it down, rides beside the driver and is set down at the building, and the cab drives on. The windows of the building come on when it walks in. When the work is done it goes home to sleep.
- **Every project has a mark**: its logo, or its initials on a color of its own. The same mark and color are on its tag on the city map and on the small map, and a line in that color runs around the roof of its building. The building itself stays as it is in life.
- **Project folders** (**Settings → Connections**) adds a folder on this computer as a building, or takes it away again. Nothing in the folder is touched. Taken away, its record in `~/.openworld/` stays, and adding the folder again brings the same project back. **Finish project**, there or over the floors of its building, marks it finished, and **Reopen project** takes that off again. It is a label in OpenWorld and nothing more: sessions in the project go on, stay in the city and can be gone back to, and the building says so while they work. Projects marked finished in an earlier version still are.
- **The headquarters** is a tower near the middle of the city that nothing stands in front of, with the operator's face on its walls and its roof and a light in every window. The control room is in there: a white room with a round desk, the operator behind it, and one board on the wall with all your projects and how they stand. Walk up and press **E** to talk to [the operator](#talk-to-the-operator).
- **Setup** runs by itself the first time you open the operator: your first project, notifications, and what the operator is called. **Settings → General** starts it again.
- **Plan usage** (**Settings → Connections**) shows how much of your Claude, Codex and Grok plans is used.

What earlier versions saved stays in `~/.openworld`: chats, messages with project leads, schedules, agent runs and their folders. This version does not delete or change them, runs no schedule and shows no message. An agent that was still running when OpenWorld closed is listed as finished. One that had asked something is listed as waiting for a week after it began.

### The city as a map

OpenWorld opens on a start screen, with New York turning slowly behind it. **Enter the city** (or **Enter**) takes you in. **Continue where you left off** is there when you were down in the street or in a room, and **Where to** moves everything to another part of New York: pick one of the well-known places, or search for an address, a building or a neighborhood. **Settings → General → OpenWorld opens on** skips the start screen.

The city is a map first, with the whole downtown in view: far enough up to see every project at once, close enough to watch the streets, the cranes and the windows. It is made to be left on a screen. The projects that matter now have the middle of the city, with room between them for a card each: the headquarters, then your businesses in Operations, then whatever else somebody is at work in, and the well-known public projects where few of yours are. All of those are in the opening view, and everything else stands around it (it centers on you, the black **You** tag, when nobody lives here yet). The map is seen through a long lens, like a model city on a table, and from a steep angle, so the streets stay in view between the towers. From far up the agents are drawn larger than life, each standing on a ring in its own color, and come down to life size as the camera comes down to them. At dusk and at night the map keeps a clear blue hour, so the city keeps its shapes and colors under its lamps; down in the street the night stays the night.

- **The lights tell you who is working.** The building of a project of yours is dark while nobody is in. When an agent starts on it, the windows come on, more of them the more agents are at work, by day as well as at night. Seen from above, every building that is none of your projects is a quiet gray and turns its own lights down, so yours stand out. The headquarters is always lit. An agent on the move stands on a ring in its own color, with a line of dashes along the streets it is about to take, and says its name when you point at it, follow it or come near.
- **A card stays where it is.** It is there for as long as there is something to say in that building, and only its words change. It says what is asked first and what is being done, and goes on with that until it is over. Where there is no room for a whole card it is the name with a dot, and a building in the middle where nothing is going on has only its name. Any other says its name when you come near or point at it. **Settings → City → On The Map → What agents are doing** leaves only the counts.
- **Leave it alone and it sways.** After twenty seconds without a touch the view sways a little to one side and to the other, so nothing leaves the picture. It stays still if your computer is set to reduce motion.
- **Leave it alone and it visits your agents.** From the opening view, after two minutes with nothing pressed, typed, scrolled or pointed at anywhere in the window, the camera glides down beside an agent who is out on the street, rides along for about fifteen seconds, rises back to where it was, and goes on to the next one after half a minute. Anything you do stops it where it is, and it carries on when the window has been left alone again. It does not start from a view you zoomed in on or out to, or when your computer is set to reduce motion.
- **Click an agent**, on its figure or on its speech bubble, to open what it is working on and ride along with it down in the street. Close the line, or press **Esc**, and the view goes back to where it was.
- **Time and weather** appear when you select the city name at the top left. New users start with daylight that brightens as more agents work, then eases into dusk when the city rests. Choose **My clock** or **24-minute day** in **Settings → City → Time of day**. The clock menu also offers morning, midday, evening and night.
- **Live weather** is the weather of the part of New York you are in. Manual conditions reset when you move to another part of it, unless you turn on **Same weather everywhere**. The map credits are in **Settings → About**.
- **Speech bubbles** say what an agent is on when you are near: the project, the step ("Editing the files", "Running the tests") and the app. The bubble goes with the agent down the street and to its desk. One that needs you says so in orange. The title of a session, a message, a command and a file name never end up in a speech bubble. While you watch the city, the small map stays in its bottom-left corner and the operator in the bottom-right one.
- **Pinch** to zoom, on a trackpad or on the glass of a phone: what is between your fingers, or under the pointer, stays there. With a mouse, turn the wheel. The **+** and **-** keys zoom by a step.
- **Drag** to move the map, or go over a trackpad with two fingers. Drag with the right button (or hold **Shift**) to turn and tilt. **WASD** pans too. A Magic Mouse moves the map like a trackpad does, and zooms with **Command** held.
- **Zoom out as far as you like**: up through the clouds, which make way, and on to all five boroughs. A few kilometers up the view looks straight down and the 3D city turns into a flat map of the same ground, first around it and then over it, with the name of the place you started in where it is. Click the name to come back, or zoom in on it. Farthest out all of New York is in the window. Up close the view goes anywhere in the five boroughs, up to the city limits. The city streams in as you move across it, and zooming out asks for no more of it. On foot or in the air, New York ends at the city limits and tells you so; the land across the rivers is there to look at. The map (**M**) takes you anywhere in the city at once.
- **0** or **Home** brings back the view the city opened on, from any zoom, place or angle, and lets go of an agent you follow. **Esc** goes back one step: first from the building or the agent to where the view was before, then to the opening view. On the street and inside a building, **Back to map** at the top left, **Esc**, **V** or **0** takes you up to the same view. All of them stay in the part of the city you are in.
- **To move everything to another part of New York**, select the name of the place at the top left and pick one under **Go to**. The page starts again there.
- **Click a place**: a building of yours opens its floors. A public project, any other building, a street or the water gets a small card with **Drop in**, which dives to the street and stands you there in first person. A double click there drops in at once.
- **V** goes back to where you stand, and **V** again brings the map back. On the street, **B** switches between first and third person. **Settings → General → OpenWorld opens on** can open the city or the street without the start screen, and `?view=map` or `?view=street` in the URL does it for one visit.

### Leave it open

OpenWorld is made to sit open while you work somewhere else. The tab's title shows what is going on, for example `(1) 1 needs you · 3 working · OpenWorld`. **Settings → General → Notifications** adds a desktop notification when an agent finishes or needs you while OpenWorld is not the window in front; clicking it takes you to that agent. While another window has the keyboard the city is drawn at 30 frames a second to save power, and when you come back to a hidden tab the agents are where the time away took them. In a Mac app built from the current source, closing the window leaves all of this running and the Dock icon counts the agents that need you.

## Talk to the operator

A round face with a headset sits at the bottom right. Click it, or press **Enter** or **/**, and the talk opens in its place. It is the one operator for all your threads. It is called Operator until you give it a name (**Settings → General → Setup**).

It can:

- **Say what is going on**: "What needs me?", "What is running?", "What failed?", "What did the login one say?" A long list comes in parts: press **Show the rest**, or say "more".
- **Open a thread**: "Open the login one"
- **Tell a thread something**: "Tell the Harbor agent to add a test"
- **Start a session**: "Start a Codex thread in Harbor: fix the header"
- **Stop a session**: "Stop the login one". Where an app has no way for that, it says so and you stop it there
- **Run the city**: "Make it night", "Go to Storefront", "Show the map"

**Plain rules answer first.** Most requests are understood by plain code on this computer, at once, with no AI and nothing sent anywhere. Only what those rules do not understand goes to an AI app that is already signed in on this computer: Claude Code first, else Codex, else Grok Build. No API key is asked for and none is used; it uses the plan of that app.

**What that AI app is given:** your message, the last lines of this talk (what you asked before, what came of it, and what the operator read to you from a thread), a list of up to 75 threads (short titles, projects, apps and how they stand) and the names of your projects. When it needs to know what was said in a thread, it is also given the last 8 messages of up to three threads. These go to the maker of that AI app, as when you type them there yourself. OpenWorld adds no folder, file or code to them, but a message can have some in it. The AI app runs in an empty folder with every tool, server, plugin, hook and memory off, and OpenWorld stops it if it shows a tool. It can only answer; OpenWorld carries out what is done.

**When it asks first:** without a yes it does only a short order that can mean nothing else: one thread by its name, as it stands in its title or project (or "it", when that was just spoken of), and one thing to do, in one sentence ("Tell Login to run the tests", "Stop the login one"), or something new in a project by its name. Before a message or a new thread goes out like that, you see for four seconds whom it is for and what goes out. Press **Stop**, or type or say "stop", and nothing does. Anything else that you type or say in that time and that is no clear yes can be about it ("the other one", "in staging only"), so the operator holds it back and asks you. Closing the page does not take it back. (To stop a thread takes no such wait.) Everything else that would send, start or stop something is shown to you first, word for word, and waits for your yes: whatever the AI app would do, a thread that you mean by how it stands ("the one that failed"), a name that is only like one it knows or that is a few words out of the middle of a title, a message with more in it ("... and tell me when it is done", "... but not yet", "... or maybe tomorrow"), one that is long or has several sentences or lines, "stop" with nothing behind it or with a bare name ("Stop Login" can be about the page itself, "Stop the login one" cannot), "it" when something else was said since you began to write, and stopping more than one. Press the button, or type yes or no. When more than one thread fits, it asks which one you mean. A thread that the AI app picked is there for you to press. Without a yes, the AI app can only pass a command to the city, and only when you asked for that.

**Word for word, and once.** When you say "Tell the login one to …", it gets what comes after that just as you typed it. (Typed into a terminal, several lines become one. You see that line before your yes, and the operator shows what was typed.) Every message has a number: when an answer is lost on its way (the page was loaded again, or OpenWorld was closed), what came of it is looked up. A message that is not known to have arrived stays in the talk with the reason, and **Send again** sends it under the same number, so nothing is done twice. (The last 2,000 numbers are remembered. If you load the page again before that, the words are gone, and the talk says that a message may not have arrived.) When an app does not say whether it got something, or takes longer than four minutes, the operator says that too: look at the thread before you send it again. **Stop** ends what was not begun yet; what an app was told already stays told.

**What it never does:** it never approves anything and never answers a question of an agent for you; never types into a session that waits, is at work, hit a problem or cannot say how it stands (its app is asked right before the words and again before Enter, in Terminal on a Mac only before the words); never reads or changes a file of your project; and runs no commands but those of the apps above.

**Permissions stay yours.** What it starts or continues runs under the settings you gave that app. OpenWorld never passes an option that lifts a permission. A session that runs without a window cannot ask you: what would need a yes is left undone there. Goose approves every tool by itself unless you told it to ask, here as in its own window. When it or Kimi Code does need an approval in a turn from here, the answer is no. A question that Cline has in a turn from here stays unanswered. Droid and Crush approve tools by themselves when they have no window, so the operator sends them nothing.

**How it sends:** by each app's own official way (its command or its server). A turn of Goose or Kimi Code that began from here ends when OpenWorld is closed. Where an app has no such way for a session open in a terminal (Grok Build, Cursor CLI, Copilot CLI, Antigravity CLI, Gemini CLI, Kimi Code), OpenWorld types into that terminal window as you would (Terminal, iTerm2 and Ghostty 1.4 or later on Mac, and tmux, WezTerm and kitty). It does so only when the app itself says that the last turn ended well, and only when it is certain that this window has the session: the app says so, the window has the session's files open, or no other window can have it. (Gemini CLI: it is the only one open in that folder, and no other session there was used since it began.) It presses Enter only when it sees all of its words in the box where you write, and nothing else. Long words go in by pieces, and each is seen there before the next one. What is longer than that box shows (about ten lines or more) is typed, and Enter is left to you. After Enter it looks again, and says that they were sent only when they are gone from that box or the app is at work. When you had begun to write something there yourself, or write there meanwhile, it does not press Enter and tells you. When it sees no such box, or something is asked below it, it types nothing. (Terminal can only be given words with an Enter at the end, so there it types only into an empty box, and no more than about 1,000 characters. In Ghostty it cannot see what is written there, so it types the words and leaves Enter to you.)

**History, privacy and the web demo:** the talk is kept in `~/.openworld/bot.json`, readable by your user only, up to the last 200 lines. What only the city did ("Make it night") is not in it: that is only in the page, for a while. Say "start over" or "clear the chat" to empty it. A local count of answers goes to `~/.openworld/events.jsonl` with no words in it. It is one talk for all windows on this computer: what you say in one is seen in the others. The operator answers only this computer, also in HTTPS mode for a headset. While **Hide private work** is on, it sees no thread, does nothing with one and shows nothing of what was said before. It still takes a command for the city ("Make it night"). The web demo has the same operator for its sample agents, without an AI.

### Talk to the city

Press **H** (or the microphone in the talk) and say what you want. You stop talking and it acts: there is nothing to press after.

- **The city does what it is told.** "Show the map", "Street view", "Make it night", "Set the time to sunset", "Let it snow", "Stop the rain", "Go to Storefront", "Enter Mobile App", "Go outside", "Visit the operator", "Open settings", "Show the agents", "Pixel mode", "Dark mode", "Mute", "Fly the plane". "What can I say?" lists more.
- **Anything else goes to the operator.** What you say that is not a command for the city is sent to [the operator](#talk-to-the-operator). While the microphone is left on (**Keep listening**) that counts only when you begin with the operator's name, since a room has other voices in it.
- **Keep listening** (Settings → General → Voice) leaves the microphone on until you press the button again or say "Stop listening". **Read answers aloud**, under Sound, turns the spoken answers of the city off.
- **Sound is off until you turn it on.** The city's sound, the chime when an agent needs you and the spoken answers all stay silent until you switch **Sound** on in **Settings → General**. That switch is the only way to turn it on. Once it is on, "Mute" turns it off again and "Volume up" or "Volume down" changes how loud it is; "Unmute" answers that sound is turned on in Settings.
- **Your audio stays on your computer.** It is turned into words here, by Whisper running in the app through Transformers.js: on the graphics card where there is one (about half a second a sentence), on the processor where there is not. The first press downloads the speech model once (about 136 MB, or 41 MB without a graphics card) from Hugging Face. Only if the words go to the operator and its plain rules do not understand them are they sent to the AI app you are signed in to. On a Mac, the first press asks for the microphone.

## Beside Operations

The two optional connections below are for compatible software on your computer. Set their environment variables locally before starting OpenWorld. Leave them unset for the usual setup.

- **Local IDE** uses a T3-compatible session store. Set `OPENWORLD_LOCALIDE_DB` to its database, `OPENWORLD_LOCALIDE_CLI` to its executable and `OPENWORLD_LOCALIDE_SCHEME` to its desktop thread protocol without the colon. Only the desktop app translates links to that protocol.
- **Operations** uses a local business dashboard. Set `OPENWORLD_STUDIO_HOME` to its data directory, `OPENWORLD_STUDIO_SERVICE` to the exact name reported by its health check and `OPENWORLD_STUDIO_PORT` to the local port. The desktop app checks the service before each request. Keep local settings out of Git.

Operations runs businesses with AI agents on your own computer. When it is there, OpenWorld is its city, with nothing to set up:

- **Every business is a building**, taller the more it matters, and its teams are the floors. A project folder that belongs to a business has its place in that building. A business that is set aside gets its building when something happens in it. The headquarters is Operations itself.
- **Everything that is going on is in one city.** What an AI works on for a business walks the streets as an agent, like the sessions of your own apps. What plain code does, and a question for you, is on the card of its building. A title of Operations is written for people, so it is on the card and in the speech bubble too.
- **Press somebody, a question or a building** to see more. The line at the foot of the window says what it is, and its button opens it in Operations: a question is answered there, and what failed is tried again there.
- **The operator** is the one of Operations. What it does not know from the city or your sessions, it asks there: it can start work, pause a business and answer from what Operations knows.
- **Operations** and **Project mail**, in the menu under the city's name, open their own pages.

What you say to Operations goes out only from the window of the desktop app, and only that opens its pages for you. A page in your browser shows the same city and can only look. Without Operations none of this is there. What is read, and where it goes, is in [SECURITY.md](SECURITY.md).

## What's in the world

**New York City, and only New York City.** OpenWorld opens on Grand Army Plaza, at Fifth Avenue and 59th Street, in front of the Plaza Hotel. **Where to** on the start screen and the name at the top left take you to Midtown, Times Square, Central Park, Greenwich Village, SoHo, Lower Manhattan, Harlem, Brooklyn Heights, DUMBO, Williamsburg, Astoria, Yankee Stadium, St. George or any address in the five boroughs, and the one you chose last is where it opens the next time. The desktop app brings the whole city with it, so it opens without the internet; only the aerial photo of roofs and yards is fetched the first time you are somewhere. From a copy of this repository the city's files are made by [tools/nyc](tools/nyc/README.md); without them OpenWorld draws the city from OpenStreetMap, over the internet.

**Four looks, one 3D city.** **Realistic** is the default for new users. It shows every building with the shape the city measured. **Toy** uses soft ink lines and selective focus for a miniature city. **Animated** draws the same city like an animated film, with ink lines and flat, bright color. **Pixel** draws it as chunky pixels with dark outlines and a short dithered color ramp. **Settings → City → Style** switches between them, and `?look=toy`, `?look=smooth`, `?look=animated` or `?look=pixel` in the URL picks one for a visit.

- **The city as it is on record**: over a million buildings with their measured walls, setbacks and roofs, their material, floors and year; every curb, sidewalk and median; street trees by kind and size, and the trees and lawns of the parks from a laser survey; hydrants, bus shelters, benches, bicycle racks, LinkNYC kiosks, crosswalks and signals where they stand; elevated lines with their stations; shops under their own names. [Where each part comes from, and what is not exact](tools/nyc/README.md).
- **Map and terrain**: roads, bridges and water from OpenMapTiles; real elevation from Mapterhorn / Copernicus; Sentinel-2 satellite imagery on the far horizon, so you can fly up and see the ocean and the hills of New Jersey.
- **Streets**: the building styles of New York (brick, limestone, brownstone, cast iron, glass), shopfronts with awnings and canopies, street signs at named corners, lit windows at night.
- **Landmarks**: hand-built models for places people check first, such as Times Square's screens, the Fifth Avenue glass cube, the Plaza, Rockefeller Center, the Flatiron, Grand Central, the Washington Square Arch and the bridges over the East River.
- **Life**: people of every kind on the sidewalks, cars and yellow cabs in their lanes and stopping at the lights, cyclists, the Staten Island Ferry on its course and cargo ships in the channel.
- **Go inside anything**: walk up to any building and press **E**. It gets an interior that fits its real footprint and what it is: an Apple-style store with long wooden tables, a coffee shop, fast food, a pharmacy, a grocery, a deli, a bank, a clothing store, a bookshop, a bar or restaurant, a hotel lobby, offices, apartments, a church, a mall or a warehouse. Lifts only where real buildings have them, with a roof terrace on offices and towers.
- **Weather and time**: live weather where you are (Open-Meteo): rain with wet, reflective streets, snow, fog, storms. **L** runs a time-lapse.
- **Getting around**: walk and run; hold **Space** in the air to light the rocket shoes, **Shift** for the afterburner, **C** to cut them. Vehicles on **1–8**: on foot, skateboard, bike, jeep, prop plane, kayak, motorboat and a space shuttle. **Q** opens a wingsuit in the air. **O** is autopilot to your waypoint.
- **The map** (**M**): it opens on the middle of your city, with the mark and the name of every project that matters now. Search New York, drop anywhere in it, set a waypoint, or zoom out to all five boroughs. It moves and zooms like the city map.
- **Photo mode** (**F**): free camera, depth of field, time of day; **Space** saves the picture to `~/.openworld/photos`.
- **Replay history**: open one of your own GitHub repos' buildings and press **Replay history**. You go there, and the building goes up commit by commit from the repo's real history, with the date, the releases and who joined. **Esc** stops it. While **Hide private work** is on, only a repo that OpenWorld knows to be public can be replayed.
- **Cranes**: a building with open pull requests has a crane on its roof.
- **Light and reflections**: after rain the streets mirror the city (lit windows, headlights, the people walking by); glass towers reflect the buildings across the avenue, water reflects the shore, and polished lobby floors reflect the room. After dark every street lamp and headlight really lights the street, walls, cars and people around it. Clouds are a real layer you can fly up through, lit by the sun and thickening with the weather; on a day of broken cloud their shadows drift across the city and the sun's beams come down through the gaps. The camera's exposure adjusts as you walk from a shaded street into the sun.
- **Quality**: Settings → City → Graphics offers Automatic, Ultra, High and Performance. Ultra renders at up to 4K internally with sharper shadows and a wider detailed city. To hold 60 fps the game first draws the scene with fewer pixels and rebuilds a full-resolution picture from the last several frames (temporal upscaling; `?taa=0` turns it off), and only then lowers the output resolution. Add `?q=low` to the URL on a slow GPU.

## Your projects

Every repository you own becomes a building where you start: big, active projects take towers with their logo on the crown, small experiments are storefronts. Building size comes from commits, PRs, repo size, a live homepage and recency.

Inside each building:

- **Reception**: what the project is, with its numbers.
- **Work floor**: one desk per past PR (or commit). The person at the desk is whoever made the change: you, a teammate, or an AI agent. Press **E** to see what they changed, with its files and a link to GitHub.
- **Agent Lab**: who is working on this project now. The screen on the wall lists the sessions, and the kiosk opens the building floor by floor, with the way back to each one.
- **Boardroom**: the board's table, and what was decided there in earlier versions, with the date. The questions and what was said stay in their files, and a decision that only repeats its question is left out.

### See your Local IDE agents in OpenWorld

Enter the city in your local OpenWorld. Press **V** to watch the city from above. Drag or use WASD to pan, pinch or turn a mouse's wheel to zoom, and drag with the right button to orbit. **Residents** in the menu under the city's name lists everybody who lives there: select one to follow them, see which step they are on, or meet them at street level in first person. Press **E** near an agent, an apartment entrance, or a project door to interact.

An agent gets an assignment when its run starts. It can walk or drive along the mapped streets, enter its office, and wait there if the run needs input. When work ends, it heads back to its apartment. Off-duty agents alternate between resting and short neighborhood walks. Select a sleeping resident on the city map and choose **Start a walk** to follow one on demand. These movements visualize run events at the game's pace. Jobs keep running in their own apps while the city animates them.

Press the building of a project to see its work. You can see Local IDE residents at available desks in a connected project's Agent Lab too.

OpenWorld reads the local Local IDE activity database in read-only mode. It groups Local IDE workspace projects automatically and can infer a project from a single Git repository in a scratch workspace: it is the one that was cloned. Other scratch work goes to **Open Work**. To assign specific scratch threads, add a JSON object mapping Local IDE thread IDs to project names in `~/.openworld/localide-projects.json`. When a project's folder or its repository on GitHub has another name, write it down in `~/.openworld/project-names.json`, by folder: `{ "harbor": "Harbor App", "travel": { "name": "Travel Site", "repo": "travel-web" } }`. For a custom database path, set `OPENWORLD_LOCALIDE_DB`. The feed is local, and respects the existing setting to hide private projects.

### Every AI session on your computer

OpenWorld finds the sessions your coding apps are running on this computer, so you can keep working where you like and see them all in one city. Each project folder gets a building, and each session gets an agent who says what it is doing. A folder that is only there for a while (a worktree, a clone in a temporary folder) gets none: its work is in the building of the project it is a copy of, or in **Open Work** when that cannot be told. Pick one to see [the way back](#follow-your-agents).

Nothing is installed in those apps and nothing needs to be connected. OpenWorld finds sessions in two ways together:

1. **Readers:** for the apps in the [See your agents](#see-your-agents) table, OpenWorld reads the session files or databases each app keeps on this computer, read-only. This gives the project, how the session stands (working, needs you, finished or hit a problem) and the kind of step.
2. **The list of running programs:** every few seconds OpenWorld looks through the programs running under your user (`ps` and `lsof` on Mac and Linux, not on Windows outside of WSL) for 46 known coding agents. That finds agents it has no reader for (while they run; "at work" means output is being written on their terminal) and tells OpenWorld which terminal window or app every other one is open in. Command lines are inspected only to tell which agent and session are running, and are never saved or shown.

**Limits:** the list holds up to 100 sessions, what is going on first. Closed or quiet sessions stay for a day after they were last used. A session that Local IDE or T3 Code runs is listed under that app, and not once more under Claude Code or Codex. Two projects whose folders have the same name also say where they are, like “web (acme)”. One that says it works and has written nothing for 30 minutes is shown as stopped, unless its app says for certain that it is open. An app that cannot be read keeps what it said last for a minute, nothing is done with it meanwhile, and other apps are not affected. A speech bubble names the project, the app and the step by its kind, never the title of a session, the words, the command or the file. A project whose name looks like a password, a command or a folder path is called “A project”.

**Cannot be found:** ordinary chats in the Claude, ChatGPT, Gemini and Grok apps and websites, and sessions that run in the cloud (claude.ai/code, Codex cloud, Cursor cloud agents) are kept by their makers, not on this computer, so they cannot appear. The same goes for what a Grok Bot does in the cloud: one agent stands for all of them, and only while one does something on this computer through its app. Agents on another computer cannot appear either (including over ssh: the ssh program is here, the agent is not).

For a saved Agent Lab run that waits for an answer, OpenWorld also looks in the session file of Claude Code, Codex or Grok Build for whether you went on after the question; when that is not to be seen, and the session was not seen at work since either, the run goes on waiting. Set `OPENWORLD_LOCAL_SESSIONS=0` to leave local apps other than Local IDE out, or `OPENWORLD_TERMINALS=0` to stop checking running programs (which also turns off **Go to** and hides agents without a reader).

#### What is read, app by app

All reading happens on this computer, read-only. To tell the step and state, the server reads local session files or databases and comes across titles and messages in them. Of a session the page gets a short title: one line, without web addresses, email addresses and folders, and none at all when it looks like it holds something private. (That goes by the usual forms: no rule knows every secret.) It never gets the folder, the command line or what was said, but for three cases. In [the talk with the operator](#talk-to-the-operator) there is what an agent said, when you ask. Where this computer has no clipboard tool (some Linux systems), **Copy command** hands the command with its folder to the page you pressed it in, which copies it and does not show it. And a run that Agent Lab saved in an earlier version names the folder in `~/.openworld/workspaces/` that it worked in. While **Hide private work** is on, the page gets nothing of any session, and the operator sees none.

| App | What is read | "Needs you" known |
| --- | --- | --- |
| **Local IDE, T3 Code** (0.1.0 or later) | Local `statev2.sqlite` database, read-only. Of T3 Code, helpers, side chats and workflow steps are left out | Yes |
| **Claude Code, Claude desktop (Code tab), Codex, Codex desktop (ChatGPT), Cursor, GitHub Copilot in VS Code, Copilot CLI, Antigravity CLI, Antigravity IDE, Antigravity app, Grok Build, OpenCode, Cline, Goose, Kimi Code** | Each app's local session files or database, read-only | Yes |
| **Gemini CLI, Qwen Code, Crush** | Local session files, read-only | Questions yes; approvals not read (for Gemini CLI, [the hook](#add-an-app-with-its-own-hook) adds approvals) |
| **Kiro, Droid (Factory)** | Local session files, read-only | Questions |
| **Zed** (its agent), **Cursor CLI** | Local session files, read-only | No |
| **Grok Bot** | One small file in which its app says how many steps are going on on this computer, read-only. Not which bot it is or what it does | No |
| **31 other known agents in a terminal** | Running programs (`ps` and `lsof` on Mac and Linux, not on Windows outside of WSL): folder, window and terminal activity | No |
| **Any other app (with a hook)** | One small file per session in `~/.openworld/sessions`: app, ID, folder, model, state and times | As far as the hook reports |

- **OpenCode** tells only its own server that it waits for an approval. On a Mac that server is asked, in a way that cannot start one. On Linux and Windows it is not asked: there a quick step without an answer for 15 seconds counts as waiting for you.
- **Local IDE and T3 Code** say when they started and whether they still run. What they left in the middle of something when they were closed or crashed is not shown as at work.
- **Not promised by their makers:** most of these files and databases are not a public interface (for example, T3 Code's database was checked against versions 0.1.0 to 0.1.17; versions before 0.1.0 are not read). When an app changes its format, its sessions can go missing until OpenWorld knows the new form; the other apps are not affected. If T3 Code's data is not in `~/.t3`, set `OPENWORLD_T3CODE_DB` to the full path of its `statev2.sqlite` (`T3CODE_HOME` alone is taken for Local IDE, unless it names `~/.t3`).
- **How this was tried (on one Mac, 2026-12-24):**
  - **With real, running sessions of the app itself:** Claude Code, Codex in a terminal, Grok Build, Antigravity CLI, OpenCode, Local IDE and T3 Code (Local IDE and T3 Code on their own servers with a made-up agent).
  - **With the app's own command, against a made-up model:** Copilot CLI, Cline, Goose, Droid, Qwen Code, Crush, Kimi Code and Gemini CLI.
  - **Only from the app's own code and made-up files:** Cursor and Cursor CLI, GitHub Copilot in VS Code, Zed, Kiro, Grok Bot, Antigravity app and IDE, Codex desktop tasks or Claude desktop sessions that wait for you, and everything on Windows and Linux.
  - **Links into desktop apps:** taken from each app's own code and not clicked yet.

#### Add an app with its own hook

Some apps have no reader in OpenWorld, but can run a command of yours when they start and stop work. `bin/report-session.mjs` is made for that. OpenWorld never adds it to an app by itself, and nothing is reported until you do. It takes the session's ID, folder and model from what the app hands it, writes them with the state and time to one file in `~/.openworld/sessions`, and passes over everything else, such as the prompt. It sends nothing anywhere, and the app goes on whether it works or not.

The hook is no longer needed for **Antigravity**, **Gemini CLI**, **Cursor** or **OpenCode**, since OpenWorld reads them by itself. With **Gemini CLI**, adding the hook still adds one thing: it shows when an approval waits for you.

Have your app's hook, or a script of yours, run:

```sh
node /path/to/openWorld/bin/report-session.mjs <app> <working|waiting|idle|failed|closed> --id SESSION_ID --dir /path/to/project
```

where `<app>` is `gemini`, `cursor`, `opencode`, `antigravity` or `other`. Without `--id` and `--dir`, it looks for `session_id` or `conversation_id`, and `cwd` or `workspace_roots`, in the JSON on its input. `failed` says that it hit a problem, and `closed` takes the session away. Say `working` again at least every half hour: one that is silent for longer counts as cut off.

**Jobs of your own.** A script or a service on this computer can show its jobs as agents too, with `other` as the app and a few words more:

```sh
node bin/report-session.mjs other working --id nightly-build-41 --dir ~/work/shop \
  --name "Nightly Build" --title "Build the site" --note "Uploading the images" --link http://localhost:8080/jobs/41
```

`--name` is what the city calls it (up to 24 characters), and `--link` a page on this computer, which gets an **Open in Nightly Build** button. The title is what the city calls the job. The note is only for the operator, which can tell you why a job failed. An ID has 8 to 64 letters, digits, hyphens or underscores, and stays the same for one job.

To stop, take the hook out of the app again, and delete `~/.openworld/sessions`. The script is in the source ZIP.

In the list of **Residents**, **Auto camera** cuts between meaningful events, and the **Timeline** replays the positions of residents recorded during the last three minutes of this visit. Rewinding the city changes nothing about the work itself. Agents working on the same project, or connected by a recorded delegation, can meet in office meeting rooms and at cafés or park paths available on the map. These meetups visualize shared work and leave the actual discussion in the thread.

### The web demo

`npm run build:web` builds a public, read-only version for Vercel (every push to `main` deploys it, through `vercel.json`; or by hand with `vercel deploy --prebuilt --prod`): New York and the city of famous open-source projects in it, with no GitHub, agents, keys or saved data on the server (`server/demo.ts`). `npm run demo` runs the same thing locally on port 4400. A web page cannot see anyone's sessions, so the agents there are samples in sample projects, played inside the page (`client/src/work/demoFeed.ts`) and marked as samples. **Follow an agent** sends one to work and rides along. **Speak** works there too, for the view, the time, the weather, the look and a project to go to, and the operator answers for the sample agents without an AI. Set `OPENWORLD_SHOWCASE_TOKEN` (a GitHub token with no scopes) on the host so the showcase's live numbers don't hit GitHub's 60-requests-an-hour limit.

### Straight to the boardroom

From inside any of your repos, `node /path/to/openWorld/bin/boardroom.mjs` starts the game if it isn't running and opens it at the head of that project's board table. The link it opens works on its own too: `http://localhost:4317/?repo=my-api&room=boardroom` (leave out `room` to land in the lobby). In Claude Code, save the same line as a `/boardroom` command.

### Teleport

The **Teleport** button in the bottom-left corner (or **M**) opens the map with your buildings and home marked. Click one and you land inside it, from anywhere, including from inside another building.

## Teammates

People on the same team see each other in the world: every teammate is a robot in their own suit color, with a name tag that says what they're on. There is no OpenWorld server in the middle. One of you runs a small **team relay** that passes presence, and everyone joins it with an invite.

**Start a team.** Either:

- **Host it from the game**: **Settings → Team → Host a team**. The relay runs inside your OpenWorld on port 4319 for as long as it's open. Teammates must be able to reach your computer: the same Wi-Fi, [Tailscale](https://tailscale.com), or a forwarded port.
- **Run it on its own**: `npm run team-relay` on any machine that stays up (a small VPS, a box on your Tailscale network). It prints an invite. Good for a team that's spread out.

**Join.** Copy the invite (it looks like `ws://host:4319/#code`), send it to a teammate, and they paste it into **Settings → Team → Join a team**. The invite holds the relay's address and the team code. Anyone with it can join, so send it like a password. OpenWorld reconnects on its own after a restart or a dropped connection.

Once you're together:

- **In the world**: teammates walk, run, fly, drive and wave where they really are in the city. Walk into the same project's building and you see each other inside. Wave with **G**.
- **Map**: teammates are on the minimap and the map (**M**); click one to teleport to them.

**What teammates see about you**, each with its own switch in **Settings → Team**:

- **Where I am**: your robot, the name of the place, and teleport to you. Off: you're on the roster only.
- **What I'm working on**: the project whose building you're in, the names of agents saved there that need input, and, when this computer has a clone of that repo (it looks in `~/code`, `~/src`, `~/Projects`, your home folder and a few more, or the folders in `OPENWORLD_CODE_DIRS`), its current branch and the file you changed last.
- **Share details of private projects**: a private repo's name never leaves your computer. Teammates get a scrambled id that only matches if they have the same repo; everyone else sees "A private project". With this switch on, its branch, file and agent names are shared too. It is always off while **Hide private work** is on.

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
| **Enter** or **/** | Open the talk with the operator |
| Option / Alt (hold) | Free the cursor while looking around |
| **M** | Map, and teleport to your buildings |
| Tab | City directory: who is working in a building, a waypoint to it, or fast travel |
| K | Settings (rebind any key there) |
| H | Speak: tell the city what to do, or talk to the operator |
| V | The city map, or back to the street |
| **0** or Home | The opening view of the city, also from the street or a room |
| + / - | Zoom the city map in or out, as far as all of New York |
| B | First or third person (on the street) |
| F | Photo mode |
| L | Time-lapse |
| T | Skip ahead 3 hours |
| G / X | Wave / sit down |
| Mouse | Click the game to look around, or drag |
| Pinch, or a mouse's wheel | Zoom a map toward the pointer; on the street the wheel is the camera's distance |
| Two fingers on a trackpad | Move a map |
| Esc | Close a panel, else back up to the map. (Hold Alt to use the mouse without leaving the street.) |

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

The wrist phone on your left hand has Agents (who is working and who needs you), vehicles and VR settings. To stay smooth, VR streams a smaller area and skips some effects. `?vr=0` in the URL turns VR off.

## Configuration

Everything is optional. Copy [.env.example](.env.example) to `.env`; the `npm` scripts load it automatically.

| Variable | What it does |
| --- | --- |
| `GITHUB_TOKEN` | GitHub access (or use `gh auth login`) |
| `PORT` / `HTTPS_PORT` | Server ports (default 4317 / 4318) |
| `OPENWORLD_HTTPS=1` | Also serve over HTTPS on the LAN (VR) |
| `OPENWORLD_GITHUB_CLIENT_ID` | Your own GitHub OAuth app (device flow on) for Sign in with GitHub, instead of OpenWorld's |
| `OPENWORLD_HOME` | Where OpenWorld keeps its data (default `~/.openworld`) |
| `OPENWORLD_LOCAL_SESSIONS=0` | Leave the sessions of local apps other than Local IDE out of the city |
| `OPENWORLD_TERMINALS=0` | Do not look at the list of running programs (turns off **Go to**, and agents without a reader do not show) |
| `OPENWORLD_LOCALIDE_DB` / `OPENWORLD_T3CODE_DB` | The full path of Local IDE's or T3 Code's `statev2.sqlite`, when it is not in the usual folder |
| `OPENWORLD_LOCALIDE_CLI` / `OPENWORLD_T3CODE_CLI` | The full path of the `localide` or `t3` command, when it is not in the usual place |
| `OPENWORLD_TILE_CACHE_MB` | Map tile cache size (default 3000) |
| `OPENWORLD_CODE_DIRS` | Folders to look in for local clones of your repos (separated like `PATH`), for the branch and file teammates see |
| `OPENWORLD_PUBLIC_ONLY=1` | Leave private repos and all work on this computer (sessions, saved runs, project folders, board decisions) out of the world, for streaming and recording. Also in Settings → Connections → Hide private work, where it takes effect in every open window at once |
| `OPENWORLD_FAKE_CHAT=1` | Testing: made-up plan usage instead of your own |

OpenWorld keeps its state in `~/.openworld/`: settings, the map tile cache, photos, your talk with the operator (`bot.json`), a local event log, what a hook you added reports (`sessions/`), and what earlier versions saved (keys, chats, agent folders, boardroom minutes, recorded clips). Delete the folder to start over. Nothing is sent anywhere except the map, terrain and weather requests, GitHub, the download of the speech model, the plan usage you open (asked of Claude, Codex and Grok with the login their own apps hold), and messages the operator passes to the AI app you are signed in to when its plain rules do not understand (see [Talk to the operator](#talk-to-the-operator)). If you join a team, what you chose to share also goes to that team's relay.

## Troubleshooting

- **My session is not in the city**: supported apps and 46 known coding agents in a terminal show up by themselves, from this computer and this user (see [See your agents](#see-your-agents)). Other apps need [a hook](#add-an-app-with-its-own-hook). Ordinary chats in apps or websites, cloud sessions and sessions on another computer (including over ssh) cannot be found. Closed or quiet sessions leave after a day, and up to 100 sessions are shown. Check that `OPENWORLD_LOCAL_SESSIONS=0` or `OPENWORLD_TERMINALS=0` is not set. If **Hide private work** is on, all work on this computer is hidden, in public projects too.
- **macOS asks whether OpenWorld may control Terminal (or iTerm2 or Ghostty)**: that permission is needed for **Go to**, for **Continue in**, and for the operator to type into a session that is open there. Allow it once. If you denied it earlier, turn it on in **System Settings → Privacy & Security → Automation**.
- **No buildings for my repos**: connect GitHub (see above), then reload.
- **The city is slow**: choose **High** or **Performance** in **Settings → City → Graphics**, or add `?q=low` to the URL.
- **Port already in use**: something else is on 4317 or 5317. Stop it, or set `PORT`.
- **Can't click a panel**: while the mouse steers the camera, hold **Option/Alt** first, or press **Enter** to open the operator.
- **The city does not open**: add `?page` to the address. The start screen loads nothing by itself then, and you can pick another place.
- **The Mac app won't open ("Apple could not verify")**: see [Download the app](#download-the-app). If it opens to an error, the server's last lines are in `~/Library/Logs/OpenWorld/server.log`.

## How it's built

- `client/`: Three.js + Vite + TypeScript.
  - `src/earth/`: the streaming world. `frame.ts` (local meters ↔ lat/lon ↔ tiles), `worker.ts` + `build/` (vector tiles and terrain to meshes off the main thread), `chunks.ts` (what to load at which detail), `far.ts` (satellite horizon), `traffic.ts` + `crowd.ts` (cars and people), `landmarks/` (hand-built landmarks, signs, Times Square), `sites.ts` (project HQs), `style.ts` (materials).
  - `src/robot.ts` (the player), `player.ts` (movement, rocket shoes, collisions), `characters.ts` (people indoors and agents), `engine.ts` + `sky.ts` (rendering, quality tiers, sky and light).
  - `src/atmosphere.ts` + `src/post/`: the post chain. The scene is drawn once into a multisampled HDR target; `reflect.ts` (screen-space reflections, driven by a mask materials write into the alpha channel), `lights.ts` (hundreds of lamps and headlights as one deferred pass), `clouds.ts` (ray-marched volumetric clouds), `exposure.ts` (eye adaptation), `bloom.ts` and `final.ts` (tone mapping and grade) add the rest. Low quality and VR skip it and use simpler stand-ins.
  - `src/interior.ts` (project HQs) and `src/rooms/` (interiors for any building, `stores.ts` for shops).
  - `src/boot.ts`: the page's first script. It fetches the game (`src/main.ts` and the 3D engine) and draws the first page meanwhile: `src/start/` is the start screen, `src/landing/` the page of the web demo. `src/loading.ts` is the screen in between.
  - `src/work/`: the talk with the operator, the line of whoever you picked with the way back to a session, and the setup. `src/floors/`: a building floor by floor. `src/studio/`: what Operations has, in the city. `src/design/`: the look they share. `src/city/`: the city map, its camera and the agents who live there. `src/ui/`: HUD, small map and the map on **M**, settings, panels. `src/xr/`: VR.
- `server/`: Express + WebSocket. Map tiles proxied and cached (`tiles.ts`), place search inside the city limits (`geo.ts`), GitHub, read only (`github.ts`), the sessions of other apps (`session-apps.ts` is the list of apps; each app has `local-sessions-<app>.ts` to read and `control-<app>.ts` to act; `localide.ts` and `local-sessions.ts` coordinate them; `agent-processes.ts` and `agent-clis.ts` find running agents; `bring-back.ts` finds windows), the operator (`bot.ts` and `bot-brain.ts`), Operations (`studio.ts`, `studio-city.ts`, `studio-acts.ts`), your project folders (`local-projects.ts`), what earlier versions saved (`agents.ts`, `boardroom.ts`, `providers/`), HTTPS for headsets (`https.ts`).
- `server/team/` and `client/src/team/`: teammates. `relay.ts` is the relay (also `npm run team-relay`), `protocol.ts` the few messages it passes and the cleaners both ends run, `index.ts` this player's connection to it and the `/api/team` routes; on the client, `avatars.ts` draws teammates, `phoneApp.ts` and `settingsTab.ts` are the UI.
- `shared/`: `types.ts` is the contract between client and server; `nyc.ts` says what is in New York City and which places there are to pick from; `botMind.ts` and `botRules.ts` are the operator's rules, `studio.ts` what is known of Operations.
- `desktop/`: the Windows and Mac app (Electron). `main.cjs` starts the server, shows it in a window, and starts it again when something else ended it (the third time within ten minutes it asks you; one that was running before the app was opened is not its own, and left alone); `copies.cjs` makes room for the newer of two copies on one Mac; `build.mjs` stages the built client and bundles the server into one file.

Want to help, or to make the city your own? See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/make-it-yours.md](docs/make-it-yours.md): add a place, draw a new look or poke at the running world from the console. Product experiments and local analytics are described in [docs/experiments.md](docs/experiments.md).

## Credits

The city itself (buildings, curbs, trees, street furniture, aerial photo) comes from the City of New York's public records, [NYC Open Data](https://opendata.cityofnewyork.us); what each part is made from is listed in [tools/nyc](tools/nyc/README.md). Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © OpenMapTiles (served by OpenFreeMap); terrain © Mapterhorn, Copernicus; imagery Sentinel-2 cloudless 2016 by EOX (CC BY 4.0); weather from Open-Meteo (CC BY 4.0); place search by Nominatim. Built with three.js, Vite, Express and ws; every npm dependency is MIT, ISC or BSD-3-Clause.

The character rig (`Xbot.glb`) comes from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) and was made with Adobe Mixamo. Mixamo allows it in games but not redistribution of the raw file, so it isn't in this repository: `npm install` downloads it (`npm run models` to retry), and the city loads it from the same place if it's missing. Without a network the city opens anyway, and the people inside come in once it has arrived. The water normal map (`client/public/textures/waternormals.jpg`) is from the three.js examples (MIT).

Speech is recognized by [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0) on [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT), running OpenAI's [Whisper](https://github.com/openai/whisper) models (MIT) as converted by the ONNX community on Hugging Face. The two libraries are not in this repository either: `npm install` downloads them from npm into `client/public/speech/`, pinned by checksum (`npm run speech` fetches them again), and the app serves them itself.

The marks beside the agents (Claude, ChatGPT, Gemini, Grok, Ollama) are trademarks of Anthropic, OpenAI, Google, xAI and Ollama. They are used only to show whose model an agent is running on, and the characters in the city are drawings of our own that recall them for the same reason. OpenWorld is not affiliated with or endorsed by any of them. The drawings of the marks come from the [Lobe Icons](https://github.com/lobehub/lobe-icons) set.

OpenWorld's own code and assets are released under the [MIT License](LICENSE). Map data, terrain, imagery and the character rigs above keep their own terms (see [NOTICE](NOTICE)).
