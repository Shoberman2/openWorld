// Settings first: a saved quality choice must reach the URL before the engine reads it.
import './prefs.ts';
import { prefs, setPref } from './prefs.ts';
import { notify, setTabTitle } from './background.ts';
import * as THREE from 'three';
import { inject } from '@vercel/analytics';
import type { AgentInfo, CityId, GeoPlace, Repo, SshcodeActivity, SshcodeRun } from '../../shared/types.ts';
import { api, connectLive, onLive, track } from './api.ts';
import { DEMO, getOpenWorld } from './demo.ts';
import { Engine, DayNight, quality } from './engine.ts';
import { makeCityView } from './rooms/cityView.ts';
import { Input } from './input.ts';
import { loadCharacters, setNpcFocus } from './characters.ts';
import { HomeBase, HOME, buildHomeInterior } from './home.ts';
import { makeRobot } from './robot.ts';
import { Player } from './player.ts';
import { Autopilot } from './autopilot.ts';
import { installFlightHud } from './ui/flightHud.ts';
import { Interactions, Labels, esc } from './interact.ts';
import { buildPresetPlace, type Place, type Site } from './place.ts';
import { buildEarthPlace, reverseGeo, searchPlaces, type AgentApartment, type EarthApi } from './earth/index.ts';
import { haversine } from './earth/frame.ts';
import { Aircraft } from './aircraft.ts';
import { Ambience } from './audio.ts';
import { Minimap } from './ui/minimap.ts';
import { TileMap } from './ui/tilemap.ts';
import { EarthMinimap, type MapMarker } from './ui/earthMinimap.ts';
import { openWorldMap, worldMapOpen, FAMOUS_PLACES } from './ui/worldmap.ts';
import { installHud, lookLabels, type Hud } from './ui/hud.ts';
import { openDirectory } from './ui/directory.ts';
import { bindPanelInput, closePanel, openPanel, panelOpen, toast } from './ui/panel.ts';
import { buildInterior, type Interior } from './interior.ts';
import { installRing } from './ui/ring.ts';
import { PhotoMode } from './ui/photo.ts';
import { installClipStudio } from './clip.ts';
import type { VehicleId } from './vehicles/index.ts';
import { buildGenericInterior, guessKind, type BuildingInfo, type GenericInterior } from './rooms/index.ts';
import { updateEntrances } from './city/entrance.ts';
import type { BuildingHit } from './earth/chunks.ts';
import type { GameCtx } from './ctx.ts';
import { installLanding } from './landing/index.ts';
import { installXR, apiPhoneSource, xrSettings } from './xr/index.ts';
import { currentBriefing, maybePromptBriefing, openBriefingPanel, waiting, type BriefingHooks } from './ui/briefing.ts';
import { saveSession, takeResume, type SavedSession } from './session.ts';
import { installCityPulse, towerParts } from './city/signals.ts';
import { officeLevel, setOffices, setWorking, showOffices, updateWorkLight, workLight } from './city/worklight.ts';
import { pulse } from './pulse.ts';
import { CityResidents, type CityWork, type ResidentInfo } from './city/residents.ts';
import { botAccent, botFamily, makeBot } from './city/bot.ts';
import { markHtml, projectColor, projectInitials } from './city/marks.ts';
import { ProjectBoard, type BoardMember, type BoardProject, type BoardTone } from './city/board.ts';
import { CityOverlook, TILT_DENSE, type CityBounds, type MapSpot } from './city/overlook.ts';
import { DEFAULT_CITY_EDGE, isDefaultCity } from '../../shared/defaultCity.ts';
import { CITY_CHOICES, choiceFor } from './landing/cities.ts';
import { jumpToCity } from './landing/index.ts';
import { CityRewind, CityTimeline } from './city/timeline.ts';
import { attentionCount, openCityInbox, type InboxSource } from './city/inbox.ts';
import { hashStr } from './city/layout.ts';
import { activityRepo, fetchSshcodeActivity, openProjectActivity, projectKey, ProjectArrivals } from './city/activity.ts';
import { openReview } from './ui/review.ts';
import { installSettings, openSettings, toggleSettings } from './ui/settings.ts';
import { taskBubble } from './city/taskBubble.ts';
import { installNowBar } from './ui/nowBar.ts';
import { keymap } from './keymap.ts';
import { installTeam } from './team/index.ts';
import { loadShowcase, visitWord } from './showcase.ts';
import { installChatDock, masterThreadId, type BarTarget, type ChatDock } from './chat/dock.ts';
import { chairName, givenChairName, TheChair } from './chat/chairName.ts';
import { installBrandChips } from './city/brand.ts';
import { chat, type ChatMessage, type ChatThreadInfo } from './chat/store.ts';
import { ChatCity, buildingName, chatRepo, threadOf } from './chat/city.ts';
import { buildBoardroom } from './rooms/boardroom.ts';
import { Voice, type Outcome } from './voice/index.ts';
import { speakButton } from './voice/button.ts';
import type { Intent } from './voice/commands.ts';

/** A real city's district on the map: this far (meters) each way from where you started. */
const DISTRICT = 900;
/** How far out to sea (meters) you can go from Default City's shore. */
const OFFSHORE = 220;

inject();
installBrandChips();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ------------------------------------------------------------------ landing page
installLanding({
  onInbox: DEMO ? undefined : () => {
    let feed: SshcodeActivity | null = null;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try { feed = await fetchSshcodeActivity(); } catch { /* A running SSHCode feed becomes visible on the next read. */ }
      finally { pending = false; }
    };
    const panel = openCityInbox(() => ({ ssh: feed, native: [], openNative() {}, refresh }));
    const clock = setInterval(refresh, 2600);
    panel.onClose(() => clearInterval(clock));
    void refresh();
  },
  onStart: (where) => start(where).catch((e) => {
    console.error(e);
    $('loading-text').textContent = `Something went wrong: ${(e as Error).message}`;
  }),
});

// ------------------------------------------------------------------ the game
const VEHICLES: { key: string; id: VehicleId; label: string; icon: string }[] = [
  { key: 'Digit1', id: 'foot', label: 'On foot', icon: '🚶' }, { key: 'Digit2', id: 'skate', label: 'Skate', icon: '🛹' },
  { key: 'Digit3', id: 'bike', label: 'Bike', icon: '🚲' }, { key: 'Digit4', id: 'jeep', label: 'Jeep', icon: '🚙' },
  { key: 'Digit5', id: 'plane', label: 'Plane', icon: '🛩️' }, { key: 'Digit6', id: 'kayak', label: 'Kayak', icon: '🛶' },
  { key: 'Digit7', id: 'boat', label: 'Boat', icon: '🚤' }, { key: 'Digit8', id: 'shuttle', label: 'Shuttle', icon: '🚀' },
];

// One world per page: a second start (a double click, a script) would run two game loops on one canvas.
let started = false;
async function start(where: CityId | GeoPlace) {
  if (started) return;
  started = true;
  closePanel();
  $('title').classList.add('hidden');
  $('loading').classList.remove('hidden');
  const say = (m: string) => ($('loading-text').textContent = m);
  const real = typeof where !== 'string';
  track('session_start', real ? { city: 'world', place: where.label || where.name } : { city: where });

  say('Reading your GitHub…');
  // Without GitHub the city still loads, just with no repo buildings (they move in once you connect).
  const [repos, agents, , showcase, initialActivity] = await Promise.all([
    api.repos().catch(() => [] as Repo[]), api.agents().catch(() => [] as AgentInfo[]), loadCharacters(say), loadShowcase(),
    fetchSshcodeActivity().catch(() => null),
    chat.start(),
  ]);
  let activity = initialActivity;
  const localProjects = (feed: SshcodeActivity | null) => (feed?.projects ?? [])
    .filter((project) => !repos.some((repo) => repo.name === projectKey(project, repos)))
    .map(activityRepo);
  // Famous public projects to visit: on their own without GitHub, or next to yours when switched on in
  // Settings. `repos` stays your own (the phone, HQ and agents only know those); only the city gets both.
  // The classic cities place by score alone, so there the showcase only fills an otherwise empty city.
  const local = localProjects(activity);
  // Chat projects work in the building that carries their name; the ones with no repo get a building of their own.
  const chatOnly = (known: string[]) => chat.projects.filter((p) => !known.includes(buildingName(p, known))).map(chatRepo);
  const owners = [...repos, ...local, ...chatOnly([...repos, ...local].map((r) => r.name))];
  const guests = showcase.repos.filter((g) => !owners.some((r) => r.name.toLowerCase() === g.name.toLowerCase()));
  const worldRepos = guests.length && (real || !repos.length) ? [...owners, ...guests] : owners;
  const engine = new Engine($('game') as HTMLCanvasElement);
  const input = new Input($('game') as HTMLCanvasElement);
  bindPanelInput((on) => input.setEnabled(on));

  const place: Place & { earth?: EarthApi } = real ? await buildEarthPlace(where, worldRepos, say) : await buildPresetPlace(where, worldRepos, say);
  const guestSites = place.sites.filter((s) => s.repo.showcase);
  if (guestSites.length) track('showcase_shown', { count: guestSites.length, connected: showcase.connected });
  const earth = place.earth ?? null;
  let streetSigns = true;
  const cityScene = new THREE.Scene();
  cityScene.add(place.group);
  engine.setScene(cityScene);
  const dayNight = new DayNight(engine, cityScene, place.sky);
  if (place.startHour != null) dayNight.hour = place.startHour;
  // Live weather where you are (Open-Meteo), and the sea follows the storm.
  if (earth) { dayNight.setLocation(earth.home.lat, earth.home.lon); earth.attach(engine.camera, dayNight); }

  const robot = makeRobot();
  const player = new Player(robot, input, engine.camera);
  cityScene.add(robot.root, player.vehicleGroup);
  player.setWorld(place.world, place.spawn, place.spawnFacing);
  const air = new Aircraft(place.airspace, 5);
  cityScene.add(air.group);
  const ambience = new Ambience();
  const interactions = new Interactions();
  const labels = new Labels();
  const cityOccluder = (a: THREE.Vector3, b: THREE.Vector3) => place.colliders.rayFraction(a, b) < 0.98;
  labels.occluder = cityOccluder;

  // Maps: the Earth gets the streaming tile map; classic cities keep their drawn minimap.
  const tileMap = earth ? new TileMap() : null;
  const earthMini = tileMap ? new EarthMinimap(tileMap) : null;
  const minimap = earth ? null : new Minimap(place.map, place.sites);
  const hud: Hud | null = earth ? installHud() : null;
  document.body.classList.toggle('earth-mode', !!earth);
  let waypoint: { lat: number; lon: number; name: string } | null = null;
  const imperial = () => !!earth && ['us', 'gb', 'lr', 'mm'].includes(earth.country);
  /** The four cities a world can stand in, and which one this one does. */
  const cityList = () => { const at = earth ? choiceFor(earth.home)?.id : null; return CITY_CHOICES.map((c) => ({ id: c.id, name: c.name, line: c.line, here: c.id === at })); };
  /**
   * Move the whole city somewhere else: your buildings, your agents and you. One world lives on a page, so the
   * page starts again in the new place (the chats keep working: they run in the server, not here). The weather
   * goes back to the real weather there, unless a manual override was pinned in Settings.
   */
  const switchCity = (to: GeoPlace) => {
    track('city_switch', { to: choiceFor(to)?.id ?? 'world' });
    if (!prefs.keepWeather) setPref('weather', 'live');
    jumpToCity(to);
  };

  // Top left: the time in the city, the weather, and the way into Settings.
  const nowBar = earth ? installNowBar({
    dayNight, imperial,
    working: () => {
      let total = chat.working.length + (activity?.active.length ?? 0);
      for (const a of ctx.agents.values()) if (a.status === 'running' || a.status === 'preparing') total++;
      return total;
    },
    openSettings: () => toggleSettings(), track,
    cities: () => cityList(),
    pickCity: (id) => { const c = CITY_CHOICES.find((x) => x.id === id); if (c) switchCity(c.place); },
    anywhere: () => openMap(false, { search0: true }),
    cityMap: { on: () => !!overlook?.active, open: () => { void toggleCityView(); } },
  }) : null;
  // Windows look out at the real city: interiors capture it into a cube map from inside the building.
  const cityView = makeCityView({
    renderer: engine.renderer, pmrem: engine.pmrem, scene: cityScene,
    hide: () => [robot.root, player.vehicleGroup],
    follow: () => [dayNight.dome.mesh, dayNight.stars],
    size: () => (engine.renderer.xr.isPresenting ? 256 : quality.low ? 256 : 512),
  });
  const ctx: GameCtx = {
    engine, input, player, interactions, labels, dayNight, repos, cityView,
    agents: new Map(agents.map((a) => [a.id, a])),
    residentOffice: (name) => (residents?.snapshot ?? []).filter((r) => (r.id.startsWith('sshcode:') || r.id.startsWith('chat:'))
      && r.site.repo.name === name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map((r) => ({
        id: r.id, name: r.name, title: r.title, waiting: r.phase === 'Waiting for input', seed: hashStr(r.id), accent: botAccent(r.provider, r.model), open: () => inspectResident(r.id),
        status: r.id.startsWith('chat:') ? (r.state === 'running' ? r.title : 'At the desk, in case you write back') : undefined,
      })),
    enterBuilding: (r) => enterBuilding(r),
    exitBuilding: (how) => exitBuilding(how),
  };

  // ---- Building doors & labels ----
  const siteByRepo = new Map<string, Site>(place.sites.map((s) => [s.repo.name, s]));
  const arrivals = new ProjectArrivals(place.world, labels);
  const timeline = new CityTimeline();
  const rewind = earth && !DEMO ? new CityRewind(labels) : null;
  const residents = earth ? new CityResidents(earth, place.world, labels, interactions, inspectResident, (home) => {
    void enterAgentApartment(home);
  }) : null;
  // The city as a map: wherever there is a real map under it, with or without agents living in it.
  const overlook = earth ? new CityOverlook(engine.camera, $('game') as HTMLCanvasElement, input, place.world, timeline, {
    meet: (resident) => { void meetResident(resident); },
    walk: (resident) => {
      if (!residents?.startWalk(resident.id)) toast(`No clear walk is available for <b>${esc(resident.name)}</b> right now.`);
    },
    details: (resident) => inspectResident(resident.id),
    meetup: (resident, kind) => {
      if (!residents?.planMeetup(resident.id, kind)) toast('No coworker or reachable meetup spot is available for this project right now.');
    },
    sites: () => (sitesHere() ? place.sites : []),
    describe: (spot) => {
      const s = spot.site;
      if (s) {
        const n = agentsByRepo().get(s.repo.name) ?? 0;
        return { title: s.repo.name, mark: markHtml(s.repo),
          sub: chatCity?.doorWords(s) ?? (n ? `${n} agent${n > 1 ? 's' : ''} working` : s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)) };
      }
      const area = earth.area(spot.point.x, spot.point.z);
      const street = place.locationName(spot.point.x, spot.point.z);
      return { title: street || area.place || place.title, sub: [street ? area.place : '', area.sub].filter(Boolean).join(', ') || place.title };
    },
    dropIn: (spot) => { void dropIn(spot); },
    // Your own project buildings open in the chat window (its list of projects, or the open chat), not in a card over the map.
    claim: (site) => {
      if (!board || !dock) return false;
      const own = chatCity?.isWorkplace(site) ?? false;
      if (dock.isOpen) {
        const project = own ? chatCity?.projectOf(site) : null;
        if (project) dock.openProject(project.id);
        return !!project;
      }
      boardTick = 0;
      // Picked on the map itself: the bar is aimed at its project (at the Chairman, for his building), cursor in the box.
      // Two folders on this computer carry its name: the bar asks which, by path, and sends nothing on a guess.
      // The folders on this computer are looked up on the first such pick; when they are in, `found` (below) aims the bar.
      if (!fromList) {
        dock.reveal();
        const to = siteTarget(site);
        if (to) dock.aim(to, { focus: true });
        else if (!site.repo.showcase && !chatCity?.isWorkplace(site) && !dock.pickFolder(site.repo.name) && dock.findFolders()) awaited = site.repo.name;
      }
      return true;
    },
  }, !!residents) : null;
  // The chat window shows the people picked on the map: the residents panel waits until asked for (Residents, in the chat).
  if (overlook && residents) overlook.autoRoster = false;
  // The projects in the chat window: on the map, under the chat bar, what is going on in each project, who is on it and what each is doing.
  // It goes into the window once the chat is set up (below); until then it waits in this holder.
  const boardHost = document.createElement('div');
  boardHost.className = 'city-board-host';
  /** The map is being moved from the list or the bar, not by a pick on the map itself. */
  let fromList = false;
  /** The building picked while the folders on this computer were still being looked up: it may turn out to have one. */
  let awaited: string | null = null;
  /** Show a building on the map as the one picked (none: put the pick away), without the bar being aimed again by it. */
  const showOnMap = (site: Site | null) => {
    if (!overlook) return;
    fromList = true;
    try { if (site) overlook.showSite(site); else overlook.clearPick(); } finally { fromList = false; }
    boardTick = 0;
  };
  /** The same name whatever its capitals and dashes. */
  const plainName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const siteNamedLike = (name: string) => siteByRepo.get(name) ?? [...siteByRepo.values()].find((x) => plainName(x.repo.name) === plainName(name)) ?? null;
  /** Who the bar talks to for a building: the Chairman for his, its project, or the folder on this computer that carries its name. */
  const siteTarget = (site: Site): BarTarget | null => {
    if (!chatCity || !dock) return null;
    if (chatCity.isHeadquarters(site)) return { kind: 'chair' };
    const own = chatCity.projectOf(site);
    if (own) return { kind: 'project', id: own.id };
    const folder = site.repo.showcase ? null : dock.folderNamed(site.repo.name);
    return folder ? { kind: 'folder', dir: folder.dir, name: site.repo.name } : null;
  };
  /** Who the bar talks to for a line of the list. */
  const lineTarget = (line: BoardProject | null | undefined): BarTarget | null => (!line?.aim ? null
    : line.aim.startsWith('p:') ? { kind: 'project', id: line.aim.slice(2) } : { kind: 'folder', dir: line.aim.slice(2), name: line.name });
  /** The building a line of the bar stands for ("p:<project>", "f:<folder>"), when it has one of its own here. */
  const lineSite = (line: string): Site | null => {
    if (!chatCity || !dock || !sitesHere()) return null;
    if (line.startsWith('p:')) { const site = chatCity.site(line.slice(2)); return site && chatCity.projectOf(site)?.id === line.slice(2) ? site : null; }
    const to = dock.target;
    return line.startsWith('f:') && to.kind === 'folder' ? siteNamedLike(to.name) : null;
  };
  const board: ProjectBoard | null = overlook && residents ? new ProjectBoard(boardHost, {
    open: (key, closed) => {
      const line = board?.lines.find((p) => p.key === (key ?? closed)) ?? null;
      showOnMap(key ? siteByRepo.get(key) ?? null : null);
      // The line picked is who the bar talks to from now on. Put away, the bar goes back to the Chairman.
      const to = lineTarget(line);
      if (key) { if (to) dock?.aim(to, { focus: true }); }
      else if (line?.aim && dock?.line === line.aim) dock.aim({ kind: 'chair' }, { focus: true });
    },
    follow: (id) => {
      overlook.watch(id);
      boardTick = 0;
      // One of your chats: what it last said opens under its line, and the bar answers it.
      if (id.startsWith('chat:')) dock?.aim({ kind: 'thread', id: id.slice(5) });
    },
    read: (thread) => { dock?.aim({ kind: 'thread', id: thread }, { toggle: true, focus: true }); boardTick = 0; },
    member: (id, action) => {
      if (id === MASTER) { if (action === 'meet') void visitMaster(); else dock?.openMaster(); return; }
      const r = residents.snapshot.find((x) => x.id === id);
      if (action === 'chat') { if (id.startsWith('chat:')) dock?.open(id.slice(5)); }
      else if (action === 'meet') { if (r) void meetResident(r); }
      else inspectResident(id);
    },
    project: (key, action) => {
      const line = board?.lines.find((p) => p.key === key) ?? null;
      const s = siteByRepo.get(key);
      const project = line?.aim?.startsWith('p:') ? chat.projects.find((p) => p.id === line.aim!.slice(2)) ?? null : null;
      // A new chat is started from the bar: it is aimed at the project, whatever waits there. Every chat it has is in the window.
      if (action === 'chat') { const to = lineTarget(line); if (to) dock?.aim(to, { fresh: true, focus: true }); boardTick = 0; }
      else if (action === 'all') { if (project) dock?.openProject(project.id); }
      else if (action === 'drop') { if (s) void dropIn({ point: s.top.clone(), site: s }); }
      else if (project && project.id !== 'general') {
        void chat.finishProject(project.id, action === 'finish').then(() => { tagNews = ''; boardTick = 0; }, (e: Error) => toast(esc(e.message)));
      }
    },
    point: (key) => { labels.hot = key ? `b:${key}` : null; },
  }) : null;
  const cssColor = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  /** The Chairman in lists and rooms: he has no body on the street, so he goes by this id rather than a resident's. */
  const MASTER = 'master';
  /** The color of the Chairman's bot: the model his chat runs on, or the one a new chat would get. */
  const masterAccent = () => {
    const t = chatCity?.masterThread();
    if (t) return chatAccent(t.id);
    const model = chat.model(null);
    return botAccent(model?.group ?? '', `${model?.label ?? ''} ${model?.id ?? ''}`);
  };
  /** The color of the bot that works a chat (which says whose model it runs on). */
  const chatAccent = (id: string) => {
    const body = residents?.snapshot.find((r) => r.id === `chat:${id}`);
    const t = chat.thread(id), model = t ? chat.model(t.model) : null;
    return body ? botAccent(body.provider, body.model) : botAccent(model?.group ?? '', `${model?.label ?? ''} ${t?.model ?? ''}`);
  };
  /** Where the panels over the map are on screen (the chat, the list of projects, the residents, the small map): tags keep out from under them. */
  function panelBoxes() {
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.ow-chat, .city-board, .city-view-roster, .ow-minimap, .ow-now')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden') boxes.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 });
    }
    return boxes;
  }
  /** When a chat last moved, in a word or two, for the end of its line. */
  const agoWords = (iso: string | null) => {
    const sec = iso ? Math.max(0, (Date.now() - Date.parse(iso)) / 1000) : NaN;
    if (!Number.isFinite(sec)) return 'Asleep';
    return sec < 50 ? 'Just now' : sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min ago` : sec < 86400 ? `${Math.round(sec / 3600)} h ago` : `${Math.round(sec / 86400)} d ago`;
  };
  const waits = (t: ChatThreadInfo) => t.unread && t.status !== 'running';
  /** A chat whose agent is not on duty, as a line under its project: what it was asked, and whether it answered. */
  const chatRow = (t: ChatThreadInfo): BoardMember => {
    const accent = chatAccent(t.id);
    const [doing, tone]: [string, BoardTone] = t.status === 'running' ? [t.lastAction || 'Working', 'work'] : t.status === 'error' ? ['Hit a problem', 'error'] : t.unread ? ['Replied', 'wait'] : [agoWords(t.finishedAt ?? t.updatedAt), 'rest'];
    return { id: `chat:${t.id}`, name: t.title, doing, tone, accent: cssColor(accent), kind: botFamily(accent), thread: t.id, idle: true };
  };
  /** A project's chats that are not listed yet: the ones that wait for you, then the latest, until the project shows four. */
  const moreChats = (projectId: string, have: BoardMember[]) => {
    const listed = new Set(have.map((m) => m.thread));
    const rest = chat.threads.filter((t) => t.projectId === projectId && t.id !== masterThreadId() && !listed.has(t.id))
      .sort((a, b) => Number(waits(b)) - Number(waits(a)) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    let room = 4 - have.filter((m) => m.thread && m.id !== MASTER).length;
    const out: BoardMember[] = [];
    for (const t of rest) {
      if (out.length >= 6 || (room <= 0 && !waits(t) && t.status !== 'running')) break;
      out.push(chatRow(t));
      room--;
    }
    return out;
  };
  /** How many of a project's chats have answered and wait to be read. */
  const repliesIn = (projectId: string) => chat.threads.filter((t) => t.projectId === projectId && t.id !== masterThreadId() && waits(t) && t.status !== 'error').length;
  /**
   * The lines of the list under the chat bar. `aimLine`: the line the bar talks to ("p:<project>", "f:<folder>"),
   * which is listed whatever goes on in it.
   */
  function boardProjects(aimLine: string | null = null): BoardProject[] | null {
    if (!residents) return null;
    const roster = residents.snapshot;
    const counts = agentsByRepo();
    const followed = overlook?.selected ? roster.find((r) => r.id === overlook.selected) ?? null : null;
    const busy: BoardProject[] = [], quiet: BoardProject[] = [], done: BoardProject[] = [];
    for (const s of sitesHere() ? place.sites : []) {
      const works = !!chatCity?.isWorkplace(s);
      const members: BoardMember[] = [];
      if (works) for (const c of chatCity!.crew(s, 8)) {
        // The Chairman is listed whatever he is doing: he is always at his desk, with his chat and the way in.
        if (c.master) { members.push({ id: MASTER, name: c.name, doing: c.doing, tone: c.tone, accent: cssColor(masterAccent()), kind: botFamily(masterAccent()), thread: c.id || null, visit: 'Stand before his desk' }); continue; }
        if (c.tone === 'rest') continue;
        const body = roster.find((r) => r.id === `chat:${c.id}`);
        const out = body && !['At work', 'Waiting for input', 'Sleeping'].includes(body.phase);
        members.push({ id: `chat:${c.id}`, name: c.name, doing: c.tone === 'way' && out ? body.phase : c.doing, tone: c.tone, accent: cssColor(botAccent(body?.provider ?? '', body?.model)), kind: botFamily(botAccent(body?.provider ?? '', body?.model)), thread: c.id });
      }
      // Agents started elsewhere (coding runs) who have a body in the city and are on this project now.
      for (const r of roster) {
        if (r.site !== s || r.id.startsWith('chat:') || r.phase === 'Sleeping' || r.phase === 'Walking around' || r.phase.endsWith(' home')) continue;
        const inside = r.phase === 'At work' || r.phase === 'Waiting for input';
        const tone: BoardTone = r.phase === 'Waiting for input' || r.state === 'waiting' ? 'wait' : inside ? 'work' : 'way';
        members.push({ id: r.id, name: r.name, doing: tone === 'wait' ? 'Waiting for you' : inside ? r.title || 'Working' : r.phase, tone, accent: cssColor(botAccent(r.provider, r.model)), kind: botFamily(botAccent(r.provider, r.model)), thread: null });
      }
      // The one you follow is listed under its project whatever it is doing, with what you can do with it.
      if (followed && followed.site === s) {
        let m = members.find((x) => x.id === followed.id);
        if (!m) {
          m = { id: followed.id, name: followed.name, doing: followed.phase, tone: 'rest', accent: cssColor(botAccent(followed.provider, followed.model)), kind: botFamily(botAccent(followed.provider, followed.model)), thread: followed.id.startsWith('chat:') ? followed.id.slice(5) : null };
          members.push(m);
        }
        m.meet = followed.indoors ? 'Enter meeting room' : 'Meet at street level';
      }
      const hq = works && chatCity!.isHeadquarters(s);
      // The Chairman at work is said on his own line, over the list: he is not counted among those working in his building.
      const n = Math.max(0, (counts.get(s.repo.name) ?? 0) - (hq && chatCity!.masterThread()?.status === 'running' ? 1 : 0));
      const own = works ? chatCity!.projectOf(s) : null;
      // A building that carries the name of a folder on this computer can be talked to, though it is not a project yet.
      // When several folders carry its name, it is the one picked by hand in the bar.
      const barTo = dock?.target;
      const folder = own || hq || s.repo.showcase ? null
        : barTo?.kind === 'folder' && plainName(barTo.name) === plainName(s.repo.name) ? barTo.dir : dock?.folderNamed(s.repo.name)?.dir ?? null;
      const aim = own ? `p:${own.id}` : folder ? `f:${folder}` : undefined;
      const replies = own ? repliesIn(own.id) : 0;
      if (!members.length && !works && !n && !(aim && aim === aimLine)) continue;
      // The Chairman has his own line over the list: his building is listed for the others in it, never for him alone.
      const crew = hq ? members.filter((m) => m.id !== MASTER) : members;
      const progress = works && !hq ? chatCity!.progress(s) : null;
      const lead = crew.find((m) => m.tone === 'work') ?? crew[0];
      const over = works && !members.length && !n && !!chatCity!.finished(s);
      let tone: BoardTone = progress?.tone ?? (n ? 'work' : lead?.tone ?? 'rest');
      // The line's right end: the same news in a word or two, so the list reads down like a table.
      const hands = Math.max(n, crew.filter((m) => m.tone === 'work').length);
      let brief = tone === 'error' ? 'Hit a problem'
        : tone === 'work' ? (hands > 1 ? `${hands} working` : lead?.thread && lead.tone === 'work' ? lead.doing : 'Working')
        : tone === 'wait' ? (lead?.doing === 'At the desk' || lead?.doing === 'Finished' ? lead.doing : 'Waiting for you')
        : tone === 'way' ? 'On the way'
        : over ? 'Finished' : hq ? 'The Chairman is in' : folder ? (/Windows/.test(navigator.userAgent) ? 'On this PC' : 'On this Mac') : 'Nobody in';
      // An answer that waits to be read comes first, and keeps the project listed after its agent has gone home.
      if (replies && tone !== 'error') { tone = 'wait'; brief = replies > 1 ? `${replies} replied` : 'Replied'; }
      const rows = own ? [...members, ...moreChats(own.id, members)] : members;
      (members.length || replies ? busy : over ? done : quiet).push({
        key: s.repo.name, name: s.repo.name, mark: markHtml(s.repo), members: rows, finished: over, brief,
        chat: !!aim, aim, finish: own && own.id !== 'general' ? (own.finishedAt ? 'reopen' : 'finish') : undefined,
        words: replies ? brief : progress?.words ?? (n ? `${n} working` : lead ? `${lead.name}: ${lead.doing}` : over ? 'Finished' : hq ? 'The Chairman is in' : folder ? (/Windows/.test(navigator.userAgent) ? 'A folder on this PC. Its first message makes it a project.' : 'A folder on this Mac. Its first message makes it a project.') : 'Nobody in'),
        tone,
      });
    }
    const byName = (a: BoardProject, b: BoardProject) => a.name.localeCompare(b.name);
    const all = [...busy.sort(byName), ...quiet.sort(byName), ...done.sort(byName)];
    // A building picked on the map that is not one of your projects opens in the window all the same: what it is, and the way in.
    const picked = overlook?.pickedSite;
    if (picked && !all.some((p) => p.key === picked.repo.name)) {
      const words = picked.repo.showcase ? visitWord(picked.repo) : tierWord(picked.repo);
      all.push({ key: picked.repo.name, name: picked.repo.name, mark: markHtml(picked.repo), members: [], brief: words, words, tone: 'rest', place: true });
    }
    // Projects with no building of their own here (it is still going up, or the map is of another place): the ones
    // with work or an answer in them, and the one the bar talks to.
    const sited = new Set(all.map((p) => p.aim));
    for (const p of chat.projects) {
      const aim = `p:${p.id}`;
      if (sited.has(aim)) continue;
      const mine = chat.threads.filter((t) => t.projectId === p.id && t.id !== masterThreadId());
      const working = mine.filter((t) => t.status === 'running'), replies = repliesIn(p.id), failed = mine.some((t) => waits(t) && t.status === 'error');
      if (aim !== aimLine && (p.missing || p.finishedAt || (!working.length && !replies && !failed))) continue;
      const tone: BoardTone = failed ? 'error' : replies ? 'wait' : working.length ? 'work' : 'rest';
      const brief = failed ? 'Hit a problem' : replies ? (replies > 1 ? `${replies} replied` : 'Replied') : working.length > 1 ? `${working.length} working` : working.length ? working[0].lastAction || 'Working' : mine.length ? 'Nobody in' : 'No chats yet';
      all.push({
        key: aim, name: p.name, mark: markHtml(chatRepo(p)), members: moreChats(p.id, []), brief, words: brief, tone, chat: true, aim, nowhere: true,
        finished: !!p.finishedAt && !working.length, finish: p.id !== 'general' ? (p.finishedAt ? 'reopen' : 'finish') : undefined,
      });
    }
    // The folder the bar talks to, when no building carries its name: its first message makes it a project.
    const to = dock?.target;
    if (aimLine?.startsWith('f:') && to?.kind === 'folder' && !sited.has(aimLine)) {
      all.push({ key: aimLine, name: to.name, mark: markHtml(siteNamedLike(to.name)?.repo ?? chatRepo({ id: '', name: to.name, dir: to.dir })), members: [], brief: (/Windows/.test(navigator.userAgent) ? 'On this PC' : 'On this Mac'), words: (/Windows/.test(navigator.userAgent) ? 'A folder on this PC. Its first message makes it a project.' : 'A folder on this Mac. Its first message makes it a project.'), tone: 'rest', chat: true, aim: aimLine, nowhere: true });
    }
    return all;
  }
  let streetFirstPerson = false;
  cityScene.add(arrivals.group);
  if (residents) cityScene.add(residents.group);
  if (rewind) cityScene.add(rewind.group);
  function readCityInbox(): InboxSource {
    return { ssh: activity, native: ctx.agents.values(), openNative: (id) => openReview(id), refresh: () => { void refreshSshcode(); } };
  }
  const activityKeys = new Map<string, string>();
  let activityCounts = new Map<string, number>();
  const indexActivity = () => {
    activityKeys.clear();
    activityCounts = new Map();
    for (const project of activity?.projects ?? []) activityKeys.set(project.id, projectKey(project, repos));
    for (const run of activity?.active ?? []) {
      const name = activityBuilding(run);
      if (name) activityCounts.set(name, (activityCounts.get(name) ?? 0) + 1);
    }
  };
  function activityBuilding(run: SshcodeRun) {
    const name = activityKeys.get(run.projectId);
    const site = name && siteByRepo.get(name);
    if (site && !site.repo.showcase) return site.repo.name;
    return siteByRepo.get('Open Work')?.repo.name;
  }
  indexActivity();
  const nativeWork = (repo: string) => { let n = 0; for (const a of ctx.agents.values()) if (a.repo === repo && (a.status === 'running' || a.status === 'preparing' || a.status === 'needs_input')) n++; return n; };
  // Chats in the city: who is on duty where, which windows are lit and which doors are locked.
  const chatCity = new ChatCity({
    scene: cityScene, sites: () => siteByRepo, residents: () => residents?.snapshot ?? null, night: () => dayNight.night, master: masterThreadId,
    otherWork: (site) => (activityCounts.get(site.repo.name) ?? 0) + nativeWork(site.repo.name),
  });
  const agentsByRepo = () => {
    const m = new Map(activityCounts);
    for (const a of ctx.agents.values()) if (a.status === 'running' || a.status === 'preparing') m.set(a.repo, (m.get(a.repo) ?? 0) + 1);
    for (const [name, n] of chatCity?.counts() ?? []) m.set(name, (m.get(name) ?? 0) + n);
    return m;
  };
  const sitesHere = () => !earth || earth.atHome;
  const LABEL_DIST = { landmark: 1400, tower: 800, midrise: 320, small: 160 } as const;
  function addCityInteractions() {
    interactions.clear();
    if (!sitesHere()) { labels.clear(); return; }
    for (const s of place.sites) interactions.add(doorOf(s));
    refreshCityLabels();
  }
  /** The prompt at a project's door. A workplace nobody is in is locked: you have the key. */
  function doorOf(s: Site) {
    const words = chatCity?.doorWords(s) ?? null;
    return {
      id: `door:${s.repo.name}`, position: s.approach, radius: s.repo.tier === 'landmark' ? 6 : 4.5,
      label: `${chatCity?.locked(s) ? 'Unlock' : s.repo.sshcodeProject ? 'View activity at' : s.repo.showcase ? 'Visit' : 'Enter'} ${s.repo.name}`,
      sub: words ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)),
      action: () => enterBuilding(s.repo),
    };
  }
  if (chatCity) chatCity.onChange = () => {
    if (interior || generic || busy || !sitesHere()) return;
    for (const s of place.sites) interactions.add(doorOf(s));
    refreshCityLabels();
  };
  function refreshCityLabels() {
    labels.clear();
    if (!sitesHere()) return;
    const busy = agentsByRepo();
    const onMap = !!overlook?.active;
    const workplaces = new Set(onMap ? chatCity?.workplaces() ?? [] : []);
    for (const s of place.sites) {
      const n = busy.get(s.repo.name) ?? 0;
      if (onMap) {
        // From above: a building with work in it gets a tag you can read from any height, and so does a chat
        // project's office while someone is at the desk. The rest are named quietly as you come closer, so
        // the buildings and their windows stay in view. The door signs belong to the street.
        // A chat project's tag carries the news from inside: what is being done, who is on the way, who is waiting for you.
        const works = workplaces.has(s), open = works && !chatCity!.locked(s);
        const progress = works ? chatCity!.progress(s) : null;
        const live = !!progress || n > 0;
        const done = works && !live && !!chatCity!.finished(s);
        const words = progress ? esc(progress.words) : n ? `${n} working` : done ? 'Finished' : open ? (chatCity!.isHeadquarters(s) ? 'The Chairman is in' : 'Open') : '';
        // Once inside, the task follows the agent to the building's label.
        const desk = prefs.taskBubbles && progress?.tone === 'work' ? chatCity.crew(s).find(c => c.tone === 'work') : null;
        const update = desk ? `<span class="task-copy">${esc(taskBubble(desk.title))}</span>` : '';
        // Every project wears its mark (its logo, or its initials on its own color: city/marks.ts), the same one its roof is banded in.
        labels.set(`b:${s.repo.name}`, new THREE.Vector3(s.top.x, s.top.y + 6, s.top.z), `${markHtml(s.repo)}${desk ? `<b>${esc(s.repo.name)}</b>` : esc(s.repo.name)}${words ? `<small>${desk ? esc(desk.doing) : words}</small>` : ''}${update}`,
          { maxDist: live || open ? 1e6 : LABEL_DIST[s.repo.tier] * (s.repo.showcase ? 2 : 3.5), cls: `project ${desk ? 'task-bubble ' : ''}${progress ? `agent tone-${progress.tone}` : n ? 'agent' : done ? 'quiet done' : open ? 'workplace' : 'quiet'}`, rank: live ? 5 : open ? 4 : works ? 2 : s.repo.showcase ? 0 : 1 });
        continue;
      }
      labels.set(`b:${s.repo.name}`, new THREE.Vector3(s.top.x, s.top.y + 10, s.top.z),
        `${esc(s.repo.name)}${s.repo.showcase ? '<small>Public project</small>' : ''}${n ? `<small style="color:var(--good)">⚙ ${n} agent${n > 1 ? 's' : ''} working</small>` : ''}`,
        { maxDist: LABEL_DIST[s.repo.tier], minDist: 30, cls: n ? 'agent' : '' });
      labels.set(`d:${s.repo.name}`, s.door.clone().add(new THREE.Vector3(0, 7.2, 0)).addScaledVector(s.doorOut, 1), `${esc(s.repo.name)}<small>${esc(chatCity?.doorWords(s) ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)))}</small>`, { maxDist: 40 });
    }
  }
  addCityInteractions();
  if (earth) earth.onRebase = () => { chatCity?.reset(); if (!interior && !generic) addCityInteractions(); };
  // Long flights re-center the world under you: carry the player (and their ride) across.
  if (earth) earth.onShift = (map) => { player.shift(map); xrShift?.(map); };
  let xrShift: ((map: (v: THREE.Vector3) => void) => void) | null = null;
  // The state of the work on the buildings: CI beacons, lit floors, releases, commits, walk-by news.
  const partsNear = earth ? (x: number, z: number, r: number) => earth.footprintsNear(x, z, r).map((n) => ({ ring: n.ring, base: n.fp.base, top: n.fp.top, cx: n.cx, cz: n.cz })) : undefined;
  const cityPulse = installCityPulse({ sites: place.sites, scene: cityScene, camera: engine.camera, agents: () => ctx.agents, otherAgents: () => activityCounts, visible: sitesHere, night: () => dayNight.night, partsNear });
  // Which offices have their lights on: a project's building is dark until someone is working in it, then
  // its windows come on (city/worklight.ts). The public projects of a city without yours keep the city's own lights.
  let officesDrawn = '', officesTimer = 0, outlinesTimer = 0;
  function updateOffices(dt: number, fromAbove: boolean) {
    // From above, the rest of the city turns its own lights down so the offices at work are the brightest
    // thing in view (only where there are offices to tell apart: a city of public projects keeps its evening).
    const quiet = fromAbove && workLight.uBox.value.w > 0 ? 1 : 0;
    workLight.uQuiet.value += (quiet - workLight.uQuiet.value) * (1 - Math.exp(-dt * 3));
    updateWorkLight(dt);
    outlinesTimer -= dt;
    if ((officesTimer -= dt) > 0) return;
    officesTimer = 0.5;
    const here = !!earth && sitesHere();
    showOffices(here);
    if (!here) return;
    const own = [...siteByRepo.values()].filter((site) => !site.repo.showcase);
    // The outlines can grow while the map around a tower loads (its other parts arrive), and projects can
    // move in: they are looked up again every few seconds.
    if (outlinesTimer <= 0) {
      outlinesTimer = 4;
      const offices = own.map((site) => ({ name: site.repo.name, rings: towerParts(site, partsNear).map((part) => part.ring) }));
      const drawn = offices.map((o) => `${o.name}:${o.rings.length}:${o.rings.reduce((n, ring) => n + ring.length, 0)}`).join('|');
      if (drawn !== officesDrawn) { officesDrawn = drawn; setOffices(offices); }
    }
    for (const site of own) {
      const name = site.repo.name;
      // Coding agents count from the moment they start; a chat's agent turns the lights on when it walks in.
      setWorking(name, 'agents', Math.max(pulse.get(name)?.activeAgents ?? 0, (activityCounts.get(name) ?? 0) + nativeWork(name)));
      setWorking(name, 'chats', chatCity?.lit(site) ?? 0);
    }
  }

  // ---- Live agents ---- (the web demo has no socket to ask: its chats are played inside the page, chat/demoBackend.ts)
  if (!DEMO) connectLive();
  onLive((msg) => {
    if (msg.type !== 'agent:update') return;
    const prev = ctx.agents.get(msg.agent.id);
    ctx.agents.set(msg.agent.id, msg.agent);
    if (prev?.status !== msg.agent.status) {
      const site = siteByRepo.get(msg.agent.repo);
      if (residents) syncResidents();
      else if (site && msg.agent.status === 'running' && (!prev || prev.status === 'preparing')) {
        arrivals.start(`native:${msg.agent.id}`, msg.agent.name, site);
      }
      if (msg.agent.status === 'done' || msg.agent.status === 'error' || msg.agent.status === 'stopped') arrivals.stop(`native:${msg.agent.id}`);
      if (msg.agent.status === 'done') toast(`<b>${esc(msg.agent.name)}</b> finished in <b>${esc(msg.agent.repo)}</b> · ${msg.agent.filesChanged.length} files changed`, 8000);
      if (msg.agent.status === 'error') toast(`<b>${esc(msg.agent.name)}</b> hit an error in ${esc(msg.agent.repo)}`, 8000);
      // Not while a door is opening either: the city's labels would follow you inside.
      if (!interior && !generic && !busy) refreshCityLabels();
    }
  });

  // ---- Interiors ----
  let interior: Interior | null = null;
  let lastDoor: Site | null = null;
  let busy = false;
  async function fade(on: boolean) {
    $('fade').classList.toggle('on', on);
    await new Promise((r) => setTimeout(r, 460));
  }
  async function enterBuilding(repo: Repo) {
    if (busy || interior) return;
    if (generic) await exitGeneric('door', 0);
    if (repo.sshcodeProject) {
      const site = siteByRepo.get(repo.name);
      if (site) showActivity(site);
      return;
    }
    if (repo.chatProject) {
      const site = siteByRepo.get(repo.name);
      if (site) enterResidentOffice(site);
      return;
    }
    busy = true;
    lastDoor = siteByRepo.get(repo.name) ?? null;
    if (repo.showcase) track('showcase_entered', { repo: repo.name });
    if (player.vehicle !== 'foot') player.setVehicle('foot');
    await fade(true);
    try {
      interactions.clear();
      labels.clear();
      const s = lastDoor;
      const it = await buildInterior(ctx, repo, s ? { capture: cityView, origin: s.door.clone(), yaw: Math.atan2(-s.doorOut.x, -s.doorOut.z), footprint: (s as Site & { fp?: { ring: number[] } }).fp?.ring } : undefined);
      interior = it;
      cityScene.remove(robot.root);
      it.scene.add(robot.root);
      engine.setScene(it.scene);
      labels.occluder = null;
      player.setWorld(it.world, it.spawn, it.spawnFacing);
      ambience.indoor = true;
    } catch (e) {
      console.error(e);
      toast(`Couldn't open ${esc(repo.name)}: ${esc((e as Error).message)}`);
      addCityInteractions();
    }
    await fade(false);
    busy = false;
  }
  async function exitBuilding(how: 'door' | 'roof' = 'door') {
    if (busy || !interior) return;
    busy = true;
    await fade(true);
    interior.dispose();
    interior.scene.remove(robot.root);
    interior = null;
    cityScene.add(robot.root);
    engine.setScene(cityScene);
    labels.occluder = cityOccluder;
    const s = lastDoor;
    const at = s ? s.approach.clone().addScaledVector(s.doorOut, 2) : place.spawn;
    const facing = s ? Math.atan2(s.doorOut.x, s.doorOut.z) : 0;
    player.setWorld(place.world, at, facing);
    if (how === 'roof' && s) {
      // Out of the lift onto the roof of the tower.
      player.position.set(s.top.x, s.top.y + 0.6, s.top.z);
      player.mode = 'air';
      player.vel.set(0, 0, 0);
    }
    addCityInteractions();
    ambience.indoor = false;
    await fade(false);
    busy = false;
  }

  // ---- Every other building: walk up to a wall and press E ----
  let generic: { it: GenericInterior; hit: BuildingHit } | null = null;
  /** The project whose office you are standing in (null in any other room). */
  let officeSite: Site | null = null;
  const KIND_WORD: Record<string, string> = { house: 'house', apartments: 'apartments', office: 'offices', shop: 'shop', mall: 'mall', church: 'church', warehouse: 'warehouse', tower: 'tower' };
  const kindOf = (hit: BuildingHit) => {
    const cls = hit.fp.poi?.cls ?? '';
    if (cls === 'place_of_worship') return 'church' as const;
    if (cls === 'mall' || cls === 'department_store') return 'mall' as const;
    if (['shop', 'grocery', 'clothing_store', 'bakery', 'books', 'convenience'].includes(cls)) return 'shop' as const;
    return guessKind({ height: hit.fp.h, area: hit.fp.area, country: earth?.country, name: hit.fp.poi?.name });
  };
  let doorHit: BuildingHit | null = null, doorTimer = 0;
  function updateGenericDoor(dt: number) {
    doorTimer -= dt;
    if (doorTimer > 0 || !earth) return;
    doorTimer = 0.25;
    const hit = !interior && !generic && !busy && player.vehicle === 'foot' && player.mode === 'walk' ? earth.buildingNear(player.position.x, player.position.z, 1.6) : null;
    // Only when you're facing the wall.
    const facingWall = hit && Math.sin(player.facing) * -hit.out.x + Math.cos(player.facing) * -hit.out.z > 0.35;
    if (!facingWall) { if (doorHit) { interactions.remove('door:generic'); doorHit = null; } return; }
    if (doorHit && doorHit.fp.key === hit.fp.key && doorHit.wall === hit.wall) return;
    doorHit = hit;
    const kind = kindOf(hit);
    interactions.add({
      id: 'door:generic', position: hit.point.clone().addScaledVector(hit.out, 0.8), radius: 2.4,
      label: `Go inside${hit.fp.poi ? ` ${hit.fp.poi.name}` : ''}`, sub: hit.fp.poi ? KIND_WORD[kind] : `${KIND_WORD[kind]} · ${Math.max(1, Math.round(hit.fp.h / 3.3))} floors`,
      action: () => { void enterGeneric(hit); },
    });
  }
  function genericInteractions() {
    interactions.clear();
    if (generic) for (const i of generic.it.interactions()) interactions.add(i);
  }
  /** Name and task over every agent in the room you're standing in. */
  const tagged = new Set<string>();
  function tagOccupants() {
    const spots = generic?.it.occupantSpots?.() ?? [];
    const seen = new Set<string>();
    for (const spot of spots) {
      if (spot.id === MASTER) {
        const t = chatCity?.masterThread();
        const doing = t?.status === 'running' ? t.lastAction || 'Working' : t?.status === 'error' ? 'Hit a problem' : t?.unread ? 'Done, waiting for you' : 'At his desk';
        seen.add(`room:${MASTER}`);
        labels.set(`room:${MASTER}`, new THREE.Vector3(spot.position.x, spot.position.y + 2.3, spot.position.z),
          `${esc(chairName())}<small>${esc((t?.title ?? 'Ask him anything').slice(0, 48))}</small><small>${esc(doing.slice(0, 48))}</small>`, { cls: 'agent', maxDist: 22 });
        continue;
      }
      const r = residents?.snapshot.find((x) => x.id === spot.id);
      if (!r) continue;
      const key = `room:${spot.id}`;
      seen.add(key);
      const t = threadOf(r.id) ? chat.thread(threadOf(r.id)!) : null;
      const doing = r.phase === 'Sleeping' ? 'Asleep' : t ? (t.status === 'running' ? t.lastAction || 'Working' : 'At the desk') : r.phase;
      labels.set(key, new THREE.Vector3(spot.position.x, spot.position.y + (r.phase === 'Sleeping' ? 1.3 : 2.15), spot.position.z),
        `${esc(r.name)}<small>${esc(r.title.slice(0, 48))}</small><small>${esc(doing.slice(0, 48))}</small>`, { cls: 'agent', maxDist: 18 });
    }
    for (const key of tagged) if (!seen.has(key)) labels.remove(key);
    tagged.clear();
    for (const key of seen) tagged.add(key);
  }
  async function enterGeneric(hit: BuildingHit, kindOverride?: ReturnType<typeof kindOf>, make?: () => GenericInterior,
    activityRoom?: { name: string; occupants: NonNullable<BuildingInfo['occupants']> }) {
    if (busy || interior || generic) return;
    busy = true;
    await fade(true);
    try {
      const f = hit.fp;
      const ring = f.ring.map((v, i) => v - (i % 2 ? f.cz : f.cx));
      const it = make ? make() : buildGenericInterior({ key: f.key, ring, height: f.h, kind: kindOverride ?? kindOf(hit), name: activityRoom?.name ?? f.poi?.name, poi: activityRoom ? undefined : f.poi, occupants: activityRoom?.occupants, doorWall: hit.wall, seed: f.key, country: earth?.country, view: { capture: cityView, origin: new THREE.Vector3(f.cx, hit.point.y, f.cz), yaw: 0, footprint: hit.ring }, pmrem: engine.pmrem, sun: dayNight.sun, lite: engine.renderer.xr.isPresenting });
      generic = { it, hit };
      interactions.remove('door:generic'); doorHit = null;
      labels.clear();
      cityScene.remove(robot.root, player.vehicleGroup);
      it.scene.add(robot.root);
      engine.setScene(it.scene);
      labels.occluder = null;
      player.setWorld(it.world, it.spawn, it.spawnFacing);
      it.onInteractionsChanged = genericInteractions;
      it.onExit = (how, floor) => { void exitGeneric(how, floor); };
      genericInteractions();
      ambience.indoor = true;
      track('generic_entered', { kind: it.kind, floors: it.floors });
    } catch (e) {
      console.error(e);
      toast(`Couldn't go inside: ${esc((e as Error).message)}`);
      generic = null;
    }
    await fade(false);
    busy = false;
  }
  async function exitGeneric(how: 'door' | 'window' | 'roof', floor: number) {
    if (!generic || busy) return;
    busy = true;
    await fade(true);
    const { it, hit } = generic;
    const yInside = player.position.y; // the floor you're on, in the interior's coordinates (ground floor = 0)
    generic = null;
    officeSite = null;
    it.scene.remove(robot.root);
    it.dispose();
    cityScene.add(robot.root, player.vehicleGroup);
    engine.setScene(cityScene);
    labels.occluder = cityOccluder;
    const out = hit.point.clone().addScaledVector(hit.out, 1.6);
    player.setWorld(place.world, out, Math.atan2(hit.out.x, hit.out.z));
    if (how === 'roof') {
      // Up the lift and out onto the roof.
      let sx = 0, sz = 0;
      for (let i = 0; i < hit.ring.length; i += 2) { sx += hit.ring[i]; sz += hit.ring[i + 1]; }
      const k = hit.ring.length / 2;
      player.position.set(sx / k, hit.fp.top + 0.6, sz / k);
      player.mode = 'air';
      player.vel.set(0, 0, 0);
    } else if (how === 'window' && floor > 0) {
      // Out the window: you're in the air outside that floor. Hold Space for the thrusters.
      player.position.y = hit.fp.base + Math.max(yInside, floor * 3) + 0.5;
      player.mode = 'air';
      player.vel.set(hit.out.x * 3, 2, hit.out.z * 3);
    }
    addCityInteractions();
    ambience.indoor = false;
    await fade(false);
    busy = false;
  }

  /** Drop into any spot on Earth (streams it in behind a fade). */
  async function dropAt(lat: number, lon: number, name: string) {
    if (!earth || busy) return;
    overlook?.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    busy = true;
    await fade(true);
    const t = toast(`Flying to <b>${esc(name)}</b>…`, 60000);
    try {
      const pos = await earth.teleport(lat, lon, (m) => { if (t) t.innerHTML = esc(m); });
      player.setWorld(place.world, pos, player.facing);
      if (haversine(earth.home, { lat, lon }) > 2000) track('explore_teleport', { km: Math.round(haversine(earth.home, { lat, lon }) / 1000) });
    } catch (e) {
      toast(`Couldn't get there: ${esc((e as Error).message)}`);
    }
    t?.remove();
    await fade(false);
    busy = false;
  }
  const siteGeo = (s: Site) => earth!.frame.toGeo(s.approach.x, s.approach.z);
  const setWaypoint = (s: Site) => {
    if (earth) {
      const g = earth.atHome ? siteGeo(s) : null;
      waypoint = g ? { ...g, name: s.repo.name } : null;
      if (!g) { toast(`<b>${esc(s.repo.name)}</b> is back home. Use <b>Go</b> to fly there.`); return; }
    } else minimap!.waypoint = { x: s.approach.x, z: s.approach.z, name: s.repo.name };
    toast(`Waypoint set: <b>${esc(s.repo.name)}</b>`);
  };
  /**
   * Where to stand outside a door: 6 m out on the street if that's open, else the nearest open spot in
   * front of it (not inside a wall, on top of a canopy or in water). Faces the door.
   */
  /** Open ground to stand on: not inside a wall, on top of a canopy or in water. */
  const standable = (x: number, z: number) => {
    const w = player.world;
    const g = w.groundY(x, z);
    if (w.water && !Number.isNaN(w.water(x, z))) return false;
    if (w.colliders.topBelow(x, z, g + 400) > g + 0.6) return false;
    const p = new THREE.Vector3(x, g + 0.1, z);
    w.colliders.resolve(p, 0.9);
    return Math.hypot(p.x - x, p.z - z) < 0.05;
  };
  const doorstep = (s: Site) => {
    const clear = standable;
    const side = new THREE.Vector3(-s.doorOut.z, 0, s.doorOut.x);
    let at: THREE.Vector3 | null = null;
    search: for (const d of [6, 5, 7, 4, 8, 3.5, 9, 3, 10, 2.5]) for (const l of [0, 1.5, -1.5, 3, -3]) {
      const p = s.approach.clone().addScaledVector(s.doorOut, d).addScaledVector(side, l);
      if (clear(p.x, p.z)) { at = p; break search; }
    }
    at ??= s.approach.clone().addScaledVector(s.doorOut, 2.5);
    return { at, facing: Math.atan2(s.door.x - at.x, s.door.z - at.z) };
  };
  const travelTo = async (s: Site) => {
    overlook?.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    if (earth && !earth.atHome) await dropAt(earth.home.lat, earth.home.lon, 'home');
    await fade(true);
    const { at, facing } = doorstep(s);
    player.setWorld(player.world, at, facing);
    waypoint = null;
    if (minimap) minimap.waypoint = null;
    await fade(false);
  };

  /** The nearest open ground to a point picked on the map (a roof puts you on the street beside it). */
  const landing = (p: THREE.Vector3) => {
    for (let r = 0; r <= 90; r += 3) {
      const steps = r ? Math.max(8, Math.round(r * 1.6)) : 1;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        if (standable(x, z)) return new THREE.Vector3(x, player.world.groundY(x, z), z);
      }
    }
    return p.clone();
  };
  /** Which way to look from a spot on the street: down the longest open run (the street, not the wall beside you). */
  const openHeading = (at: THREE.Vector3, prefer: number) => {
    let best = prefer, far = -1;
    for (let k = 0; k < 12; k++) {
      const a = prefer + (k * Math.PI) / 6;
      let run = 0;
      while (run < 72 && standable(at.x + Math.sin(a) * (run + 4), at.z + Math.cos(a) * (run + 4))) run += 4;
      // The way the map was facing wins a tie.
      if (run > far) { far = run; best = a; }
    }
    return best;
  };
  /** From the map into the street: the camera dives to the spot, and you are standing there. */
  async function dropIn(spot: MapSpot) {
    if (!overlook?.active || !earth || busy || !sitesHere()) return;
    busy = true;
    try {
      await overlook.dive(spot.site ? spot.site.approach : spot.point);
      await fade(true);
      let at: THREE.Vector3, facing = overlook.heading;
      if (spot.site) ({ at, facing } = doorstep(spot.site));
      else {
        const g = earth.frame.toGeo(spot.point.x, spot.point.z);
        at = landing(await earth.teleport(g.lat, g.lon));
        facing = openHeading(at, facing);
      }
      player.setVehicle('foot');
      player.setWorld(place.world, at, facing);
      overlook.close();
      streetFirstPerson = true;
      waypoint = null;
      track('map_drop_in', { kind: spot.site ? 'project' : 'street' });
      // The way back is a key now: say so the first few times.
      const told = Number(localStorage.getItem('ow.map.back')) || 0;
      if (told < 3) {
        localStorage.setItem('ow.map.back', String(told + 1));
        toast(`You are on the street. Press <b>${keymap.label('city-view')}</b> for the city map.`, 7000);
      }
    } catch (e) {
      toast(`Couldn't land there: ${esc((e as Error).message)}`);
    }
    await fade(false);
    busy = false;
  }

  let replayId = 0;
  function officeHit(site: Site) {
    const out = site.door.clone().addScaledVector(site.doorOut, .45);
    const hit = earth?.buildingNear(out.x, out.z, 1);
    const fp = (site as Site & { fp?: { key: number } }).fp;
    return hit && (!fp || hit.fp.key === fp.key) ? hit : null;
  }
  function enterResidentOffice(site: Site, arrive: 'door' | 'desk' = 'door'): Promise<void> {
    if (!site.repo.sshcodeProject && !site.repo.chatProject) return enterBuilding(site.repo);
    const hit = officeHit(site);
    if (!hit) {
      toast(`The office entrance for <b>${esc(site.repo.name)}</b> is unavailable in this neighborhood.`);
      if (site.repo.sshcodeProject) showActivity(site);
      return Promise.resolve();
    }
    const atDesks = () => (residents?.snapshot ?? []).filter((r) =>
      r.site.repo.name === site.repo.name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map(asRoomOccupant);
    // The Chairman's building is his boardroom: he is at his desk, whoever else works here sits at the board table.
    const room = chatCity?.isHeadquarters(site)
      ? enterGeneric(hit, 'office', () => buildBoardroom({
        people: () => [masterOccupant(), ...atDesks()], arrive, pmrem: engine.pmrem, lite: engine.renderer.xr.isPresenting,
        glow: (strength) => { engine.bloom.strength = strength; }, title: `${site.repo.name} · The Boardroom`,
      }))
      : enterGeneric(hit, 'office', undefined, { name: site.repo.name, occupants: { kind: 'working', list: atDesks } });
    return room.then(() => { officeSite = generic ? site : null; });
  }
  const masterOccupant = () => {
    const t = chatCity?.masterThread() ?? null;
    const working = t?.status === 'running', fresh = !working && !!t?.unread;
    return {
      id: MASTER, name: chairName(), seed: 11, action: () => dock?.openMaster(), task: t?.title ?? 'Ask him anything', accent: masterAccent(),
      waiting: fresh, resting: !working && !fresh, label: 'Speak to the Chairman', lead: true,
      listening: voice?.state.phase === 'listening', talking: !!voice?.state.talking,
    };
  };
  /** Go and stand before the Chairman's desk: across town if need be, then through his door. */
  async function visitMaster() {
    const site = chatCity?.headquarters();
    if (!site) { toast("The Chairman's office is not on this map."); return; }
    if (busy || photo.active) return;
    closePanel();
    if (generic && officeSite === site) { dock?.openMaster(); return; }
    streetFirstPerson = true;
    await travelTo(site);
    await enterResidentOffice(site, 'desk');
    track('chairman_visited', {});
  }
  const asRoomOccupant = (r: ResidentInfo) => ({
    id: r.id, name: r.name, seed: hashStr(r.id), action: () => inspectResident(r.id), task: r.title,
    accent: botAccent(r.provider, r.model), waiting: r.phase === 'Waiting for input',
    // One of your chats opens as the chat it is; an agent started elsewhere has a page of its own.
    label: threadOf(r.id) ? undefined : `Check on ${r.name}`,
  });
  function showActivity(site: Site) {
    openProjectActivity(site.repo.name, () => {
      const matches = (run: SshcodeRun) => activityBuilding(run) === site.repo.name;
      return { active: activity?.active.filter(matches) ?? [], recent: activity?.recent.filter(matches) ?? [] };
    }, (run) => {
      void travelTo(site).then(() => arrivals.start(`replay:${++replayId}`, run.provider, site, .5));
    }, earth ? () => {
      void travelTo(site).then(() => enterResidentOffice(site));
    } : undefined);
  }

  const startedAgents = new Set<string>();
  function startArrivals() {
    if (residents) { syncResidents(); return; }
    let delay = .65;
    for (const run of activity?.active ?? []) {
      if (run.status !== 'running' || startedAgents.has(run.id)) continue;
      const name = activityBuilding(run);
      const site = name && siteByRepo.get(name);
      if (!site) continue;
      arrivals.start(`sshcode:${run.id}`, run.provider, site, delay);
      startedAgents.add(run.id);
      delay += .55;
    }
  }

  function syncResidents() {
    if (!residents || !sitesHere()) return;
    const jobs = new Map<string, CityWork>();
    for (const run of [...(activity?.active ?? []), ...(activity?.recent ?? [])]) {
      const residentId = `sshcode:${run.residentId ?? run.id}`;
      if (jobs.has(residentId)) continue;
      const name = activityBuilding(run);
      const site = name ? siteByRepo.get(name) : undefined;
      if (!site) continue;
      const state = run.finishedAt ? 'idle' : run.status === 'waiting' ? 'waiting'
        : run.status === 'running' ? 'running' : 'prompted';
      jobs.set(residentId, { id: residentId, name: run.provider, provider: run.provider,
        title: run.title, model: run.model, state, site, assignmentId: run.id,
        parentId: run.parentResidentId ? `sshcode:${run.parentResidentId}` : undefined });
    }
    for (const agent of ctx.agents.values()) {
      const site = siteByRepo.get(agent.repo);
      if (!site) continue;
      const state = agent.status === 'needs_input' ? 'waiting' : agent.status === 'running' ? 'running'
        : agent.status === 'preparing' ? 'prompted' : 'idle';
      const id = `openworld:${agent.id}`;
      jobs.set(id, { id, name: agent.name, provider: agent.provider === 'codex' ? 'Codex'
        : agent.provider === 'gemini' ? 'Gemini' : agent.provider === 'grok' ? 'Grok'
        : agent.provider === 'opencode' ? 'OpenCode' : 'Claude Code', title: agent.task, state, site, assignmentId: agent.id });
    }
    const ordered = [...jobs.values()].sort((a, b) => Number(a.state === 'idle') - Number(b.state === 'idle'));
    // Agents from the chat always have a place in the city; other work fills the apartments that are left.
    const mine = chatCity?.work() ?? [];
    const busyOthers = ordered.filter((job) => job.state !== 'idle').length;
    residents.sync([...mine, ...ordered.slice(0, Math.max(busyOthers, (mine.length ? 20 : 16) - mine.length))]);
    if (frameLater && overlook?.active && residents.snapshot.length) {
      frameLater = false;
      const frame = mapFrame();
      overlook.reframe(frame.center, frame.reach);
    }
  }

  async function enterAgentApartment(home: AgentApartment) {
    if (!earth || busy) return;
    overlook?.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    player.setVehicle('foot');
    streetFirstPerson = true;
    player.setWorld(place.world, home.approach.clone().addScaledVector(home.out, .9), Math.atan2(-home.out.x, -home.out.z));
    let hit = earth.apartmentEntrance(home.id);
    if (!hit) {
      const location = earth.frame.toGeo(home.approach.x, home.approach.z);
      await earth.teleport(location.lat, location.lon).catch(() => null);
      hit = earth.apartmentEntrance(home.id);
    }
    if (!hit) { toast('The apartment entrance is unavailable here.'); return; }
    await enterGeneric(hit, 'apartments', undefined, {
      name: home.name,
      occupants: { kind: 'sleeping', list: () => residents?.sleepingAt(home.id).map(asRoomOccupant) ?? [] },
    });
  }

  async function meetResident(resident: ResidentInfo) {
    if (busy || photo.active) return;
    closePanel();
    overlook?.close();
    if (resident.phase === 'Sleeping') { await enterAgentApartment(resident.home); return; }
    streetFirstPerson = true;
    if (resident.indoors && resident.meetup?.project) {
      const site = siteByRepo.get(resident.meetup.project);
      if (site) {
        await travelTo(site);
        let hit = officeHit(site);
        if (!hit && earth) {
          const location = earth.frame.toGeo(site.approach.x, site.approach.z);
          await earth.teleport(location.lat, location.lon).catch(() => null);
          hit = officeHit(site);
        }
        if (hit) {
          await enterGeneric(hit, 'office', undefined, {
            name: resident.meetup.name,
            occupants: { kind: 'meeting', list: () => (residents?.snapshot ?? []).filter((r) =>
              r.indoors && r.meetup?.project === site.repo.name).map(asRoomOccupant) },
          });
          return;
        }
      }
    }
    if (resident.phase === 'At work' || resident.phase === 'Waiting for input') {
      await travelTo(resident.site);
      enterResidentOffice(resident.site);
      return;
    }
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    const point = resident.position.clone();
    const w = place.world;
    let spot: THREE.Vector3 | undefined;
    for (const [dx, dz] of [[3, 2], [-3, 2], [2, -3], [-2, -3], [0, 3], [0, -3]]) {
      const x = point.x + dx, z = point.z + dz, y = w.groundY(x, z) + .07;
      if (w.water && Number.isFinite(w.water(x, z))) continue;
      const candidate = new THREE.Vector3(x, y, z);
      w.colliders.resolve(candidate, .55);
      if (Math.hypot(candidate.x - x, candidate.z - z) < .15) { spot = candidate; break; }
    }
    if (!spot) { await travelTo(resident.site); return; }
    player.setVehicle('foot');
    player.setWorld(w, spot, Math.atan2(point.x - spot.x, point.z - spot.z));
  }

  function inspectResident(id: string) {
    // An agent from the chat: talking to it is the chat itself. On the map it opens beside the city, which stays up.
    const thread = threadOf(id);
    if (thread && dock) { closePanel(); dock.open(thread); return; }
    const resident = residents?.snapshot.find((r) => r.id === id);
    if (!resident) return;
    const panel = openPanel({ title: resident.name, subtitle: esc(resident.provider) });
    const heading = document.createElement('h4');
    heading.textContent = resident.title;
    const report = document.createElement('p');
    report.className = 'list-item';
    panel.body.append(heading, report);
    const update = () => {
      const current = residents?.snapshot.find((r) => r.id === id) ?? resident;
      const status = { prompted: 'New assignment', running: 'Working', waiting: 'Waiting for input', idle: 'Off duty' }[current.state];
      report.textContent = [current.phase, status, current.site.repo.name, current.model].filter(Boolean).join(' · ');
    };
    update();
    const timer = setInterval(update, 500);
    panel.onClose(() => clearInterval(timer));
    const sshRun = [...(activity?.active ?? []), ...(activity?.recent ?? [])].find((r) => `sshcode:${r.residentId}` === id);
    const actions = [
      ['Visit project', () => { void travelTo(resident.site).then(() => enterResidentOffice(resident.site)); }],
      ['Visit apartment', () => { void enterAgentApartment(resident.home); }],
    ] as [string, () => void][];
    if (sshRun?.threadId) actions.unshift(['Open thread', () => { openCityInbox(readCityInbox, sshRun); }]);
    for (const [text, action] of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = text;
      button.addEventListener('click', () => { panel.close(); action(); });
      panel.footer.append(button);
    }
  }

  /** The residents list lives on the map: go there if need be, then bring it out. */
  async function showResidents() {
    if (!overlook) return;
    if (!overlook.active) await toggleCityView();
    if (!overlook.showResidents()) { toast('The residents list opens on the city map.'); return; }
    // On a narrow screen the chat covers the map: step aside so the list can be seen.
    if (matchMedia('(max-width: 700px)').matches) dock?.close();
  }
  async function toggleCityView() {
    if (!overlook || !earth || busy || photo.active || studio.busy || engine.renderer.xr.isPresenting || panelOpen()) return;
    if (overlook.active) {
      overlook.close();
      streetFirstPerson = true;
      return;
    }
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    if (!earth.atHome) await dropAt(earth.home.lat, earth.home.lon, place.title);
    if (!earth.atHome) return;
    player.setVehicle('foot');
    const frame = mapFrame();
    overlook.setBounds(cityEdge());
    overlook.open(frame.center, frame.reach, isDefaultCity(earth.home) ? undefined : TILT_DENSE);
    frameLater = !frame.crew;
    track('map_open', { projects: frame.projects });
  }
  /** The map opened before anyone had moved in: it is framed again once they have. */
  let frameLater = false;
  /**
   * What the map opens on: your projects in the middle (the public ones when you have none), close enough to watch
   * who walks there, and far enough out to see every one of them and the homes your agents set out from.
   */
  function mapFrame() {
    const center = player.position.clone();
    const crew = residents?.snapshot ?? [];
    const own = place.sites.filter((site) => !site.repo.showcase);
    const shown = own.length ? own : place.sites;
    if (shown.length) {
      let x = 0, z = 0;
      for (const site of shown) { x += site.center.x; z += site.center.z; }
      center.set(x / shown.length, center.y, z / shown.length);
    }
    let reach = 150;
    for (const site of shown) reach = Math.max(reach, Math.hypot(site.center.x - center.x, site.center.z - center.z) + 50);
    for (const r of crew) reach = Math.max(reach, Math.hypot(r.home.door.x - center.x, r.home.door.z - center.z) + 30);
    return { center, reach, crew: crew.length, projects: own.length };
  }
  /**
   * The edge of the city on the map. Default City is an island: its shore. A real city has no edge of its own, so
   * the map keeps to its district (New York), or to the blocks around where you started.
   */
  function cityEdge(): CityBounds | null {
    if (!earth?.atHome) return null;
    if (isDefaultCity(earth.home)) return { x0: -DEFAULT_CITY_EDGE.x, x1: DEFAULT_CITY_EDGE.x, z0: -DEFAULT_CITY_EDGE.z, z1: DEFAULT_CITY_EDGE.z };
    const edge = { x0: -DISTRICT, x1: DISTRICT, z0: -DISTRICT, z1: DISTRICT };
    // A city with a district of its own (New York: most of Manhattan) reaches that far, wherever in it you started.
    const district = choiceFor(earth.home)?.district, at = earth.home;
    if (district && at.lat > district.south && at.lat < district.north && at.lon > district.west && at.lon < district.east) {
      const a = earth.frame.toLocal(district.north, district.west), b = earth.frame.toLocal(district.south, district.east);
      edge.x0 = Math.min(edge.x0, a.x, b.x); edge.x1 = Math.max(edge.x1, a.x, b.x);
      edge.z0 = Math.min(edge.z0, a.z, b.z); edge.z1 = Math.max(edge.z1, a.z, b.z);
    }
    return edge;
  }
  /** On foot, at the wheel or in the air, Default City ends a little way out to sea: there is only open water past it. */
  let edgeToldAt = -1e9;
  function holdInCity() {
    if (!earth?.atHome || !isDefaultCity(earth.home)) return;
    const p = player.position, hx = DEFAULT_CITY_EDGE.x + OFFSHORE, hz = DEFAULT_CITY_EDGE.z + OFFSHORE;
    if (Math.abs(p.x) <= hx && Math.abs(p.z) <= hz) return;
    if (Math.abs(p.x) > hx) { p.x = Math.sign(p.x) * hx; if (player.vel.x * p.x > 0) player.vel.x = 0; }
    if (Math.abs(p.z) > hz) { p.z = Math.sign(p.z) * hz; if (player.vel.z * p.z > 0) player.vel.z = 0; }
    if (time - edgeToldAt > 20) { edgeToldAt = time; toast('This is as far as Default City goes. Press <b>M</b> to travel somewhere else.'); }
  }

  let activitySignature = JSON.stringify(activity);
  let nextPlacement = 0;
  let placementProjects = '';
  let activitySyncing = false;
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  async function refreshSshcode() {
    if (activitySyncing) return;
    clearTimeout(activityTimer);
    activitySyncing = true;
    try {
      const next = await fetchSshcodeActivity();
      const signature = JSON.stringify(next);
      let additions: Site[] = [];
      const projects = localProjects(next).filter((project) => !siteByRepo.has(project.name));
      const requested = JSON.stringify(projects.map((project) => project.name).sort());
      if (earth && projects.length && sitesHere() && (requested !== placementProjects || Date.now() >= nextPlacement)) {
        additions = await earth.addProjectSites(projects);
        placementProjects = requested;
        nextPlacement = Date.now() + 30_000;
      }
      if (signature !== activitySignature || additions.length) {
        const live = new Set(next?.active.map((run) => run.id));
        for (const old of activity?.active ?? []) if (!live.has(old.id)) arrivals.stop(`sshcode:${old.id}`);
        for (const site of additions) siteByRepo.set(site.repo.name, site);
        activity = next;
        activitySignature = signature;
        indexActivity();
        if (!interior && !generic && !busy) {
          if (additions.length) addCityInteractions();
          else refreshCityLabels();
        }
        startArrivals();
        for (const id of startedAgents) if (!live.has(id)) startedAgents.delete(id);
      }
    } catch { /* Keep the last valid snapshot during a short read or connection failure. */ }
    finally {
      activitySyncing = false;
      activityTimer = setTimeout(refreshSshcode, document.querySelector('.city-inbox') ? 1450 : 2500);
    }
  }

  // ---- Home: your apartment on Central Park South, reachable from anywhere on Earth ----
  const home = earth ? new HomeBase(earth, () => new Set(place.sites.map((s) => (s as Site & { fp?: { key: number } }).fp?.key).filter((k): k is number => k != null))) : null;
  if (home) cityScene.add(home.group);
  const enterHome = async () => {
    const hit = home?.hit(), r = home?.resolved;
    if (!hit || !r) return;
    await enterGeneric(hit, 'apartments', () => buildHomeInterior({
      renderer: engine.renderer, city: cityScene, dayNight, robot, hit, floor: r.floor, view: r.view,
      agents: () => [...ctx.agents.values()].sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || b.startedAt.localeCompare(a.startedAt)),
      openAgents: () => { openCityInbox(readCityInbox); },
      briefing: currentBriefing,
      openBriefing: () => openBriefingPanel(briefingHooks, 'desk'),
    }));
    // Back home: the briefing is on the desk.
    const b = currentBriefing();
    if (generic && b && waiting(b)) toast(`<b>Your briefing is on the desk.</b> ${esc(b.headline)}`, 8000);
  };
  const goHome = async () => {
    if (!earth || !home) { toast(`Home is at <b>${esc(HOME.address)}</b>, New York. Start anywhere on Earth to visit it.`); return; }
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    const L = earth.frame.toLocal(HOME.lat, HOME.lon);
    if (Math.hypot(player.position.x - L.x, player.position.z - L.z) > 600) await dropAt(home.street.lat, home.street.lon, 'Home');
    const r = home.resolveNow();
    await fade(true);
    if (r) player.setWorld(player.world, r.approach.clone().addScaledVector(r.out, 2.5), Math.atan2(-r.out.x, -r.out.z));
    waypoint = null;
    await fade(false);
  };
  const waypointHome = () => {
    if (!earth) return;
    waypoint = { lat: HOME.lat, lon: HOME.lon, name: 'Home' };
    toast(`Waypoint set: <b>Home</b> · ${esc(HOME.address)}`);
  };

  // ---- Teammates: people on your team as robots in the world, on the map and in the phone's Team app ----
  const HQ_ROOMS = ['Lobby', 'Work floor', 'Agent Lab', 'Boardroom'];
  // HQ floors are FH apart (see interior.ts).
  const hqFloor = (r: Repo, y: number) => Math.max(0, Math.min(3, Math.round(y / ((r.tier === 'landmark' ? 5 : 4.2) + 2.6))));
  const team = installTeam({
    earth, labels, player, robot, camera: () => engine.camera,
    lite: () => quality.low || engine.renderer.xr.isPresenting,
    // Teammates are drawn outdoors, or inside the project HQ you're in; other interiors are private rooms.
    scene: () => (busy ? null : interior ? interior.scene : generic ? null : cityScene),
    repos: () => place.sites.map((s) => s.repo),
    where: () => {
      const a = interior ? lastDoor?.door ?? null : generic ? generic.hit.point : null;
      const at = a ?? player.position;
      return {
        inside: interior ? { kind: 'hq', repo: interior.repo, room: HQ_ROOMS[hqFloor(interior.repo, player.position.y)] } : generic ? { kind: 'room', title: generic.it.title } : null,
        anchor: a,
        place: earth && (a || !interior) ? [earth.area(at.x, at.z).place, earth.area(at.x, at.z).sub].filter(Boolean).join(', ') : `${interior ? '' : `${place.locationName(at.x, at.z)}, `}${place.title}`,
      };
    },
    teleport: async (t) => {
      // They're in a project HQ you have too: walk in and take the lift to their floor.
      const s = t.repo ? siteByRepo.get(t.repo) : null;
      if (s) { if (interior?.repo.name !== s.repo.name) await teleportInside(s); interior?.debugFloor?.(hqFloor(s.repo, t.y)); return; }
      await dropAt(t.lat, t.lon, t.name);
      // dropAt lands on the nearest street; step over to where they actually stand (their roof, their side of the road).
      if (earth && t.agl < 30) {
        const L = earth.frame.toLocal(t.lat, t.lon), y = t.alt - earth.e0;
        if (Math.hypot(L.x - player.position.x, L.z - player.position.z) > 3 || Math.abs(y - player.position.y) > 2) { player.position.set(L.x, y + 0.4, L.z); player.mode = 'air'; player.vel.set(0, 0, 0); }
      }
    },
    setWaypoint: (lat, lon, name) => { waypoint = { lat, lon, name }; toast(`Waypoint set: <b>${esc(name)}</b>`); },
    wave: () => { if (player.mode === 'walk') robot.play('wave'); },
  });

  // Agents with a question raise a card, wherever you are.
  installRing(ctx);
  const briefingHooks: BriefingHooks = {
    travelTo: (repo) => { const s = siteByRepo.get(repo); if (s) void travelTo(s); },
    openAgent: (id) => openReview(id),
    goHome: earth ? () => { void goHome().then(() => enterHome()); } : undefined,
  };

  // ---- The map screen (M) ----
  // Your HQs and Home are teleport targets: click one on the map and you're inside.
  const teleportInside = async (s: Site) => { await travelTo(s); await enterBuilding(s.repo); };
  // Which projects have work going on, for the small map (asked every frame, worked out twice a second).
  let busyAt = -1e9, busyNames = new Set<string>();
  const busyProjects = () => {
    const now = performance.now();
    if (now - busyAt < 500) return busyNames;
    busyAt = now;
    const counts = agentsByRepo();
    busyNames = new Set(place.sites.filter((s) => (counts.get(s.repo.name) ?? 0) > 0 || !!chatCity?.progress(s)).map((s) => s.repo.name));
    return busyNames;
  };
  const markers = (): MapMarker[] => [
    ...(earth ? [{ lat: HOME.lat, lon: HOME.lon, color: '#3ddc97', label: 'Home', sub: HOME.address, big: true, teleport: () => { void goHome().then(() => enterHome()); } }] : []),
    ...(earth && earth.atHome ? place.sites.map((s) => ({ ...earth.frame.toGeo(s.center.x, s.center.z), color: projectColor(s.repo), mark: projectInitials(s.repo.name), busy: busyProjects().has(s.repo.name), label: s.repo.name, sub: tierWord(s.repo), big: s.repo.tier === 'landmark' || s.repo.tier === 'tower', teleport: () => { void teleportInside(s); } })) : []),
    ...team.markers(),
  ];
  const openMap = (teleport = false, on: { tab?: 'cities' | 'places' | 'settings'; search0?: boolean } = {}) => {
    if (!earth || !tileMap || busy || worldMapOpen()) return;
    hud?.setMode('map');
    openWorldMap({
      map: tileMap,
      teleport,
      ...on,
      cities: cityList(),
      onCity: (id) => { const c = CITY_CHOICES.find((x) => x.id === id); if (c) switchCity(c.place); },
      // The spot's own name and country when the map knows them (they set the units and the traffic there).
      onMoveCity: (lat, lon, name) => {
        void reverseGeo(lat, lon).then((g) => switchCity({ name: g?.name || name, label: g?.label || name, lat, lon, countryCode: g?.countryCode ?? '', kind: g?.kind ?? 'city' }));
      },
      onChat: dock ? () => { dock.open(); dock.summon(); } : undefined,
      // Indoors you stand in the interior's own space: the map shows the building you're in.
      here: () => { const a = interior && lastDoor ? lastDoor.door : generic ? generic.hit.point : player.position; return { ...earth.frame.toGeo(a.x, a.z), heading: headingDeg() }; },
      markers,
      places: [
        { name: 'Home', sub: HOME.address, lat: HOME.lat, lon: HOME.lon },
        ...place.sites.slice(0, 12).map((s) => ({ name: `${s.repo.name} HQ`, sub: tierWord(s.repo), ...(earth.atHome ? siteGeo(s) : earth.home) })),
        ...FAMOUS_PLACES,
      ],
      search: searchPlaces,
      onDrop: (lat, lon, name) => { void dropAt(lat, lon, name); },
      onNavigate: (lat, lon, name) => { waypoint = { lat, lon, name }; toast(`Waypoint set: <b>${esc(name)}</b>`); },
      onAutopilot: (lat, lon, name) => { waypoint = { lat, lon, name }; startAutopilot(); },
      settings: [
        { label: 'Clouds', value: () => (dayNight.clouds ? 'On' : 'Off'), next: () => { dayNight.clouds = !dayNight.clouds; } },
        { label: 'Time of day', value: () => dayNight.label(), next: () => { if (nowBar) setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; } },
        { label: 'Time speed', value: () => (dayNight.speed > 0.05 ? 'Fast' : 'Normal'), next: () => { if (nowBar) setPref('clock', 'city'); dayNight.speed = dayNight.speed > 0.05 ? 1 / 60 : 0.5; } },
        { label: 'Weather', value: () => (dayNight.weather.mode === 'live' ? 'Live' : dayNight.weather.kind[0].toUpperCase() + dayNight.weather.kind.slice(1)), next: () => {
          const order = ['live', 'clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'dust'] as const;
          const cur = dayNight.weather.mode === 'live' ? 'live' : dayNight.weather.kind;
          dayNight.setWeather(order[(order.indexOf(cur as typeof order[number]) + 1) % order.length]);
        } },
        { label: 'Units', value: () => (imperial() ? 'Imperial' : 'Metric'), next: () => {} },
        { label: 'Building names', value: () => (lookLabels.on ? 'On' : 'Off'), next: () => { lookLabels.on = !lookLabels.on; } },
        { label: 'Street signs', value: () => (streetSigns ? 'On' : 'Off'), next: () => { streetSigns = !streetSigns; earth?.setStreetSigns(streetSigns); } },
        { label: 'VR headset', value: () => (xrSettings.get().enabled ? 'On' : 'Off'), next: () => xrSettings.set({ enabled: !xrSettings.get().enabled }) },
        { label: 'VR view', value: () => (xrSettings.get().view === 'first' ? 'First person' : 'Behind robot'), next: () => xrSettings.set({ view: xrSettings.get().view === 'first' ? 'third' : 'first' }) },
      ],
      imperial: imperial(),
      onClose: () => hud?.setMode(player.flying ? 'fly' : 'walk'),
    });
  };

  // ---- Vehicles (1–7): on foot, skateboard, bike, jeep, prop plane, kayak, motorboat ----
  function ride(id: VehicleId) {
    if (interior || busy || panelOpen() || photo.active || overlook?.active) return;
    if (player.vehicle === id) id = 'foot';
    if (!player.setVehicle(id)) {
      const why: Partial<Record<VehicleId, string>> = { kayak: 'No water nearby for the kayak.', boat: 'No water nearby for the boat.', plane: 'Not enough clear, flat ground to take off here. Try a park, a wide road or the air.', shuttle: 'Get out of the water first.' };
      toast(why[id] ?? `Can't use that here.`, 3500);
      return;
    }
    track('vehicle', { id });
  }
  for (const v of VEHICLES) input.onPress(v.key, () => ride(v.id));

  // ---- Photo mode (F) ----
  const photo = new PhotoMode({
    engine, input, dayNight: () => dayNight, subject: () => player.position,
    onToggle: (on) => { document.body.classList.toggle('photo-mode', on); hud?.setMode(on ? 'photo' : player.flying ? 'fly' : 'walk'); if (on) track('photo_mode', {}); },
    where: () => {
      const g = earth ? earth.frame.toGeo(player.position.x, player.position.z) : undefined;
      return { place: interior ? `${interior.repo.name} HQ` : `${place.locationName(player.position.x, player.position.z)}, ${place.title}`, ...g };
    },
    clip: () => studio.open(), paused: () => studio.showing,
  });
  // ---- Record clip / Replay history: a film camera around one of your buildings (clip.ts) ----
  const studio = installClipStudio({
    engine, input, scene: cityScene, dayNight, sites: () => place.sites, sitesHere, player: () => player.position, film: cityPulse.film, travelTo,
    world: { solidTop: (x, z) => Math.max(place.world.groundY(x, z), place.colliders.topBelow(x, z, 1e5)), ray: (a, b) => place.colliders.rayFraction(a, b) },
    indoors: () => !!interior || !!generic || busy,
    atDoor: () => { const id = interactions.current?.id ?? ''; return id.startsWith('door:') && id !== 'door:generic' ? id.slice(5) : null; },
  });
  input.onPress('KeyF', () => { if (!panelOpen() && !busy && !photo.active && !overlook?.active) photo.toggle(player.yaw, player.pitch); });

  // ---- Keys ----
  input.onPress('KeyE', () => { if (!panelOpen() && !busy && !photo.active && !overlook?.active) interactions.trigger(); });
  input.onPress('KeyM', () => {
    if (busy) return;
    // The map opens indoors too, so you can teleport from one building straight into another.
    if (earth) { if (!worldMapOpen() && !panelOpen()) openMap(); }
    else if (!interior && !panelOpen()) minimap!.toggle();
  });
  if (hud) hud.onTeleport = () => { if (photo.active) return; if (panelOpen() && !worldMapOpen()) closePanel(); openMap(true); };
  input.onPress('KeyT', () => { if (nowBar) setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; });
  // Time-lapse (L): clouds race and the day flies by, like sitting down in his game.
  input.onPress('KeyL', () => { dayNight.timelapse(!dayNight.timelapsing); toast(dayNight.timelapsing ? `Time-lapse on (<b>${keymap.label('timelapse')}</b> to stop)` : 'Time-lapse off', 2500); });
  input.onPress('KeyG', () => { if (!panelOpen() && player.mode === 'walk') robot.play('wave'); });
  // Wingsuit (Q, in the air) and autopilot (O, in the shuttle or plane, to the waypoint).
  input.onPress('KeyQ', () => {
    if (panelOpen() || busy || interior || generic) return;
    if (!player.toggleWingsuit()) toast(player.flying ? 'Too close to the ground for the wingsuit.' : `Jump off something high (or bail out of a plane) first, then <b>${keymap.label('wingsuit')}</b>.`, 3000);
  });
  const autopilot = new Autopilot({
    earth: earth!, player, input, dayNight,
    onArrive: (t) => toast(`Arrived over <b>${esc(t.name)}</b>. You have the controls.`, 6000),
    onCancel: (why) => toast(why, 3000),
  });
  function startAutopilot() {
    if (!earth || interior || generic) return;
    if (!waypoint) { toast(`Set a destination first: <b>${keymap.label('map')}</b> for the map, pick a place, <b>Autopilot</b>.`, 4000); return; }
    // Not in an aircraft? The shuttle it is (it launches from anywhere dry).
    if (player.vehicle !== 'shuttle' && player.vehicle !== 'plane') ride('shuttle');
    if (autopilot.engage(waypoint)) { toast(`Autopilot to <b>${esc(waypoint.name)}</b>: climbing out.`, 3500); track('autopilot', { km: Math.round(haversine(earth.frame.toGeo(player.position.x, player.position.z), waypoint) / 1000) }); }
  }
  input.onPress('KeyO', () => {
    if (panelOpen() || busy) return;
    if (autopilot.active) autopilot.disengage('Autopilot off.'); else startAutopilot();
  });
  const flightHud = earth ? installFlightHud() : null;
  input.onPress('KeyX', () => { if (!panelOpen() && player.mode === 'walk' && player.speed < 0.5) robot.play(robot.state === 'sit' ? 'idle' : 'sit'); });
  const showDirectory = () => {
    if (panelOpen() || interior) return;
    openDirectory(place.sites, agentsByRepo(), place.title, { waypoint: setWaypoint, travel: travelTo,
      activity: (s) => s.repo.sshcodeProject || [...activityKeys.values()].includes(s.repo.name) ? () => showActivity(s) : undefined, home: earth ? { address: HOME.address, waypoint: waypointHome, travel: () => { void goHome(); } } : undefined });
  };
  input.onPress('Tab', showDirectory);
  installSettings({ location: () => hud?.location ?? null });
  // ---- Voice (Speak in the chat bar): say it and the city does it; anything else goes to the Chairman ----
  const chatProjectNamed = (name: string) => {
    const site = siteByRepo.get(name);
    return (site && chatCity?.projectOf(site)) || chat.projects.find((p) => p.name.toLowerCase() === name.toLowerCase()) || null;
  };
  const siteNamed = (name: string) => {
    const p = chatProjectNamed(name);
    return siteByRepo.get(name) ?? (p && chatCity?.site(p.id)) ?? null;
  };
  const leaveRoom = async () => { if (interior) await exitBuilding(); if (generic) await exitGeneric('door', 0); };
  const TIME_SAID = { real: 'The real time.', morning: 'Morning.', midday: 'Midday.', evening: 'Evening.', night: 'Night.' };
  const WEATHER_SAID = { live: 'The real weather.', clear: 'Clear skies.', cloudy: 'Clouds.', rain: 'Rain.', storm: 'A storm.', snow: 'Snow.', fog: 'Fog.', dust: 'Dust.' };
  const LOOK_SAID = { toy: 'The toy look.', smooth: 'The realistic look.', animated: 'The animated look.', pixel: 'The pixel look.' };
  const RIDE_SAID = { foot: 'On foot.', skate: 'Skateboard.', bike: 'Bike.', jeep: 'Jeep.', plane: 'Plane.', kayak: 'Kayak.', boat: 'Boat.', shuttle: 'Shuttle.' };
  /** Do what was said. The words that come back are shown, and read aloud. */
  async function obey(intent: Intent): Promise<Outcome> {
    const yes = (say: string): Outcome => ({ ok: true, say }), no = (say: string): Outcome => ({ ok: false, say });
    if (busy || photo.active || studio.busy) return no('One moment, the city is busy.');
    switch (intent.do) {
      case 'view': {
        if (!overlook) return no('This city has no map.');
        closePanel();
        if (intent.to === 'map') {
          if (!overlook.active) await toggleCityView();
          return overlook.active ? yes('The whole city.') : no('The map is not ready yet.');
        }
        if (overlook.active) await toggleCityView(); else await leaveRoom();
        streetFirstPerson = true;
        return yes('On the street.');
      }
      case 'home':
        if (!earth || !home) return no('Home is on the real map.');
        closePanel();
        overlook?.close();
        await goHome();
        return yes('Home.');
      case 'chairman':
        if (!chatCity?.headquarters()) return no("The Chairman's office is not on this map.");
        await visitMaster();
        return yes('The boardroom.');
      case 'outside':
        if (interior || generic) { closePanel(); await leaveRoom(); return yes('Outside.'); }
        if (player.vehicle !== 'foot' && !overlook?.active) { ride('foot'); return yes(RIDE_SAID.foot); }
        return no('You are outside.');
      case 'time': return nowBar?.setTime(intent.to) ? yes(TIME_SAID[intent.to]) : no('This city keeps its own clock.');
      case 'weather': return nowBar?.setWeather(intent.to) ? yes(WEATHER_SAID[intent.to]) : no('This city keeps its own weather.');
      case 'open':
        switch (intent.what) {
          case 'settings': openSettings(); return yes('Settings.');
          case 'chat': if (!dock) return no('The chat is in the app.'); closePanel(); dock.open(); return yes('The chat.');
          case 'inbox': if (DEMO) return no('The inbox is in the app.'); openCityInbox(readCityInbox); return yes('The inbox.');
          case 'directory': closePanel(); await leaveRoom(); showDirectory(); return yes('The directory.');
          case 'agents':
            if (!overlook || !residents) return no('Nobody has moved in yet.');
            closePanel();
            if (!overlook.active) await toggleCityView();
            return overlook.showResidents() ? yes('Everyone who lives here.') : no('The list opens on the city map.');
          default:
            if (!earth) return no('This city has no world map.');
            closePanel();
            openMap();
            return yes('The world.');
        }
      case 'close': closePanel(); dock?.close(); return yes('Closed.');
      case 'look': setPref('look', intent.to); return yes(LOOK_SAID[intent.to]);
      case 'theme': setPref('chatTheme', intent.to); return yes(intent.to === 'dark' ? 'Dark.' : 'Light.');
      case 'sound':
        // Sound is turned on in Settings and nowhere else: a voice can turn it off, or change how loud it is once it is on.
        if (intent.to === 'mute') { setPref('muted', true); return yes('Sound off.'); }
        if (intent.to === 'unmute' || prefs.muted) return no(prefs.muted ? 'Sound is off. Turn it on in Settings.' : 'Sound is on.');
        setPref('volume', Math.max(0, Math.min(1, Math.round((prefs.volume + (intent.to === 'up' ? 0.2 : -0.2)) * 10) / 10)));
        return yes(`Volume ${Math.round(prefs.volume * 100)}.`);
      case 'ride': {
        if (interior || generic) return no('Go outside first.');
        closePanel();
        if (overlook?.active) await toggleCityView();
        if (player.vehicle !== intent.to) ride(intent.to);
        return player.vehicle === intent.to ? yes(RIDE_SAID[intent.to]) : no('Not here.');
      }
      case 'go': {
        const site = siteNamed(intent.project);
        if (!site) return no(`${intent.project} is not on this map.`);
        closePanel();
        streetFirstPerson = true;
        await travelTo(site);
        if (intent.inside) await enterResidentOffice(site);
        return yes(intent.inside && (interior || generic) ? `Inside ${site.repo.name}.` : `${site.repo.name}.`);
      }
      case 'watch': {
        const t = chat.thread(intent.chat);
        if (!t) return no('That chat is gone.');
        if (t.id === masterThreadId()) { await visitMaster(); return yes('The boardroom.'); }
        closePanel();
        const body = residents?.snapshot.find((r) => r.id === `chat:${t.id}`), site = chatCity?.site(t.projectId);
        if (body) { await meetResident(body); return yes(t.title); }
        if (site) { streetFirstPerson = true; await travelTo(site); return yes(`${site.repo.name}.`); }
        return no('That agent has no place in the city yet.');
      }
      default: return no('');
    }
  }
  /** What was asked aloud and has not been answered yet: the words, and the chat they went to (null while that chat is being started). */
  let voicePending: { thread: string | null; text: string; at: number } | null = null;
  const voice: Voice | null = Voice.supported ? new Voice({
    known: () => ({
      projects: [...new Set([...place.sites.map((s) => s.repo.name), ...chat.projects.map((p) => p.name)])],
      chats: chat.threads.filter((t) => t.id !== masterThreadId()).map((t) => ({ id: t.id, title: t.title })),
      chair: givenChairName() || undefined,
    }),
    run: obey,
    ask: (text, chairman) => { voicePending = { thread: dock?.hear(text, chairman) ?? null, text, at: Date.now() }; },
    askProject: (name, text) => { const p = chatProjectNamed(name); return !!p && !!dock?.askProject(p.id, text); },
    note: (html, ms) => { toast(html, ms); },
    track,
  }) : null;
  input.onPress('KeyH', () => { if (voice && !photo.active && !studio.busy) voice.toggle(); });
  // What was asked aloud is answered aloud: the answer to those very words, in the chat they went to, read once.
  const sameWords = (x: string, y: string) => x.replace(/\s+/g, ' ').trim() === y.replace(/\s+/g, ' ').trim();
  const wordsOf = (m: ChatMessage) => m.parts.map((part) => (part.t === 'text' ? part.text : '')).join('\n').trim();
  if (voice) chat.on((e) => {
    const asked = voicePending;
    if (e.kind !== 'thread' || !asked || e.was?.status !== 'running') return;
    if (Date.now() - asked.at > 20 * 60 * 1000) { voicePending = null; return; }
    // A chat those words started has no name yet: any chat that finishes is looked at, and only its words decide.
    if (asked.thread && e.id !== asked.thread) return;
    const t = chat.thread(e.id);
    if (!t || t.status === 'running') return;
    void chat.read(t.id).then((full) => {
      // Asked again since, or answered already.
      if (voicePending !== asked) return;
      // The turn that just ended answered the last thing said before it. When that is not what was asked aloud
      // (the chat was busy and these words waited their turn), the answer is still to come.
      const at = full.messages.map((m) => m.role).lastIndexOf('assistant');
      const answer = at > 0 ? full.messages[at] : null;
      const question = at > 0 ? full.messages.slice(0, at).reverse().find((m) => m.role === 'user') : null;
      if (!answer || !question || !sameWords(wordsOf(question), asked.text)) return;
      voicePending = null;
      voice.reply(answer.error || t.status === 'error' ? 'I hit a problem. It is in the chat.' : wordsOf(answer) || 'Done.');
    }).catch(() => { /* The chat could not be read: the answer is on screen, and the next thing asked starts over. */ });
  });

  // ---- Chat (Enter): any model, in any project, from the corner of the city ----
  // On the web demo the same chat runs on scripted replies (chat/demoBackend.ts): no model can answer on a public page.
  const speak = voice ? (status: (words: string | null) => void, where: 'bar' | 'box' = 'bar'): HTMLElement => speakButton(voice, status, where === 'box' ? 'owc-pick owc-hear' : 'owc-speak') : undefined;
  const dock: ChatDock | null = installChatDock({
    buildings: {
      hold: on => { if (overlook) overlook.placing = on; },
      roofs: () => {
        if (!overlook?.active || !chatCity || !sitesHere()) return [];
        const rect = $('game').getBoundingClientRect();
        return chatCity.workplaces().flatMap(site => {
          const project = chatCity?.projectOf(site);
          const roof = site.top.clone().project(engine.camera);
          if (!project || Math.abs(roof.z) > 1) return [];
          return [{ id: project.id, x: rect.left + rect.width * (1 + roof.x) / 2, y: rect.top + rect.height * (1 - roof.y) / 2 }];
        });
      },
      at: (x, y) => {
        const office = sitesHere() && overlook?.buildingAt(x, y);
        return office ? chatCity?.projectOf(office)?.id ?? null : null;
      },
    },
    freeCursor: () => input.free(),
    keyLabel: () => keymap.label('chat'),
    tourKeys: () => ({ speak: keymap.label('speak'), map: keymap.label('map'), walk: keymap.label('city-view') }),
    chairLook: () => ({ accent: cssColor(masterAccent()), kind: botFamily(masterAccent()) }),
    // Nothing can be connected on the web demo: where a model would be, it shows where to get OpenWorld.
    openSettings: (page) => { if (DEMO && page === 'agents') getOpenWorld(); else toggleSettings(page); },
    // The inbox is work from outside the chat (other apps' agents): there is none on the web demo.
    openInbox: DEMO ? undefined : () => { openCityInbox(readCityInbox); },
    inboxCount: DEMO ? undefined : () => attentionCount(readCityInbox()),
    showResidents: residents ? () => { void showResidents(); } : undefined,
    panelOpen: () => panelOpen(),
    phase: (id) => residents?.snapshot.find((r) => r.id === `chat:${id}`)?.phase ?? null,
    // The chat wears what the map wears: a project's mark, and the color of the bot that works a chat.
    mark: (pid) => { const site = chatCity?.site(pid), p = chat.project(pid); return markHtml(site && chatCity?.projectOf(site)?.id === p.id ? site.repo : chatRepo(p)); },
    accent: (id) => cssColor(chatAccent(id)),
    kind: (id) => botFamily(chatAccent(id)),
    visitMaster: () => { void visitMaster(); },
    folderMark: (name) => markHtml(siteNamedLike(name)?.repo ?? chatRepo({ id: '', name, dir: '/' })),
    // Aimed from the bar (Tab, a name, a reply): the map shows that building, and the list opens its line.
    aimed: (line) => { showOnMap(line === 'chair' ? null : lineSite(line)); },
    // The folders are in: a building picked a moment ago that one of them belongs to takes the bar now (never over words in the box).
    found: () => {
      boardTick = 0;
      const name = awaited, site = overlook?.pickedSite;
      awaited = null;
      if (!name || !site || site.repo.name !== name || !dock || dock.isOpen || dock.line !== 'chair') return;
      const to = siteTarget(site);
      if (to?.kind === 'folder') dock.aim(to, { soft: true, focus: true });
      else if (!to) dock.pickFolder(name);
    },
    lines: () => (board && dock?.listing ? board.lines.map(lineTarget).filter((x): x is BarTarget => !!x) : null),
    speak,
    watch: (id) => {
      if (id === masterThreadId()) { void visitMaster(); return; }
      const body = residents?.snapshot.find((r) => r.id === `chat:${id}`);
      const t = chat.thread(id), site = t ? chatCity?.site(t.projectId) : null;
      if (body) void meetResident(body);
      else if (site) void travelTo(site);
      else toast('This agent has no place in the city yet.');
    },
  });
  // The projects go into the chat window, under its bar: one window for the chat and the city's work.
  if (dock && board) dock.slot.append(boardHost);
  // A reply landed while you were out in the city: say so, and one click opens it.
  chat.on((e) => {
    if (e.kind !== 'thread' || !e.was || e.was.status !== 'running') return;
    const t = chat.thread(e.id);
    if (!t || t.status === 'running' || !t.unread) return;
    const note = toast(t.id === masterThreadId() ? `<b>${esc(TheChair())}</b> · ${t.status === 'error' ? 'hit a problem' : 'new reply'}` : `<b>${esc(t.title)}</b> · ${t.status === 'error' ? 'hit a problem' : 'new reply'} in <b>${esc(chat.project(t.projectId).name)}</b>`, 9000);
    note.style.cursor = 'pointer';
    note.addEventListener('click', () => { note.remove(); dock?.open(t.id); });
    // And when OpenWorld is not the window in front: a desktop notification, if you asked for them.
    if (notify(t.title, `${t.status === 'error' ? 'Hit a problem' : 'New reply'} in ${chat.project(t.projectId).name}${t.preview ? `\n${t.preview.replace(/[*_`#]/g, '').slice(0, 140)}` : ''}`, `ow-chat-${t.id}`, () => dock?.open(t.id))) track('chat_notified', { error: t.status === 'error' });
  });
  // The tab says what is going on, for when OpenWorld is one tab among many: replies waiting, then who is at work.
  const retitle = () => {
    const unread = chat.unread;
    const working = chat.working.length + [...ctx.agents.values()].filter((a) => a.status === 'running' || a.status === 'preparing').length + (activity?.active.length ?? 0);
    setTabTitle(working, unread.length, unread[0]?.title ?? null);
  };
  retitle();
  setInterval(retitle, 2000);
  chat.on(retitle);
  // A project added from the chat gets its building without a restart (on the real map; classic cities place theirs at the start).
  let placing = false;
  const placeChatProjects = async () => {
    if (placing || !earth || !sitesHere()) return;
    const missing = chatOnly([...siteByRepo.keys()]);
    if (!missing.length) return;
    placing = true;
    try {
      const additions = await earth.addProjectSites(missing);
      for (const site of additions) siteByRepo.set(site.repo.name, site);
      if (additions.length && !interior && !generic && !busy) addCityInteractions();
    } catch { /* The map around home is still loading: the next change tries again. */ }
    placing = false;
  };
  chat.on((e) => {
    if (e.kind === 'state') void placeChatProjects();
    // The moment you send, the agent gets up: don't wait for the next roll call.
    if (e.kind === 'thread' && e.was?.status !== chat.thread(e.id)?.status) syncResidents();
  });
  setTimeout(() => { void placeChatProjects(); }, 4000);
  input.onPress('Enter', () => { if (dock && !photo.active && !studio.busy && !panelOpen() && !worldMapOpen()) dock.summon(); });
  input.onPress('KeyV', () => { void toggleCityView(); });
  // On the street: through the robot's eyes, or from behind it.
  input.onPress('KeyB', () => { if (!overlook?.active && !busy && !photo.active) streetFirstPerson = !streetFirstPerson; });
  input.onPress('KeyK', () => { if (!busy && !photo.active) toggleSettings(); });
  window.addEventListener('pointerdown', () => ambience.start(), { once: true });

  // ---- HUD ----
  $('loading').classList.add('hidden');
  $('hud').classList.remove('hidden');
  toast(local.length
    ? `Your SSHCode projects are here in <b>${esc(place.title)}</b>. Open the city directory (<b>${keymap.label('directory')}</b>) to find a project, see its work or watch an agent arrive.`
    : DEMO
    ? `Welcome to <b>${esc(place.title)}</b>. Open Chats and pick a scripted coding task to watch its agent go to work.${earth ? ` Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map.` : ''}`
    : guestSites.length && !repos.length
    ? `Welcome to <b>${esc(place.title)}</b>. Until you connect GitHub, the city is home to ${guestSites.length} famous open-source projects, like <b>${esc(guestSites[0].repo.name)}</b>${guestSites[1] ? ` and <b>${esc(guestSites[1].repo.name)}</b>` : ''}. Walk into any of them. Your own repos move in when you connect GitHub in Settings (<b>${keymap.label('settings')}</b>).${earth ? ` Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map.` : ''}`
    : !repos.length
    ? `Welcome to <b>${esc(place.title)}</b>. Connect GitHub in Settings (<b>${keymap.label('settings')}</b>) and your repos move in as buildings. ${earth ? `Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map of the world.` : ''}`
    : earth
    ? `Welcome to <b>${esc(place.title)}</b>. Your ${repos.length} projects moved in; the tallest tower is <b>${esc(place.sites[0]?.repo.name ?? '')}</b>. Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map of the world, <b>${keymap.label('settings')}</b> for settings.`
    : `Welcome to <b>${esc(place.title)}</b>. Your ${repos.length} projects are here; the tallest tower is <b>${esc(place.sites[0]?.repo.name ?? '')}</b>. Press <b>${keymap.label('directory')}</b> for the directory.`, 10000).classList.add('city-welcome');
  const locEl = $('hud-location'), timeEl = $('hud-time'), agentEl = $('hud-agents'), lookEl = $('click-to-look');
  let hudTimer = 0;
  let exploredFar = false;
  let wxTimer = 0;
  const headingDeg = () => ((Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)) * 180) / Math.PI + 360) % 360;

  (window as unknown as { __ow: unknown }).__ow = { voice, THREE, player, robot, makeBot, botAccent, nowBar, dayNight, place, earth, ctx, enterBuilding, exitBuilding, engine, dropAt, photo, ride, residents, overlook, timeline, get generic() { return generic; }, get interior() { return interior; }, visitMaster, chatCity, get dock() { return dock; }, enterGeneric, exitGeneric, get waypoint() { return waypoint; }, setWaypointAt: (lat: number, lon: number, name: string) => { waypoint = { lat, lon, name }; }, autopilot, goHome, pulse: cityPulse.debug, lights: { set: setWorking, level: officeLevel, state: workLight }, openReview, studio, team };

  // ---- VR (Meta Quest, WebXR): Enter VR button, controllers, wrist phone ----
  const xr = installXR({
    engine, input, player, robot, earth,
    sun: () => dayNight.sun,
    vehicles: VEHICLES,
    phone: apiPhoneSource(() => repos.map((r) => r.name), () => ctx.agents),
    status: () => ({
      place: generic ? generic.it.title : interior ? `${interior.repo.name} HQ` : place.locationName(player.position.x, player.position.z),
      time: dayNight.label(),
    }),
    skipTime: () => { if (nowBar) setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; },
    panelOpen, closePanel,
  });
  xrShift = xr.shift;

  // ---- Loop ----
  // ?hold=1 (debugging): don't draw until window.__owRender is set.
  const holdRender = new URLSearchParams(location.search).get('hold') === '1';
  const timer = new THREE.Timer();
  let time = 0;
  let resyncResidents = 0;
  let greeted: string | null = null;
  let tagTick = 0, tagNews = '', boardTick = 0;
  /** What the map was on at the last look (the building picked, the agent followed), to tell when it moved by itself. */
  let mapWas: string | null = null, followWas: string | null = null, mapShown = false;
  const entranceVisitors: THREE.Vector3[] = [];
  let labelsForMap = false;
  const youAt = new THREE.Vector3();
  let drawnAt = 0, loopAt = performance.now();
  function loop() {
    // Open in the background (another window has the keyboard): the city keeps living at 30 frames a
    // second, a half or a quarter of the work, so it can stay open all day.
    const held = !document.hasFocus() && !engine.renderer.xr.isPresenting && !photo.active && !studio.busy;
    engine.paced = held;
    const nowMs = performance.now();
    if (held) {
      if (nowMs - drawnAt < 31) return;
      drawnAt = nowMs;
    }
    // Seconds since the last frame, however long: a hidden tab draws none.
    const gap = (nowMs - loopAt) / 1000;
    loopAt = nowMs;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    time += dt;
    xr.beforePlayer(dt);
    const canLook = !photo.active && !studio.busy && !engine.renderer.xr.isPresenting;
    if (!canLook) overlook?.close();
    const isOverhead = !!overlook?.active;
    player.firstPerson = streetFirstPerson && canLook && !isOverhead;
    if (!engine.renderer.xr.isPresenting) robot.root.visible = !player.firstPerson || player.vehicle !== 'foot';
    if (studio.busy) { studio.update(dt); robot.update(dt); }
    else if (photo.active) { photo.update(dt); robot.update(dt); }
    else if (isOverhead) robot.update(dt);
    else { player.update(dt); holdInCity(); }
    xr.afterPlayer(dt);
    if (overlook?.active) overlook.update(dt, () => residents?.snapshot ?? []);
    // From above, the toy look keeps the spot the camera looks at sharp and lets the rest fall out of focus.
    engine.pixel.focus(overlook?.active ? overlook.eye : 0, overlook?.miniature ?? 0);
    // ... and from up there the night is a clear blue hour (the street keeps its own dark).
    dayNight.mapLift = overlook?.active ? overlook.miniature : 0;
    const inReplay = overlook?.restoringPast ?? false;
    if (residents) {
      resyncResidents -= dt;
      if (resyncResidents <= 0) {
        resyncResidents = 1.4;
        syncResidents();
      }
      const center = isOverhead ? overlook!.center : player.position;
      const outside = !interior && !generic && sitesHere();
      // Back from a hidden tab: everyone is where the time away took them (a walk to work is over, not paused).
      if (gap > 2) {
        syncResidents();
        for (let left = Math.min(gap, 120); left > 0; left -= 0.05) residents.update(0.05, center, false, isOverhead);
      }
      // From high above they are drawn larger than life, so the city reads as busy from the starting view.
      residents.update(dt, center, outside && !inReplay, isOverhead, isOverhead ? Math.max(350, overlook!.reach) : 350,
        isOverhead ? overlook!.figure : 1,
        isOverhead ? THREE.MathUtils.smoothstep(overlook!.distance, 45, 110) : 0);
      // Picked out on the map: they look up at you and wave.
      const picked = isOverhead ? overlook!.selected : null;
      if (picked !== greeted) { greeted = picked; if (picked) residents.notice(picked, engine.camera.position); }
      if (sitesHere() && timeline.end + 250 <= Date.now()) timeline.record(residents.snapshot);
      rewind?.show(overlook?.replayFrame ?? null, center, dt, overlook?.playing ?? false);
    }
    if (interior) {
      interior.update(dt);
    } else if (generic) {
      generic.it.update(dt, player);
      tagOccupants();
    } else {
      if (!isOverhead) updateGenericDoor(dt);
      const center = isOverhead ? overlook!.center : player.position;
      // From the map the whole view has to stay readable: fog never closes in nearer than the camera is
      // far, and the camera stays under the clouds.
      dayNight.clearTo = isOverhead ? overlook!.distance : 0;
      if (overlook) overlook.ceiling = engine.atmo.clouds.base - 90;
      nowBar?.update(dt);
      dayNight.update(dt, center);
      // From the map there is nobody standing at the middle of the view for the cars to stop for.
      if (earth) earth.traffic.afoot = !isOverhead;
      place.update(dt, time, center);
      // From above, the sun's shadows cover everything in view: towers shade their neighbors, and the city has depth.
      if (isOverhead) dayNight.shadowReach = THREE.MathUtils.clamp(overlook!.distance * .85, 150, 1100);
      cityPulse.update(dt, center, isOverhead ? 45 : player.agl);
      updateOffices(dt, isOverhead);
      chatCity?.update(dt, sitesHere());
      arrivals.update(dt, center, sitesHere() && !inReplay);
      entranceVisitors.length = 0;
      entranceVisitors.push(...arrivals.visitors, ...(residents?.visitors ?? []));
      updateEntrances(dt, isOverhead ? engine.camera.position : player.position, entranceVisitors);
      air.update(dt);
      if (minimap?.waypoint && Math.hypot(minimap.waypoint.x - player.position.x, minimap.waypoint.z - player.position.z) < 8) {
        toast(`Arrived at <b>${esc(minimap.waypoint.name)}</b>. Press <b>${keymap.label('interact')}</b> at the door.`);
        minimap.waypoint = null;
      }
    }
    // The map names the buildings its own way (and shows where you are); the street gets its signs back after.
    if (isOverhead !== labelsForMap && !interior && !generic && !busy) {
      labelsForMap = isOverhead;
      labels.maxVisible = isOverhead ? 30 : 7;
      refreshCityLabels();
    }
    if (board && overlook && (boardTick -= dt) <= 0) {
      boardTick = .3;
      const show = isOverhead && !inReplay && !interior && !generic && !busy;
      // The list opens the project the map is on: the building whose card is up, or the one the followed agent works in.
      const followed = show && overlook.selected ? residents?.snapshot.find((r) => r.id === overlook.selected) ?? null : null;
      const mapKey = show ? overlook.pickedSite?.repo.name ?? followed?.site.repo.name ?? null : null;
      if (dock) {
        // On the map the lines under the bar say who it talks to. In a narrow window the residents panel takes
        // their place while it is open (overlook.css), and the bar says who it talks to itself, as on the street.
        dock.listing = show && !(window.innerWidth > 700 && window.innerWidth <= 1100 && document.body.classList.contains('city-roster-open'));
        // You moved the map (an agent picked on it, or the pick put away): the bar follows, unless words wait in its box.
        // An agent the camera went to see by itself (the tour of a city left alone) never changes who the bar talks to.
        const yours = overlook.touring ? null : followed;
        const barKey = show ? overlook.pickedSite?.repo.name ?? yours?.site.repo.name ?? null : null;
        if (show && mapShown && !dock.isOpen && (barKey !== mapWas || (yours?.id ?? null) !== followWas)) {
          const thread = yours?.id.startsWith('chat:') ? yours.id.slice(5) : null;
          const site = barKey ? siteByRepo.get(barKey) ?? null : null;
          if (thread && chat.thread(thread)) {
            dock.reveal();
            dock.aim({ kind: 'thread', id: thread }, { soft: true });
          }
          else if (site) { const to = siteTarget(site); if (to) dock.aim(to, { soft: true }); }
          else if (mapWas && board.lines.find((p) => p.aim === dock.line)?.key === mapWas) dock.aim({ kind: 'chair' }, { soft: true });
        }
        mapWas = barKey;
        followWas = yours?.id ?? null;
        mapShown = show;
      }
      const lines = show ? boardProjects(dock?.line ?? null) : null;
      // With nothing picked on the map, the line the bar talks to is the one open.
      const aimKey = lines?.find((p) => !!p.aim && p.aim === dock?.line)?.key ?? null;
      // The camera's own tour opens the line of the one it went to see only while the bar is on the Chairman: a line you picked stays open.
      board.update(lines, show, { project: overlook.touring ? aimKey ?? mapKey : mapKey ?? aimKey, agent: followed?.id ?? null, aimed: aimKey });
      // Nothing on the map goes under the list: the card over a building stays beside it, and tags there wait.
      overlook.rightInset = window.innerWidth >= 900 ? Math.max(board.inset, dock?.inset ?? 0) : 0;
      labels.keepOut = show ? panelBoxes() : [];
      if (!show) labels.hot = null;
    }
    // The buildings' tags follow the work inside them.
    if (isOverhead && labelsForMap && chatCity && (tagTick -= dt) <= 0) {
      tagTick = .7;
      let news = String(prefs.taskBubbles);
      for (const s of chatCity.workplaces()) { const p = chatCity.progress(s); if (p) news += `${s.repo.name}:${p.words};`; else if (chatCity.finished(s)) news += `${s.repo.name}:done;`; }
      if (news !== tagNews) { tagNews = news; refreshCityLabels(); }
    }
    if (isOverhead && labelsForMap) labels.set('you', youAt.copy(player.position).setY(player.position.y + 3), 'You', { cls: 'you', maxDist: 1e6, rank: 9 });
    else labels.remove('you');
    home?.update(dt, player.position, !interior && !generic && !busy ? { interactions, labels, enter: enterHome } : null);
    setNpcFocus(player.position);
    team.update(dt);
    interactions.update(player.position, player.facing, !panelOpen() && !busy && !isOverhead);
    labels.update(engine.camera);
    ambience.update(dt, interior ? Infinity : air.nearest(player.position), dayNight.night);
    if (!holdRender || (window as unknown as { __owRender?: boolean }).__owRender) engine.render();
    studio.afterRender();

    if (earth && hud && earthMini) {
      // Indoors the player stands in the interior's own space; report where the building really is.
      const anchor = interior && lastDoor ? lastDoor.door : generic ? generic.hit.point : player.position;
      const g = earth.frame.toGeo(anchor.x, anchor.z);
      const heading = headingDeg();
      if (!interior && !generic) {
        if (waypoint && haversine(g, waypoint) < 15) {
          toast(`Arrived at <b>${esc(waypoint.name)}</b>.`);
          waypoint = null;
        }
        if (!exploredFar && haversine(g, earth.home) > 2000) { exploredFar = true; track('explore_far', {}); }
        earthMini.zoom = THREE.MathUtils.clamp(16.6 - Math.log2(1 + Math.max(0, player.agl) / 60) - player.speed / 40, 10.5, 16.6);
        earthMini.draw(g.lat, g.lon, heading, markers(), waypoint);
      }
      hudTimer -= dt;
      if (hudTimer < 0) {
        hudTimer = 0.1;
        const area = earth.area(anchor.x, anchor.z);
        wxTimer -= 0.1;
        if (wxTimer < 0) { wxTimer = 2; dayNight.setLocation(g.lat, g.lon); }
        hud.update({
          lat: g.lat, lon: g.lon,
          altitude: player.position.y + earth.e0,
          agl: player.agl, heading, pitch: -player.pitch * 57.3, speed: player.vehicle !== 'foot' ? player.vehicleSpeed : player.speed,
          localTime: dayNight.label(),
          place: interior ? `${interior.repo.name} HQ` : generic ? generic.it.title : place.locationName(player.position.x, player.position.z),
          sub: interior || generic ? [place.locationName(anchor.x, anchor.z), area.sub].filter(Boolean).join(' · ') : [area.place, area.sub].filter(Boolean).join(', '),
          mode: interior || generic ? 'indoors' : player.flying ? 'fly' : 'walk',
          waypoint, imperial: imperial(),
          surface: player.mode === 'swim' ? 'swimming' : player.agl > 3 ? 'in the air' : '',
          weather: dayNight.weather.summary(imperial(), dayNight.hour),
          looking: interior || generic || photo.active ? null : earth.lookingAt(),
        });
        if (!worldMapOpen() && !photo.active) hud.setMode(interior ? 'walk' : player.vehicle !== 'foot' ? player.vehicle : player.flying ? 'fly' : 'walk');
        earthMini.setVisible(!interior && !generic);
        const veh = player.vehicleObj;
        const kind = interior || generic || photo.active ? null : player.vehicle === 'shuttle' ? 'shuttle' : player.vehicle === 'plane' ? 'plane' : player.wingsuit ? 'wingsuit' : player.flying && player.agl > 3 ? 'rockets' : null;
        flightHud?.update({
          kind, speed: veh ? veh.speed : Math.hypot(player.vel.x, player.vel.y, player.vel.z),
          altitude: player.position.y + earth.e0, climb: veh ? veh.vy : player.vel.y,
          throttle: player.throttle, burst: input.down('ShiftLeft') || input.down('ShiftRight'), burning: input.down('Space') || robot.rockets > 0.3,
          g: veh && 'g' in veh ? (veh as { g: number }).g : undefined, imperial: imperial(),
          autopilot: autopilot.active ? { scale: autopilot.scale, limited: autopilot.limited, name: autopilot.target!.name, distance: autopilot.distance, eta: autopilot.eta() } : null,
        });
        const n = [...ctx.agents.values()].filter((a) => a.status === 'running' || a.status === 'preparing').length + (activity?.active.length ?? 0);
        agentEl.classList.toggle('hidden', n === 0);
        agentEl.textContent = `⚙ ${n} agent${n === 1 ? '' : 's'} working`;
        lookEl.classList.toggle('hidden', input.locked || panelOpen());
      }
    } else {
      hudTimer -= dt;
      if (hudTimer < 0) {
        hudTimer = 0.25;
        locEl.innerHTML = interior
          ? `${esc(interior.repo.name)} HQ<small>${esc(interior.repo.description || 'Inside the building')}</small>`
          : `${esc(place.locationName(player.position.x, player.position.z))}<small>${esc(place.title)}${place.subtitle ? `, ${esc(place.subtitle)}` : ''}</small>`;
        timeEl.textContent = `${dayNight.label()}  ·  T to skip ahead`;
        const n = [...ctx.agents.values()].filter((a) => a.status === 'running' || a.status === 'preparing').length + (activity?.active.length ?? 0);
        agentEl.classList.toggle('hidden', n === 0);
        agentEl.textContent = `⚙ ${n} agent${n === 1 ? '' : 's'} working`;
        lookEl.classList.toggle('hidden', input.locked || panelOpen());
        $('minimap').classList.toggle('hidden', !!interior);
      }
      if (!interior) minimap!.draw(player.position, player.yaw);
    }
  }
  // The renderer's loop (not requestAnimationFrame) keeps running inside a VR session.
  engine.renderer.setAnimationLoop(loop);
  startArrivals();
  if (!DEMO) {
    for (const agent of agents) {
      const site = siteByRepo.get(agent.repo);
      if (!residents && agent.status === 'running' && site) arrivals.start(`native:${agent.id}`, agent.name, site);
    }
    activityTimer = setTimeout(refreshSshcode, 1800);
  }

  // ---- Where you left off: saved every few seconds and on the way out; resumed when the landing asks ----
  const atHomeInside = () => !!generic && !!home && generic.hit.fp.key === home.hit()?.fp.key;
  const snapshot = () => {
    if (busy) return;
    const hq = interior && lastDoor ? lastDoor : null;
    const anchor = hq ? hq.door : generic ? generic.hit.point : player.position;
    const g = earth ? earth.frame.toGeo(anchor.x, anchor.z) : null;
    // HQ floors are FH apart (see interior.ts): lobby 0, work floor 1, Agent Lab 2, boardroom 3.
    const floor = interior ? Math.max(0, Math.min(3, Math.round(player.position.y / ((interior.repo.tier === 'landmark' ? 5 : 4.2) + 2.6)))) : 0;
    const inside: SavedSession['inside'] = hq ? { kind: 'hq', repo: hq.repo.name, floor } : atHomeInside() ? { kind: 'home' } : null;
    const outside = earth ? [earth.area(anchor.x, anchor.z).place, earth.area(anchor.x, anchor.z).sub].filter(Boolean).join(', ') : `${place.locationName(anchor.x, anchor.z)}, ${place.title}`;
    saveSession({
      start: where,
      ...(g ? { lat: g.lat, lon: g.lon } : { x: anchor.x, z: anchor.z }),
      agl: interior || generic ? 0 : Math.max(0, player.agl),
      facing: generic && !inside ? Math.atan2(generic.hit.out.x, generic.hit.out.z) : player.facing,
      inside,
      hour: dayNight.hour,
      label: hq ? `Inside ${hq.repo.name} HQ${floor ? `, floor ${floor + 1}` : ''}` : inside?.kind === 'home' ? `Home, ${HOME.address}` : outside || place.title,
    });
  };
  if (!DEMO) {
    setInterval(snapshot, 4000);
    window.addEventListener('pagehide', snapshot);
  }

  async function resumeSession(s: SavedSession) {
    const away = Math.round((Date.now() - s.savedAt) / 3600_000);
    if (earth && s.lat != null && s.lon != null) {
      const here = earth.frame.toGeo(player.position.x, player.position.z);
      if (haversine(here, { lat: s.lat, lon: s.lon }) > 30) await dropAt(s.lat, s.lon, s.label);
    } else if (!earth && s.x != null && s.z != null) player.setWorld(place.world, new THREE.Vector3(s.x, 0, s.z), s.facing);
    player.facing = player.yaw = s.facing;
    if (!s.inside && s.agl > 4) { player.position.y += s.agl; player.mode = 'air'; player.vel.set(0, 0, 0); }
    if (!nowBar || prefs.clock === 'city') dayNight.hour = s.hour;
    if (s.inside?.kind === 'hq') {
      const site = siteByRepo.get(s.inside.repo);
      if (site && sitesHere()) {
        await enterBuilding(site.repo);
        if (s.inside.floor) interior?.debugFloor?.(s.inside.floor);
      }
    } else if (s.inside?.kind === 'home' && home) {
      await goHome();
      await enterHome();
    }
    track('session_resumed', { inside: s.inside?.kind ?? 'outside', hoursAway: away });
    toast(`Welcome back. You're where you left off: <b>${esc(s.label)}</b>.`, 6000);
  }
  const resume = takeResume();
  if (resume) await resumeSession(resume).catch((e) => console.warn('Resume failed', e));
  // A link straight into a project: ?repo=<name> walks you into its building, &room=boardroom to the head
  // of the board table with the board convened (what the /boardroom Claude command opens).
  const link = new URLSearchParams(location.search), linkRepo = link.get('repo')?.toLowerCase();
  if (linkRepo && !resume) {
    const r = repos.find((x) => x.name.toLowerCase() === linkRepo || x.fullName.toLowerCase() === linkRepo);
    if (!r) toast(`No building for <b>${esc(linkRepo)}</b>. It has to be one of your own GitHub repos.`, 8000);
    else {
      const s = siteByRepo.get(r.name);
      await (s ? teleportInside(s) : enterBuilding(r)).catch((e) => console.warn('Link failed', e));
      if (link.get('room') === 'boardroom') (interior as { toBoardroom?(open?: boolean): void } | null)?.toBoardroom?.(true);
      // &ask=… puts a question in front of the board, ready to send.
      const ask = link.get('ask')?.slice(0, 1000);
      if (ask) setTimeout(() => { const q = document.querySelector<HTMLTextAreaElement>('textarea.q'); if (q) { q.value = ask; q.dispatchEvent(new Event('input', { bubbles: true })); q.focus(); } }, 80);
      track('link_opened', { repo: r.name, room: link.get('room') ?? 'lobby' });
    }
  }
  // The city opens as a map of all your work, with you in the middle; the street is one click down.
  // (Not when you were brought straight into a building, and ?view=street|map overrides the setting.)
  const viewQ = link.get('view');
  if (overlook && !interior && !generic && !linkRepo && (viewQ === 'map' || (viewQ !== 'street' && prefs.startView === 'map'))) await toggleCityView();
  // The first time the city is up, the Chairman offers his tour when you open Chats.
  // (Not when a link brought you straight into a building: that visit comes first.)
  if (!interior && !linkRepo) dock?.welcome();
  // Once a day, when something happened while you were away: a gentle nudge toward the briefing.
  const showDailyBriefing = () => {
    if (overlook?.active) { setTimeout(showDailyBriefing, 3500); return; }
    void maybePromptBriefing(briefingHooks);
  };
  setTimeout(showDailyBriefing, resume ? 2500 : 9000);
}

function tierWord(r: Repo) {
  if (r.sshcodeProject) return 'SSHCode project';
  if (r.chatProject) return r.chatProject === 'general' ? 'Chats with no project folder' : 'Project office';
  if (r.showcase) return 'Public project';
  return { landmark: 'Skyscraper HQ', tower: 'Tower', midrise: 'Office building', small: 'Storefront studio' }[r.tier];
}
