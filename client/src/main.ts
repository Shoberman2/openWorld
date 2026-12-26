// Settings first: a saved quality choice must reach the URL before the engine reads it.
import './prefs.ts';
import { prefs, setPref } from './prefs.ts';
import { closeNotes, notify, setTabTitle } from './background.ts';
import * as THREE from 'three';
import type { AgentInfo, CityId, GeoPlace, Repo, SshcodeActivity, SshcodeRun } from '../../shared/types.ts';
import { api, connectLive, track } from './api.ts';
import { countDemo, DEMO } from './demo.ts';
import { Engine, DayNight, quality } from './engine.ts';
import { WHOLE } from './wholeFrames.ts';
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
import { bindPanelInput, closePanel, dropWorkToasts, panelOpen, toast, workToast } from './ui/panel.ts';
import { buildInterior, type Interior } from './interior.ts';
import { PhotoMode } from './ui/photo.ts';
import { installClipStudio } from './clip.ts';
import type { VehicleId } from './vehicles/index.ts';
import { buildGenericInterior, guessKind, type BuildingInfo, type GenericInterior } from './rooms/index.ts';
import { updateEntrances } from './city/entrance.ts';
import type { BuildingHit } from './earth/chunks.ts';
import type { GameCtx } from './ctx.ts';
import { Arrival } from './arrival.ts';
import { loading } from './loading.ts';
import { installXR, xrSettings } from './xr/index.ts';
import { currentBriefing, maybePromptBriefing, openBriefingPanel, renewBriefing, settleBriefing, waiting, type BriefingHooks } from './ui/briefing.ts';
import { saveSession, takeResume, type SavedSession } from './session.ts';
import { installCityPulse, towerParts } from './city/signals.ts';
import { officeLevel, setOffices, setWorking, showOffices, updateWorkLight, workLight } from './city/worklight.ts';
import { pulse } from './pulse.ts';
import { CityResidents, type CityWork, type ResidentInfo } from './city/residents.ts';
import { botAccent, botFamily, makeBot } from './city/bot.ts';
import { markHtml, projectColor, projectInitials } from './city/marks.ts';
import { CityOverlook, TILT_DENSE, type CityBounds, type MapSpot } from './city/overlook.ts';
import { DEFAULT_CITY_EDGE, isDefaultCity } from '../../shared/defaultCity.ts';
import { CITY_CHOICES, choiceFor } from './landing/cities.ts';
import { jumpToCity } from './landing/index.ts';
import { CityRewind, CityTimeline } from './city/timeline.ts';
import { hashStr } from './city/layout.ts';
import { openWithKey } from './work/openKey.ts';
import { Newest } from './city/newest.ts';
import { placeWanted } from './earth/projectSites.ts';
import { activityRepo, fetchFreshActivity, fetchSshcodeActivity, projectKey, ProjectArrivals } from './city/activity.ts';
import { installSettings, openSettings, toggleSettings } from './ui/settings.ts';
import { bubbleClass, speech, taskBubble, type Mood, type Speaker } from './city/taskBubble.ts';
import { installNowBar } from './ui/nowBar.ts';
import { keymap } from './keymap.ts';
import { pickedAgent } from './ui/agentPick.ts';
import { installTeam } from './team/index.ts';
import { loadShowcase, visitWord } from './showcase.ts';
import { chairName, givenChairName, theChair, TheChair } from './work/chairName.ts';
import { installWork, type WorkPanel } from './work/panel.ts';
import type { WorkItem } from './work/items.ts';
import { cityWork } from './work/cityWork.ts';
import { SavedRuns } from './work/savedRuns.ts';
import { demoFeed, SAMPLES, sampleOf } from './work/demoFeed.ts';
import { projects } from './work/projects.ts';
import { knowRepos } from './work/publicRepos.ts';
import { closedStep } from '../../shared/steps.ts';
import { appName, projectLabel, shownName, STANDING, standing, workKey } from '../../shared/work.ts';
import { installBrandChips } from './city/brand.ts';
import { Offices, buildingName, officeRepo } from './work/offices.ts';
import { buildBoardroom } from './rooms/boardroom.ts';
import { Voice, type Outcome } from './voice/index.ts';
import { speakButton } from './voice/button.ts';
import type { Intent } from './voice/commands.ts';

/** A real city's district on the map: this far (meters) each way from where you started. */
const DISTRICT = 900;
/** A phone or a tablet: no keys to name. */
const TOUCH = matchMedia('(pointer: coarse)').matches;
/** How far out to sea (meters) you can go from Default City's shore. */
const OFFSHORE = 220;

installBrandChips();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ------------------------------------------------------------------ the game
const VEHICLES: { key: string; id: VehicleId; label: string; icon: string }[] = [
  { key: 'Digit1', id: 'foot', label: 'On foot', icon: '🚶' }, { key: 'Digit2', id: 'skate', label: 'Skate', icon: '🛹' },
  { key: 'Digit3', id: 'bike', label: 'Bike', icon: '🚲' }, { key: 'Digit4', id: 'jeep', label: 'Jeep', icon: '🚙' },
  { key: 'Digit5', id: 'plane', label: 'Plane', icon: '🛩️' }, { key: 'Digit6', id: 'kayak', label: 'Kayak', icon: '🛶' },
  { key: 'Digit7', id: 'boat', label: 'Boat', icon: '🚤' }, { key: 'Digit8', id: 'shuttle', label: 'Shuttle', icon: '🚀' },
];

// One world per page: a second start (a double click, a script) would run two game loops on one canvas.
let started = false;
export async function start(where: CityId | GeoPlace) {
  if (started) return;
  started = true;
  closePanel();
  const say = loading.say;
  const real = typeof where !== 'string';

  say(DEMO ? 'Finding the projects…' : 'Reading your GitHub…');
  // Without GitHub the city still loads, just with no repo buildings (they move in once you connect).
  const [repos, agents, , showcase, initialActivity] = await Promise.all([
    api.repos().catch(() => [] as Repo[]), api.agents().catch(() => [] as AgentInfo[]), loadCharacters(say), loadShowcase(),
    fetchSshcodeActivity().catch(() => null),
    projects.start(),
  ]);
  let activity = projects.hidden ? null : initialActivity;
  knowRepos(repos);
  /** Your private repos that left the city when they were hidden. They come back, to where they were, once they may be shown. */
  const putAway = new Set<string>();
  const localProjects = (feed: SshcodeActivity | null) => (feed?.projects ?? [])
    .filter((project) => !repos.some((repo) => repo.name === projectKey(project, repos)) && !putAway.has(project.name))
    .map(activityRepo);
  // Famous public projects to visit: on their own without GitHub, or next to yours when switched on in
  // Settings. `repos` stays your own (the phone only knows those); only the city gets both.
  // The classic cities place by score alone, so there the showcase only fills an otherwise empty city.
  const local = localProjects(activity);
  // A project you added has the building that carries its name; the ones with no repo get a building of their own.
  const ownOffices = (known: string[]) => projects.list.filter((p) => !known.includes(buildingName(p, known))).map(officeRepo);
  const owners = [...repos, ...local, ...ownOffices([...repos, ...local].map((r) => r.name))];
  const guests = showcase.repos.filter((g) => !owners.some((r) => r.name.toLowerCase() === g.name.toLowerCase()));
  const worldRepos = guests.length && (real || !repos.length) ? [...owners, ...guests] : owners;
  const engine = new Engine($('game') as HTMLCanvasElement);
  // A lost picture: the browser may give it back, and early on the city can be drawn again. Once its shapes have gone to
  // the graphics card they are not kept here as well, so then only opening it again helps. Frames say which it is.
  let missing: ReturnType<typeof setTimeout> | undefined;
  const lookIn = (ms: number) => { clearTimeout(missing); missing = setTimeout(() => { if (engine.drawn < WHOLE) loading.lost(); }, ms); };
  $('game').addEventListener('webglcontextlost', () => lookIn(4000));
  $('game').addEventListener('webglcontextrestored', () => lookIn(1500));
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
   * page starts again in the new place (the agents keep working: they run in their own apps, not here). The weather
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
    working: () => activity?.active.length ?? 0,
    openSettings: () => toggleSettings(), track,
    cities: () => cityList(),
    pickCity: (id) => { const c = CITY_CHOICES.find((x) => x.id === id); if (c) switchCity(c.place); },
    anywhere: () => openMap(false, { search0: true }),
    cityMap: { on: () => !!overlook?.active, open: () => { void toggleCityView(); } },
    waiting: () => attention(),
    agents: () => {
      const n = workingNow(), ask = attention();
      return work ? [{ label: DEMO ? 'Sample activity' : 'Activity', note: ask ? `${ask} ${ask > 1 ? 'need' : 'needs'} you` : n ? `${n} working` : TOUCH ? 'Who is at work' : `Press ${keymap.label('chat')}`, open: () => work!.summon() }] : [];
    },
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
    residentOffice: (name) => (residents?.snapshot ?? []).filter((r) => r.site.repo.name === name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map((r) => ({
        id: r.id, name: r.name, title: r.title, waiting: r.phase === 'Waiting for input', seed: hashStr(r.id), accent: botAccent(r.provider, r.model), open: () => openAgent(r.id),
        status: r.phase === 'Waiting for input' ? STANDING.ask : closedStep(runOf(r.id)?.doing) || STANDING.work,
      })),
    masked: () => projects.hidden,
    openWork: (building) => { closePanel(); work?.open({ building }); },
    enterBuilding: (r) => enterBuilding(r),
    exitBuilding: (how) => exitBuilding(how),
  };

  // ---- Building doors & labels ----
  const siteByRepo = new Map<string, Site>(place.sites.map((s) => [s.repo.name, s]));
  const arrivals = new ProjectArrivals(place.world, labels);
  const timeline = new CityTimeline();
  const rewind = earth && !DEMO ? new CityRewind(labels) : null;
  const residents = earth ? new CityResidents(earth, place.world, labels, interactions, openAgent, (home) => {
    void enterAgentApartment(home);
  }) : null;
  // The city as a map: wherever there is a real map under it, with or without agents living in it.
  const overlook = earth ? new CityOverlook(engine.camera, $('game') as HTMLCanvasElement, input, place.world, timeline, {
    meet: (resident) => { void meetResident(resident); },
    walk: (resident) => {
      if (!residents?.startWalk(resident.id)) toast(`No clear walk is available for <b>${esc(resident.name)}</b> right now.`);
    },
    details: (resident) => openAgent(resident.id),
    meetup: (resident, kind) => {
      if (!residents?.planMeetup(resident.id, kind)) toast('No coworker or reachable meetup spot is available for this project right now.');
    },
    sites: () => (sitesHere() ? place.sites : []),
    describe: (spot) => {
      const s = spot.site;
      if (s) {
        const n = agentsByRepo().get(s.repo.name) ?? 0;
        return { title: shownName(s.repo), mark: markHtml(s.repo),
          sub: offices.doorWords(s) ?? (n ? `${n} agent${n > 1 ? 's' : ''} working` : s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)) };
      }
      const area = earth.area(spot.point.x, spot.point.z);
      const street = place.locationName(spot.point.x, spot.point.z);
      return { title: street || area.place || place.title, sub: [street ? area.place : '', area.sub].filter(Boolean).join(', ') || place.title };
    },
    dropIn: (spot) => { void dropIn(spot); },
    // An agent, or its speech bubble: the map follows it, and what it is working on opens beside that.
    picked: (id) => {
      const sample = DEMO ? sampleOf(id) : null;
      if (sample) countDemo('demo_sample', { id: sample.id });
      openAgent(id);
    },
    acts: (spot) => (spot.site ? buildingActs(spot.site) : []),
  }, !!residents) : null;
  // Activity shows the people picked on the map: the residents panel waits until asked for (Residents, in there).
  if (overlook && residents) overlook.autoRoster = false;
  /** What can be done with a building's project, on the card over it. The first is what you most likely came for. */
  function buildingActs(site: Site): { label: string; run(): void }[] {
    const acts: { label: string; run(): void }[] = [];
    const own = offices.projectOf(site), here = itemsIn(site.repo.name);
    // One piece of work opens as itself. Several are listed, to choose from.
    if (here.length) acts.push({ label: here.length === 1 ? 'See the work' : `Choose work (${here.length})`, run: () => work?.open({ building: site.repo.name }) });
    if (offices.isHeadquarters(site)) acts.push({ label: 'Who is working', run: () => work?.open() }, { label: `Visit ${theChair()}`, run: () => { void visitMaster(); } });
    // A label on the building, and nothing else: who is at work in it goes on, and stays on the list.
    if (own && own.id !== 'general') acts.push({ label: own.finishedAt ? 'Reopen project' : 'Finish project', run: () => { void projects.finish(own.id, !own.finishedAt).then(() => { tagNews = ''; }, (e: Error) => toast(esc(e.message))); } });
    return acts;
  }
  const knownFrom = projects.turn;
  const saved = new SavedRuns(ctx.agents, { hidden: () => projects.hidden, ask: api.agents });
  /** Read them again. `still`: whether what that was asked for is still there. */
  const readSaved = async (still?: () => boolean) => { const counts = await saved.read(still); if (counts) followSaved(); return counts; };
  /** The sessions or the saved runs changed: what one says of the other, and both of the briefing. */
  function followSaved() {
    saved.catchUp(() => activity, savedChanged);
    settleWaiting();
  }
  const savedChanged = () => { settleWaiting(); syncResidents(); };
  /** How many saved runs waited when the numbers at the buildings were last asked for. */
  let waited = -1;
  function settleWaiting() {
    settleBriefing(briefed);
    const now = waitingRuns().length;
    if (waited >= 0 && now !== waited) pulse.load();
    waited = now;
  }
  /** Everything at work in the city, and lately: the sessions of the apps on this computer, and the runs that Agent Lab left in earlier versions. */
  const { savedRuns, waitingRuns, itemsIn, findWork, attention, workingNow, runOf, agentOf, asks: stillAsks, waits, pick } = cityWork({ feed: () => activity, saved: () => ctx.agents.values(), hidden: () => projects.hidden, buildingOf: activityBuilding });
  const briefed = { waits, waiting: waitingRuns, heard: (told: AgentInfo[]) => saved.heard(told, () => activity, savedChanged) };
  /** An agent, or its speech bubble, was picked: what it is on, and the way to the original. */
  function openAgent(id: string) {
    if (id === MASTER) { work?.open(); return; }
    const item = pick(id);
    closePanel();
    work?.open({ agent: item?.id ?? id });
  }
  const cssColor = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  /** The Chairman in lists and rooms: he has no body on the street, so he goes by this id rather than a resident's. */
  const MASTER = 'master';
  /** The color of the Chairman's bot: that of the AI app picked in an earlier setup, else of the first one here. */
  const masterAccent = () => botAccent(pickedAgent() ?? 'claude');
  const accentOf = (item: WorkItem) => botAccent(item.run?.provider ?? ctx.agents.get(item.native ?? '')?.provider ?? '', item.run?.model);
  /** Where the panels over the map are on screen (Activity, the residents, the small map): tags keep out from under them. */
  function panelBoxes() {
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.ow-work, .city-view-roster, .city-map-card, .ow-minimap, .ow-now')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden') boxes.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 });
    }
    return boxes;
  }
  let streetFirstPerson = false;
  /** Activity (made further down, once everything it reaches is there). */
  let work: WorkPanel | null = null;
  cityScene.add(arrivals.group);
  if (residents) cityScene.add(residents.group);
  if (rewind) cityScene.add(rewind.group);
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
  const nativeWork = (repo: string) => waitingRuns().filter((a) => a.repo === repo).length;
  // The buildings of your own projects: which windows are lit and which doors are locked.
  const offices = new Offices({
    scene: cityScene, sites: () => siteByRepo, night: () => dayNight.night, work: (site) => (activityCounts.get(site.repo.name) ?? 0) + nativeWork(site.repo.name),
  });
  const agentsByRepo = () => new Map(activityCounts);
  const sitesHere = () => !earth || earth.atHome;
  const LABEL_DIST = { landmark: 1400, tower: 800, midrise: 320, small: 160 } as const;
  function addCityInteractions() {
    interactions.clear();
    if (!sitesHere()) { labels.clear(); return; }
    for (const s of place.sites) interactions.add(doorOf(s));
    refreshCityLabels();
  }
  /** How far from the door its prompt still shows. */
  const doorReach = (s: Site) => s.repo.tier === 'landmark' ? 6 : 4.5;
  /** The prompt at a project's door. A workplace nobody is in is locked: you have the key. */
  function doorOf(s: Site) {
    const words = offices.doorWords(s);
    return {
      id: `door:${s.repo.name}`, position: s.approach, radius: doorReach(s),
      label: `${offices.locked(s) ? 'Unlock' : s.repo.sshcodeProject ? 'See the work at' : s.repo.showcase ? 'Visit' : 'Enter'} ${shownName(s.repo)}`,
      sub: words ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)),
      action: () => enterBuilding(s.repo),
    };
  }
  offices.onChange = () => {
    if (interior || generic || busy || !sitesHere()) return;
    for (const s of place.sites) interactions.add(doorOf(s));
    refreshCityLabels();
  };
  /** Who has something to say in a building: its agents at the desk, the ones who need you among them. */
  function speakersIn(site: Site): Speaker[] {
    if (!prefs.taskBubbles) return [];
    const out: Speaker[] = [];
    const look = (accent: number) => ({ kind: botFamily(accent), color: cssColor(accent) });
    // Someone still out on the street says it there (residents.ts).
    const outside = new Set(residents?.snapshot.filter((r) => !['At work', 'Waiting for input', 'Sleeping'].includes(r.phase)).map((r) => r.id));
    for (const run of activity?.active ?? []) {
      const id = `sshcode:${run.residentId}`;
      if (activityBuilding(run) === site.repo.name && !outside.has(id)) out.push({ id, app: appName(run.provider), doing: run.doing, mood: run.status === 'waiting' ? 'ask' : 'work', ...look(botAccent(run.provider, run.model)) });
    }
    for (const a of waitingRuns()) {
      const id = agentOf(a);
      if (a.repo === site.repo.name && !outside.has(id)) out.push({ id, app: appName(a.provider), mood: 'ask', ...look(botAccent(a.provider)) });
    }
    return out;
  }
  /** Several agents in one building take turns to speak, this long each. */
  const TURN_MS = 5000;
  /** `again`: only what the tags say has changed, so they stay where they are. */
  function refreshCityLabels(again = false) {
    if (!again) labels.clear();
    if (!sitesHere()) return;
    const busy = agentsByRepo();
    const onMap = !!overlook?.active;
    const workplaces = new Set(onMap ? offices.workplaces() : []);
    for (const s of place.sites) {
      const n = busy.get(s.repo.name) ?? 0;
      if (onMap) {
        // From above: a building with work in it gets a tag you can read from any height, and so does the Chairman's.
        // The rest are named quietly as you come closer, so the buildings and their windows stay in view. The door
        // signs belong to the street.
        const works = workplaces.has(s), open = works && !offices.locked(s), live = n > 0;
        const done = works && !live && !!offices.finished(s);
        const asks = n ? itemsIn(s.repo.name).filter((x) => x.standing === 'ask').length : 0;
        const words = asks ? `${asks} ${asks > 1 ? 'need' : 'needs'} you` : n ? `${n} working` : done ? 'Finished' : open ? (offices.isHeadquarters(s) ? `${esc(TheChair())} is in` : 'Open') : '';
        const speakers = speakersIn(s), who = speakers[Math.floor(Date.now() / TURN_MS) % (speakers.length || 1)];
        const top = new THREE.Vector3(s.top.x, s.top.y + 6, s.top.z);
        if (who) {
          labels.set(`b:${s.repo.name}`, top, speech(who, s.repo.name, speakers.length - 1), { maxDist: 1e6, cls: bubbleClass(who.mood), rank: who.mood === 'work' ? 6 : 7, always: true });
          continue;
        }
        // Every project wears its mark (its logo, or its initials on its own color: city/marks.ts), the same one its roof is banded in.
        labels.set(`b:${s.repo.name}`, top, `${markHtml(s.repo)}${esc(shownName(s.repo))}${words ? `<small>${words}</small>` : ''}`,
          { maxDist: live || open ? 1e6 : LABEL_DIST[s.repo.tier] * (s.repo.showcase ? 2 : 3.5), cls: `project ${asks ? 'agent tone-wait' : n ? 'agent' : done ? 'quiet done' : open ? 'workplace' : 'quiet'}`, rank: live ? 5 : open ? 4 : works ? 2 : s.repo.showcase ? 0 : 1 });
        continue;
      }
      labels.set(`b:${s.repo.name}`, new THREE.Vector3(s.top.x, s.top.y + 10, s.top.z),
        `${esc(shownName(s.repo))}${s.repo.showcase ? '<small>Public project</small>' : ''}${n ? `<small style="color:var(--good)">⚙ ${n} agent${n > 1 ? 's' : ''} working</small>` : ''}`,
        { maxDist: LABEL_DIST[s.repo.tier], minDist: 30, cls: n ? 'agent' : '' });
      labels.set(`d:${s.repo.name}`, s.door.clone().add(new THREE.Vector3(0, 7.2, 0)).addScaledVector(s.doorOut, 1), `${esc(shownName(s.repo))}<small>${esc(offices.doorWords(s) ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)))}</small>`, { maxDist: 40 });
    }
  }
  addCityInteractions();
  if (earth) earth.onRebase = () => { offices.reset(); if (!interior && !generic) addCityInteractions(); };
  // Long flights re-center the world under you: carry the player (and their ride) across.
  if (earth) earth.onShift = (map) => { player.shift(map); xrShift?.(map); };
  let xrShift: ((map: (v: THREE.Vector3) => void) => void) | null = null;
  // The state of the work on the buildings: CI beacons, lit floors, releases, commits, walk-by news.
  const partsNear = earth ? (x: number, z: number, r: number) => earth.footprintsNear(x, z, r).map((n) => ({ ring: n.ring, base: n.fp.base, top: n.fp.top, cx: n.cx, cz: n.cz })) : undefined;
  const cityPulse = installCityPulse({ sites: place.sites, scene: cityScene, camera: engine.camera, agents: waitingRuns, otherAgents: () => activityCounts, visible: sitesHere, night: () => dayNight.night, partsNear });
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
      setWorking(name, 'agents', Math.max(pulse.get(name)?.activeAgents ?? 0, (activityCounts.get(name) ?? 0) + nativeWork(name)));
      setWorking(name, 'chats', offices.lit(site));
    }
  }

  // The socket brings what changes in the city (the pulse, projects, teammates). The web demo has none: its samples are
  // played inside the page (work/demoFeed.ts).
  if (!DEMO) connectLive();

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
      const asked = projects.turn, it = await buildInterior(ctx, repo, s ? { capture: cityView, origin: s.door.clone(), yaw: Math.atan2(-s.doorOut.x, -s.doorOut.z), footprint: (s as Site & { fp?: { ring: number[] } }).fp?.ring } : undefined);
      // Hidden on the way in.
      if (revoked(repo)) { it.dispose(); throw new Error('It is hidden now.'); }
      interior = it;
      // Hidden and shown again on the way in: what it was given may be from the time between.
      if (projects.turn !== asked) it.privacy();
      cityScene.remove(robot.root);
      it.scene.add(robot.root);
      engine.setScene(it.scene);
      labels.occluder = null;
      player.setWorld(it.world, it.spawn, it.spawnFacing);
      ambience.indoor = true;
    } catch (e) {
      console.error(e);
      toast(revoked(repo) ? 'That project is hidden now.' : `Couldn't open ${esc(repo.name)}: ${esc((e as Error).message)}`);
      addCityInteractions();
    }
    await fade(false);
    busy = false;
  }
  async function exitBuilding(how: 'door' | 'roof' = 'door') {
    if (busy || !interior) return;
    busy = true;
    await fade(true);
    stepOut(how);
    await fade(false);
    busy = false;
  }
  /** A repo of yours that may not be shown now. (Not known for sure, they stay: hiding one takes the server's word.) */
  const revoked = (repo: Repo) => repo.isPrivate && !repo.showcase && !repo.sshcodeProject && !repo.chatProject && projects.hidden && !projects.unsure;
  /** Out of the building and into the city, in one step. */
  function stepOut(how: 'door' | 'roof') {
    if (!interior) return;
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
  }

  // ---- Every other building: walk up to a wall and press E ----
  /** `site`: the project whose office it is, and what the room is called when that may be said. */
  let generic: { it: GenericInterior; hit: BuildingHit; office?: { site: Site; name: string } } | null = null;
  /** A project of this computer that may not be named now. */
  const concealed = (repo: Repo) => revoked(repo) || projects.hidden && (!!repo.sshcodeProject || (!!repo.chatProject && !projects.list.some((p) => p.id === repo.chatProject)));
  const roomName = (office: { site: Site; name: string }) => (concealed(office.site.repo) ? 'Private project' : office.name);
  /** The project whose office you are standing in (null in any other room). */
  let officeSite: Site | null = null;
  let directory: ReturnType<typeof openDirectory> | null = null;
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
  /** Name and step over every agent in the room you're standing in. */
  const tagged = new Set<string>();
  function tagOccupants() {
    const spots = generic?.it.occupantSpots?.() ?? [];
    const seen = new Set<string>();
    for (const spot of spots) {
      if (spot.id === MASTER) {
        seen.add(`room:${MASTER}`);
        labels.set(`room:${MASTER}`, new THREE.Vector3(spot.position.x, spot.position.y + 2.3, spot.position.z), `${esc(chairName())}<small>See who is working</small>`, { cls: 'agent', maxDist: 22 });
        continue;
      }
      const r = residents?.snapshot.find((x) => x.id === spot.id);
      if (!r) continue;
      const key = `room:${spot.id}`;
      seen.add(key);
      const mood: Mood | null = r.phase === 'Sleeping' || !prefs.taskBubbles ? null : r.state === 'waiting' ? 'ask' : r.state === 'running' ? 'work' : null;
      const run = runOf(r.id), accent = botAccent(r.provider, r.model);
      if (mood) {
        labels.set(key, new THREE.Vector3(spot.position.x, spot.position.y + 2.15, spot.position.z), speech({ id: r.id, app: appName(r.provider), doing: run?.doing, mood, kind: botFamily(accent), color: cssColor(accent) }, r.site.repo.name), { cls: bubbleClass(mood), maxDist: 18 });
        continue;
      }
      labels.set(key, new THREE.Vector3(spot.position.x, spot.position.y + (r.phase === 'Sleeping' ? 1.3 : 2.15), spot.position.z),
        `${esc(r.name)}<small>${esc(projectLabel(r.site.repo.name))}</small><small>${r.phase === 'Sleeping' ? 'Asleep' : esc(r.phase)}</small>`, { cls: 'agent', maxDist: 18 });
    }
    for (const key of tagged) if (!seen.has(key)) labels.remove(key);
    tagged.clear();
    for (const key of seen) tagged.add(key);
  }
  async function enterGeneric(hit: BuildingHit, kindOverride?: ReturnType<typeof kindOf>, make?: () => GenericInterior,
    activityRoom?: { name: string; site?: Site; occupants: NonNullable<BuildingInfo['occupants']> }) {
    if (busy || interior || generic) return;
    busy = true;
    await fade(true);
    try {
      const f = hit.fp;
      const ring = f.ring.map((v, i) => v - (i % 2 ? f.cz : f.cx));
      // (Asked for now, not when the door was opened: it may have been hidden on the way in.)
      const office = activityRoom?.site && { site: activityRoom.site, name: activityRoom.name };
      const it = make ? make() : buildGenericInterior({ key: f.key, ring, height: f.h, kind: kindOverride ?? kindOf(hit), name: office ? roomName(office) : activityRoom?.name ?? f.poi?.name, poi: activityRoom ? undefined : f.poi, occupants: activityRoom?.occupants, doorWall: hit.wall, seed: f.key, country: earth?.country, view: { capture: cityView, origin: new THREE.Vector3(f.cx, hit.point.y, f.cz), yaw: 0, footprint: hit.ring }, pmrem: engine.pmrem, sun: dayNight.sun, lite: engine.renderer.xr.isPresenting });
      generic = { it, hit, office };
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
  async function dropAt(lat: number, lon: number, name: string): Promise<boolean> {
    if (!earth || busy) return false;
    let there = false;
    overlook?.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    busy = true;
    await fade(true);
    const t = toast(`Flying to <b>${esc(name)}</b>…`, 60000);
    try {
      const pos = await earth.teleport(lat, lon, (m) => { if (t) t.innerHTML = esc(m); });
      player.setWorld(place.world, pos, player.facing);
      there = true;
      if (haversine(earth.home, { lat, lon }) > 2000) track('explore_teleport', { km: Math.round(haversine(earth.home, { lat, lon }) / 1000) });
    } catch (e) {
      toast(`Couldn't get there: ${esc((e as Error).message)}`);
    }
    t?.remove();
    await fade(false);
    busy = false;
    return there;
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
   * Where to stand outside a door: on the street in front of it, on open ground where the door's prompt
   * already shows (a phone has no walking, so there is no stepping closer), else the nearest open spot
   * (not inside a wall, on top of a canopy or in water). Faces the door.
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
    search: for (const near of [true, false]) for (const d of [6, 5, 7, 4, 8, 3.5, 9, 3, 10, 2.5]) for (const l of [0, 1.5, -1.5, 3, -3]) {
      if (near !== Math.hypot(d, l) < doorReach(s)) continue;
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
        toast(TOUCH ? 'You are on the street. Drag to look around. <b>City map</b> takes you back up.' : `You are on the street. Press <b>${keymap.label('city-view')}</b> for the city map.`, 7000);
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
      toast(`The office entrance for <b>${esc(roomName({ site, name: shownName(site.repo) }))}</b> is unavailable in this neighborhood.`);
      if (site.repo.sshcodeProject) showActivity(site);
      return Promise.resolve();
    }
    const atDesks = () => (residents?.snapshot ?? []).filter((r) =>
      r.site.repo.name === site.repo.name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map(asRoomOccupant);
    // The Chairman's building is his boardroom: he is at his desk, whoever else works here sits at the board table.
    const room = offices.isHeadquarters(site)
      ? enterGeneric(hit, 'office', () => buildBoardroom({
        people: () => [masterOccupant(), ...atDesks()], arrive, pmrem: engine.pmrem, lite: engine.renderer.xr.isPresenting,
        glow: (strength) => { engine.bloom.strength = strength; }, title: `${shownName(site.repo)} · The Boardroom`,
      }))
      : enterGeneric(hit, 'office', undefined, { name: shownName(site.repo), site, occupants: { kind: 'working', list: atDesks } });
    return room.then(() => { officeSite = generic ? site : null; });
  }
  const masterOccupant = () => ({
    id: MASTER, name: chairName(), seed: 11, action: () => work?.open(), task: summaryWords(), accent: masterAccent(),
    waiting: false, resting: true, label: 'See who is working', lead: true, listening: voice?.state.phase === 'listening', talking: !!voice?.state.talking,
  });
  const summaryWords = () => { const n = workingNow(), ask = attention(); return [ask ? `${ask} ${ask > 1 ? 'need' : 'needs'} you` : '', n ? `${n} working` : ''].filter(Boolean).join(', ') || 'Nobody is at work'; };
  /** Go and stand before the Chairman's desk: across town if need be, then through his door. */
  async function visitMaster() {
    const site = offices.headquarters();
    if (!site) { toast("The Chairman's office is not on this map."); return; }
    if (busy || photo.active) return;
    closePanel();
    if (generic && officeSite === site) { work?.open(); return; }
    streetFirstPerson = true;
    await travelTo(site);
    await enterResidentOffice(site, 'desk');
    track('chairman_visited', {});
  }
  const asRoomOccupant = (r: ResidentInfo) => ({
    id: r.id, name: r.name, seed: hashStr(r.id), action: () => openAgent(r.id), task: r.title,
    accent: botAccent(r.provider, r.model), waiting: r.phase === 'Waiting for input', label: 'See the work',
  });
  /** What is going on in a building, to choose from. */
  function showActivity(site: Site) { closePanel(); work?.open({ building: site.repo.name }); }
  /** The walk to the building once more. */
  const watchArrival = (item: WorkItem) => {
    const site = siteByRepo.get(item.building);
    if (site) void travelTo(site).then(() => arrivals.start(`replay:${++replayId}`, item.app, site, .5));
  };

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
      // (One that ended with a question which nobody answered yet waits, whatever its app says.)
      const asks = stillAsks(run), state = asks ? 'waiting' : run.finishedAt ? 'idle' : run.status === 'waiting' ? 'waiting'
        : run.status === 'running' ? 'running' : 'prompted';
      jobs.set(residentId, { id: residentId, name: appName(run.provider), provider: run.provider, failed: standing(run) === 'error',
        title: `${appName(run.provider)} · ${STANDING[asks ? 'ask' : standing(run)]}`, doing: run.doing, model: run.model, state, site, assignmentId: run.id,
        parentId: run.parentResidentId ? `sshcode:${run.parentResidentId}` : undefined });
    }
    for (const agent of savedRuns()) {
      const site = siteByRepo.get(agent.repo);
      if (!site) continue;
      const state = agent.status === 'needs_input' ? 'waiting' : 'idle';
      const id = `openworld:${agent.id}`;
      jobs.set(id, { id, name: agent.name, provider: agent.provider === 'codex' ? 'Codex'
        : agent.provider === 'gemini' ? 'Gemini' : agent.provider === 'grok' ? 'Grok'
        : agent.provider === 'opencode' ? 'OpenCode' : 'Claude Code', title: `${appName(agent.provider)} · Agent Lab`, state, site, assignmentId: agent.id });
    }
    const ordered = [...jobs.values()].sort((a, b) => Number(a.state === 'idle') - Number(b.state === 'idle'));
    // Whoever is at work has a place in the city; the rest fill the apartments that are left.
    const busyOthers = ordered.filter((job) => job.state !== 'idle').length;
    residents.sync(ordered.slice(0, Math.max(busyOthers, 16)));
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
            name: resident.meetup.name, site,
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

  /** Watch an agent go about its day: the map rides along with it. */
  async function followWork(item: WorkItem) {
    const sample = DEMO ? sampleOf(item.id) : null;
    if (sample) {
      track('demo_sample', { id: sample.id });
      countDemo('demo_sample', { id: sample.id });
      if (demoFeed.start(sample.id, Date.now() / 1000)) await refreshSshcode();
    }
    if (overlook && !overlook.active) await toggleCityView();
    // On a phone the sheet steps aside: the agent has the screen.
    if (matchMedia('(max-width: 700px)').matches) work?.close();
    if (overlook?.active && residents?.snapshot.some((r) => r.id === item.id)) { overlook.watch(item.id); return; }
    const site = siteByRepo.get(item.building);
    if (site) await travelTo(site); else toast('This agent has no place in the city yet.');
  }

  /** The residents list lives on the map: go there if need be, then bring it out. */
  async function showResidents() {
    if (!overlook) return;
    if (!overlook.active) await toggleCityView();
    if (!overlook.showResidents()) { toast('The residents list opens on the city map.'); return; }
    // Both have the same corner.
    work?.close();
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
  let activitySyncing: Promise<boolean> | null = null;
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  /** Read who is at work, now. False when it could not be read (the last that was known stays). One read at a time. */
  function refreshSshcode(): Promise<boolean> {
    clearTimeout(activityTimer);
    return activitySyncing ??= readActivity().finally(() => {
      activitySyncing = null;
      activityTimer = setTimeout(refreshSshcode, 2500);
    });
  }
  /** Who stopped, or stopped to ask, since the last look: say so when nobody is looking at this window. */
  function tellNews(was: SshcodeActivity, next: SshcodeActivity) {
    const before = new Map(was.active.map((run) => [run.id, run.status]));
    const project = (run: SshcodeRun) => projectLabel(next.projects.find((x) => x.id === run.projectId)?.name ?? '');
    for (const run of [...next.active, ...next.recent]) {
      const old = before.get(run.id), how = standing(run);
      if (old === undefined || old === run.status || how === 'work') continue;
      const open = () => openAgent(`sshcode:${run.residentId}`), words = `${appName(run.provider)} · ${STANDING[how]}`;
      if (how !== 'done') {
        const note = workToast(`<b>${esc(project(run))}</b> · ${esc(words)}`, 9000);
        note.style.cursor = 'pointer';
        note.addEventListener('click', () => { note.remove(); open(); });
      }
      // And when OpenWorld is not the window in front: a desktop notification, if you asked for them.
      if (notify(project(run), words, `ow-work-${run.residentId}`, open)) track('chat_notified', { error: how === 'error' });
    }
  }
  /** Reads are numbered as they are asked for: an answer that was asked for before the one on show is too late to count. */
  const reads = new Newest<SshcodeActivity>(activity, () => projects.hidden);
  /** A session in the newest of them, from the moment that came. (`activity` follows once its buildings are up.) */
  const latestRun = (key: string) => [...reads.value?.active ?? [], ...reads.value?.recent ?? []].find((run) => workKey(run) === key);
  /** The classic cities have no other building to give: theirs wait here, and get their doors and tags back. */
  const setAside: Site[] = [];
  function bringBack(allowed: (repo: Repo) => boolean) {
    let any = false;
    for (let i = setAside.length - 1; i >= 0; i--) {
      if (!allowed(setAside[i].repo)) continue;
      const [site] = setAside.splice(i, 1);
      place.sites.push(site);
      siteByRepo.set(site.repo.name, site);
      any = true;
    }
    if (any && !interior && !generic && !busy) addCityInteractions();
  }
  /** Take buildings out of the city: the ones that may no longer be shown. */
  function dropSites(gone: Site[], keep = projects.unsure) {
    if (!gone.length) return;
    const names = new Set(gone.map((site) => site.repo.name));
    // Not known for sure: they come back where they were as soon as it is.
    if (earth) earth.removeProjectSites(names, keep);
    else for (let i = place.sites.length - 1; i >= 0; i--) if (names.has(place.sites[i].repo.name)) setAside.push(...place.sites.splice(i, 1));
    directory?.close();
    for (const note of document.querySelectorAll('#toasts .toast')) if ([...names].some((name) => note.textContent?.includes(name) || note.textContent?.includes(projectLabel(name)))) note.remove();
    for (const name of names) siteByRepo.delete(name);
    if (waypoint && names.has(waypoint.name)) waypoint = null;
    if (minimap?.waypoint?.name && names.has(minimap.waypoint.name)) minimap.waypoint = null;
    // The flight there goes on, to a place without a name.
    if (autopilot.target && names.has(autopilot.target.name)) autopilot.target.name = 'the waypoint';
    offices.reset();
    if (!interior && !generic && !busy) addCityInteractions();
  }
  /** Private projects were hidden, here or in another window. Every read that was asked for before this is out of date. */
  function hideProjects() {
    const now = projects.unsure ? 'unsure' : 'sure', news = now !== hid;
    hid = now;
    saved.forget();
    void takeActivity(null, reads.hide());
    residents?.forget((id) => id.startsWith('openworld:'));
    const listed = new Set(projects.list.map((p) => p.id));
    dropSites([...siteByRepo.values()].filter(({ repo }) => repo.sshcodeProject || (repo.chatProject && !listed.has(repo.chatProject))));
    if (news && now === 'sure') {
      // Now it is sure: nothing is kept for coming back.
      earth?.removeProjectSites(new Set());
      hideRepos();
    }
    // Not known for sure: the buildings stay, without what was counted of this computer's own runs.
    if (news && now === 'unsure') pulse.forget(() => true);
    if (generic?.office) generic.it.rename?.(roomName(generic.office));
    if (news) redrawAll();
  }
  /** What was last heard: not hidden (''), hidden, or not known for sure. */
  let hid: '' | 'unsure' | 'sure' = '';
  /** Your private repos leave the city, and you leave theirs. Their places are kept, so that they can come back to them. */
  function hideRepos() {
    for (let i = repos.length - 1; i >= 0; i--) if (repos[i].isPrivate) putAway.add(repos.splice(i, 1)[0].name);
    pulse.forget((name) => repos.some((repo) => repo.name === name));
    pulse.load();
    dropSites([...siteByRepo.values()].filter(({ repo }) => revoked(repo)), true);
    if (!interior || !revoked(interior.repo)) return;
    if (!document.querySelector('#panel-root .settings-panel')) closePanel();
    stepOut('door');
    lastDoor = null;
    toast('Private projects are hidden now, so you are back on the street.', 7000);
  }
  /** Every page, message and picture that shows work of this computer: made again now, not when its turn comes. */
  function redrawAll() {
    work?.revoke();
    timeline.clear();
    dropWorkToasts();
    closeNotes();
    directory?.close();
    if (document.querySelector('#panel-root .boardroom-panel')) closePanel();
    overlook?.revoke();
    renewBriefing();
    interior?.privacy();
    generic?.it.redraw?.();
    studio.recheck();
    hud?.forget();
    for (const id of ['hud-location', 'hud-agents']) $(id).textContent = '';
    $('hud-agents').classList.add('hidden');
    if (!interior && !generic && !busy) addCityInteractions();
    retitle();
    redrawXr?.();
  }
  let redrawXr: (() => void) | null = null;
  /** Your private repos may be shown again: ask which there are, and take in the ones that were put away. */
  async function returnRepos() {
    if (projects.hidden || ![...putAway].some((name) => !repos.some((repo) => repo.name === name))) return;
    const { turn } = projects, now = await Promise.race([api.repos(), new Promise<null>((ok) => { setTimeout(() => ok(null), 4500); })]).catch(() => null);
    if (!now || projects.hidden || turn !== projects.turn) return;
    knowRepos(now);
    for (const name of [...putAway]) {
      const repo = now.find((x) => x.name === name);
      if (!repo) putAway.delete(name); else if (!repos.some((x) => x.name === name)) repos.push(repo);
    }
    if (!earth) bringBack((repo) => putAway.has(repo.name));
  }
  /** They may be shown (again). */
  function showProjects() {
    hid = '';
    bringBack((repo) => !!repo.chatProject && projects.list.some((p) => p.id === repo.chatProject));
    if (generic?.office) generic.it.rename?.(roomName(generic.office));
    pulse.load();
    renewBriefing();
    interior?.privacy();
    void readSaved().then(syncResidents, () => {});
    // A repo that comes back has its own building: work in it is not to be given another.
    void returnRepos().then(() => placeProjects()).then(() => refreshSshcode());
  }
  async function readActivity(): Promise<boolean> {
    const n = reads.ask();
    try { return await takeActivity(await fetchSshcodeActivity(), n); }
    catch { return false; /* Keep the last valid snapshot during a short read or connection failure. */ }
  }
  /** Read for one click, whatever else is being read. The city learns from it too, and nobody waits for that. */
  async function freshWork() {
    const n = reads.ask(), feed = await fetchFreshActivity();
    void takeActivity(feed.activity, n).catch(() => false);
    return { ...feed, activity: reads.heard(feed.activity, n) };
  }
  async function takeActivity(read: SshcodeActivity | null, n: number): Promise<boolean> {
    if (!reads.take(read, n)) return true;
    const next = reads.value;
    const signature = JSON.stringify(next);
    // What may no longer be seen goes first, whatever else there is to do.
    if (!next && activity) {
      activity = null;
      activitySignature = signature;
      indexActivity();
      for (const id of startedAgents) arrivals.stop(`sshcode:${id}`);
      startedAgents.clear();
      residents?.forget((id) => id.startsWith('sshcode:'));
      timeline.clear();
      placementProjects = '';
      nextPlacement = 0;
      if (!interior && !generic && !busy) addCityInteractions();
      syncResidents();
      return true;
    }
    if (!earth && next && setAside.length) { const names = new Set(localProjects(next).map((p) => p.name)); bringBack((repo) => !!repo.sshcodeProject && names.has(repo.name)); }
    let additions: Site[] = [];
    const missing = localProjects(next).filter((project) => !siteByRepo.has(project.name));
    const requested = JSON.stringify(missing.map((project) => project.name).sort());
    if (earth && missing.length && sitesHere() && (requested !== placementProjects || Date.now() >= nextPlacement)) {
      // Only for projects the newest read still has: hidden meanwhile, no building goes up.
      additions = await placeWanted(missing, (repo) => localProjects(reads.value).some((project) => project.name === repo.name), earth);
      if (reads.current(n)) { placementProjects = requested; nextPlacement = Date.now() + 30_000; }
    }
    // Something newer came while the buildings went up.
    if (!reads.current(n)) {
      for (const site of additions) siteByRepo.set(site.repo.name, site);
      if (additions.length) activitySignature = '';
      return true;
    }
    if (signature !== activitySignature || additions.length) {
      const live = new Set(next?.active.map((run) => run.id));
      for (const old of activity?.active ?? []) if (!live.has(old.id)) arrivals.stop(`sshcode:${old.id}`);
      for (const site of additions) siteByRepo.set(site.repo.name, site);
      const was = activity;
      activity = next;
      followSaved();
      activitySignature = signature;
      indexActivity();
      // Whoever set out says it on the street from the start, not at a desk first.
      syncResidents();
      if (!DEMO && was && next) tellNews(was, next);
      if (!interior && !generic && !busy) {
        if (additions.length) addCityInteractions();
        else refreshCityLabels();
      }
      startArrivals();
      for (const id of startedAgents) if (!live.has(id)) startedAgents.delete(id);
    // No news of the sessions. A read of the saved runs that failed is made up for all the same.
    } else saved.catchUp(() => activity, savedChanged);
    return true;
  }

  // ---- Home: your apartment on Central Park South, reachable from anywhere on Earth ----
  const home = earth ? new HomeBase(earth, () => new Set(place.sites.map((s) => (s as Site & { fp?: { key: number } }).fp?.key).filter((k): k is number => k != null))) : null;
  if (home) cityScene.add(home.group);
  const enterHome = async () => {
    const hit = home?.hit(), r = home?.resolved;
    if (!hit || !r) return;
    await enterGeneric(hit, 'apartments', () => buildHomeInterior({
      renderer: engine.renderer, city: cityScene, dayNight, robot, hit, floor: r.floor, view: r.view,
      work: () => itemsIn(),
      briefing: currentBriefing,
      openBriefing: () => openBriefingPanel(briefingHooks, 'desk'),
    }));
    // Back home: the briefing is on the desk.
    const b = currentBriefing();
    if (generic && b && waiting(b)) workToast(`<b>Your briefing is on the desk.</b> ${esc(b.headline)}`, 8000);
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

  const briefingHooks: BriefingHooks = {
    travelTo: (repo) => { const s = siteByRepo.get(repo); if (s) void travelTo(s); },
    openAgent: (id) => openAgent(`openworld:${id}`),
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
    busyNames = new Set(place.sites.filter((s) => (counts.get(s.repo.name) ?? 0) > 0 ).map((s) => s.repo.name));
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
      onActivity: work ? () => work!.open() : undefined,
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
    directory = openDirectory(place.sites, agentsByRepo(), place.title, { waypoint: setWaypoint, travel: travelTo,
      activity: (s) => s.repo.sshcodeProject || [...activityKeys.values()].includes(s.repo.name) ? () => showActivity(s) : undefined, home: earth ? { address: HOME.address, waypoint: waypointHome, travel: () => { void goHome(); } } : undefined });
  };
  input.onPress('Tab', showDirectory);
  installSettings({ location: () => hud?.location ?? null });
  // ---- Voice (Speak in Activity, or its key): say it and the city does it ----
  const siteNamed = (name: string) => {
    const own = projects.list.find((p) => p.name.toLowerCase() === name.toLowerCase());
    return siteByRepo.get(name) ?? (own ? offices.site(own.id) : null);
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
        if (!offices.headquarters()) return no("The Chairman's office is not on this map.");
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
          case 'activity': closePanel(); work?.open(); return yes(`${summaryWords()}.`);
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
      case 'close': closePanel(); work?.close(); return yes('Closed.');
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
        const item = itemsIn().find((x) => x.id === intent.agent);
        if (!item) return no('That session was closed or is hidden now.');
        closePanel();
        await followWork(item);
        return yes(`${item.app} in ${item.project}.`);
      }
      case 'ask': {
        // Agents are answered in their own app. This is the way to them.
        const site = intent.project === null ? null : siteNamed(intent.project);
        closePanel();
        work?.open(site ? { building: site.repo.name } : {});
        return no(intent.project === null ? 'Agents are answered in their own app. Here is who is at work.' : `${intent.project} is answered in its own app. Here is its work.`);
      }
      default: return no('');
    }
  }
  const voice: Voice | null = Voice.supported ? new Voice({
    known: () => ({
      projects: [...new Set([...place.sites.map((s) => s.repo.name), ...projects.list.map((p) => p.name)])],
      agents: itemsIn().map((x) => ({ id: x.id, title: `${x.project} ${x.app}` })),
      chair: givenChairName() || undefined,
    }),
    run: obey,
    note: (html, ms) => { toast(html, ms); },
    track,
  }) : null;
  input.onPress('KeyH', () => { if (voice && !photo.active && !studio.busy) voice.toggle(); });
  // ---- Activity (Enter): who is at work, and the way back to each of them ----
  const body = (item: WorkItem) => residents?.snapshot.find((r) => r.id === item.id) ?? null;
  const panel: WorkPanel = work = installWork({
    items: itemsIn,
    find: findWork,
    fresh: freshWork,
    latest: latestRun,
    resident: (item) => (body(item) ? item.id : null),
    look: (item) => ({ color: cssColor(accentOf(item)), kind: botFamily(accentOf(item)) }),
    follow: (item) => { void followWork(item); },
    arrival: watchArrival,
    enter: (building) => { const site = siteByRepo.get(building); if (site) void travelTo(site).then(() => enterResidentOffice(site)); },
    home: (item) => { const r = body(item); if (r) void enterAgentApartment(r.home); },
    freshSaved: readSaved,
    residents: residents && !DEMO ? () => { void showResidents(); } : undefined,
    settings: () => toggleSettings(),
    speak: voice ? (status) => speakButton(voice, status) : undefined,
    keys: () => ({ activity: keymap.label('chat'), map: keymap.label('map'), walk: keymap.label('city-view') }),
  });
  // One button says what there is to do. The web demo: send a sample agent to work and ride along. The app: until the
  // first work of any kind shows up, where it will.
  const idleCity = () => (DEMO || !ctx.agents.size && !activity?.active.length && !activity?.recent.length);
  let firstTask: HTMLButtonElement | null = null;
  if (overlook) {
    firstTask = document.createElement('button');
    firstTask.type = 'button';
    firstTask.className = 'city-first-task';
    firstTask.textContent = DEMO ? 'Follow an agent' : 'Show my agents';
    firstTask.hidden = true;
    let told = false, next = 0;
    firstTask.addEventListener('click', () => {
      if (!DEMO) { panel.summon(); return; }
      if (!told) { track('demo_first_task', {}); toast('This is a sample agent in a sample project.', 7000); }
      told = true;
      const sample = SAMPLES[next++ % SAMPLES.length], item = itemsIn().find((x) => x.id === `sshcode:${sample.id}`);
      if (!item) return;
      // Beside the map there is room to say who this is. A phone keeps the city.
      if (!matchMedia('(max-width: 700px)').matches) panel.open({ agent: item.id });
      void followWork(item);
    });
    $('hud').append(firstTask);
  }
  // The tab says what is going on, for when OpenWorld is one tab among many: who needs you, then who is at work.
  const retitle = () => setTabTitle(workingNow(), attention());
  retitle();
  setInterval(retitle, 2000);
  // A project you add gets its building without a restart (on the real map; classic cities place theirs at the start).
  let placing = false, placeAgain = false;
  const placeProjects = async () => {
    if (!earth || !sitesHere()) return;
    // The list changed while buildings went up: once more after that.
    if (placing) { placeAgain = true; return; }
    await returnRepos();
    if (placing) { placeAgain = true; return; }
    const missing = [...ownOffices([...siteByRepo.keys()]), ...repos.filter((repo) => putAway.has(repo.name) && !siteByRepo.has(repo.name))];
    if (!missing.length) return;
    placing = true;
    try {
      const additions = await placeWanted(missing, (repo) => (repo.chatProject ? projects.list.some((p) => p.id === repo.chatProject) : repos.some((own) => own.name === repo.name)), earth);
      for (const site of additions) { siteByRepo.set(site.repo.name, site); putAway.delete(site.repo.name); }
      if (additions.length && !interior && !generic && !busy) addCityInteractions();
    } catch { /* The map around home is still loading: the next change tries again. */ }
    placing = false;
    if (placeAgain) { placeAgain = false; void placeProjects(); }
  };
  let shownTurn = projects.turn;
  projects.on(() => {
    const turned = shownTurn !== projects.turn;
    shownTurn = projects.turn;
    if (projects.hidden) hideProjects(); else if (turned) showProjects();
    void placeProjects();
  });
  // Hidden, or shown (again), while the city was being built.
  if (projects.hidden) hideProjects(); else if (projects.turn !== knownFrom) showProjects(); else followSaved();
  setTimeout(() => { void placeProjects(); }, 4000);
  // Shown again while you were away from the city: they go up when you are back.
  setInterval(() => { void placeProjects(); }, 30_000);
  input.onPress('Enter', (e) => { if (!photo.active && !studio.busy && !panelOpen() && !worldMapOpen()) openWithKey(e, () => panel.summon()); });
  input.onPress('KeyV', () => { void toggleCityView(); });
  // On the street: through the robot's eyes, or from behind it.
  input.onPress('KeyB', () => { if (!overlook?.active && !busy && !photo.active) streetFirstPerson = !streetFirstPerson; });
  input.onPress('KeyK', () => { if (!busy && !photo.active) toggleSettings(); });
  window.addEventListener('pointerdown', () => ambience.start(), { once: true });

  // ---- HUD ----
  $('hud').classList.remove('hidden');
  toast(local.length
    ? `Your projects are here in <b>${esc(place.title)}</b>. Open the city directory (<b>${keymap.label('directory')}</b>) to find a project, see its work or watch an agent arrive.`
    : DEMO
    ? `Welcome to <b>${esc(place.title)}</b>. The agents here are samples. Follow one to work, or walk into a building.${earth ? ` Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map.` : ''}`
    : guestSites.length && !repos.length
    ? `Welcome to <b>${esc(place.title)}</b>. Until you connect GitHub, the city is home to ${guestSites.length} famous open-source projects, like <b>${esc(guestSites[0].repo.name)}</b>${guestSites[1] ? ` and <b>${esc(guestSites[1].repo.name)}</b>` : ''}. Walk into any of them. Your own repos move in when you connect GitHub in Settings (<b>${keymap.label('settings')}</b>).${earth ? ` Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map.` : ''}`
    : !repos.length
    ? `Welcome to <b>${esc(place.title)}</b>. Connect GitHub in Settings (<b>${keymap.label('settings')}</b>) and your repos move in as buildings. ${earth ? `Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map of the world.` : ''}`
    : earth
    ? `Welcome to <b>${esc(place.title)}</b>. Your ${repos.length} projects moved in; the tallest tower is <b>${esc(place.sites[0]?.repo.name ?? '')}</b>. Hold <b>${keymap.label('jump')}</b> in the air to fly, <b>${keymap.label('map')}</b> for the map of the world, <b>${keymap.label('settings')}</b> for settings.`
    : `Welcome to <b>${esc(place.title)}</b>. Your ${repos.length} projects are here; the tallest tower is <b>${esc(place.sites[0]?.repo.name ?? '')}</b>. Press <b>${keymap.label('directory')}</b> for the directory.`, 10000).classList.add('city-welcome');
  const locEl = $('hud-location'), timeEl = $('hud-time'), agentEl = $('hud-agents'), lookEl = $('click-to-look');
  if (TOUCH) lookEl.textContent = 'Drag to look around';
  let hudTimer = 0;
  let exploredFar = false;
  let wxTimer = 0;
  const headingDeg = () => ((Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)) * 180) / Math.PI + 360) % 360;

  (window as unknown as { __ow: unknown }).__ow = { voice, THREE, player, robot, makeBot, botAccent, nowBar, dayNight, place, earth, ctx, enterBuilding, exitBuilding, engine, dropAt, photo, ride, residents, overlook, timeline, get generic() { return generic; }, get interior() { return interior; }, visitMaster, offices, get work() { return work; }, refresh: refreshSshcode, items: itemsIn, enterGeneric, exitGeneric, get waypoint() { return waypoint; }, setWaypointAt: (lat: number, lon: number, name: string) => { waypoint = { lat, lon, name }; }, autopilot, goHome, pulse: cityPulse.debug, lights: { set: setWorking, level: officeLevel, state: workLight }, studio, team };

  // ---- VR (Meta Quest, WebXR): Enter VR button, controllers, wrist phone ----
  const xr = installXR({
    engine, input, player, robot, earth,
    sun: () => dayNight.sun,
    vehicles: VEHICLES,
    phone: { items: () => itemsIn() },
    status: () => ({
      place: generic ? generic.it.title : interior ? `${interior.repo.name} HQ` : place.locationName(player.position.x, player.position.z),
      time: dayNight.label(),
    }),
    skipTime: () => { if (nowBar) setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; },
    panelOpen, closePanel,
  });
  xrShift = xr.shift;
  redrawXr = xr.redraw;

  // ---- Loop ----
  // ?hold=1 (debugging): don't draw until window.__owRender is set.
  const holdRender = new URLSearchParams(location.search).get('hold') === '1';
  const timer = new THREE.Timer();
  let time = 0;
  let resyncResidents = 0;
  let greeted: string | null = null;
  let tagTick = 0, tagNews = '', panelTick = 0;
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
      offices.update(dt, sitesHere());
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
    if (overlook && (panelTick -= dt) <= 0) {
      panelTick = .3;
      const show = isOverhead && !inReplay && !interior && !generic && !busy;
      if (firstTask) {
        firstTask.hidden = !show || panel.isOpen || !idleCity();
        const words = !DEMO ? 'Show my agents' : overlook.selected && !overlook.touring ? 'Follow another' : 'Follow an agent';
        if (firstTask.textContent !== words) firstTask.textContent = words;
      }
      // Nothing on the map goes under a window: the card over a building stays beside Activity, and tags there wait.
      const box = panel.isOpen && window.innerWidth > 700 ? panel.el.getBoundingClientRect() : null;
      overlook.rightInset = box ? window.innerWidth - box.left : 0;
      labels.keepOut = show ? panelBoxes() : [];
    }
    // The buildings' tags follow the work inside them.
    if (isOverhead && labelsForMap && (tagTick -= dt) <= 0) {
      tagTick = .7;
      // (Speakers take turns, so who is speaking is news too.)
      let news = `${prefs.taskBubbles}${Math.floor(Date.now() / TURN_MS)};`;
      for (const s of place.sites) {
        for (const x of speakersIn(s)) news += `${x.id}:${x.mood}:${taskBubble(x)};`;
        if (offices.finished(s)) news += `${s.repo.name}:done;`;
      }
      if (news !== tagNews) { tagNews = news; refreshCityLabels(true); }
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
    if (engine.drawn === WHOLE) loading.drawn();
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
        const n = activity?.active.length ?? 0;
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
        const n = activity?.active.length ?? 0;
        agentEl.classList.toggle('hidden', n === 0);
        agentEl.textContent = `⚙ ${n} agent${n === 1 ? '' : 's'} working`;
        lookEl.classList.toggle('hidden', input.locked || panelOpen());
        $('minimap').classList.toggle('hidden', !!interior);
      }
      if (!interior) minimap!.draw(player.position, player.yaw);
    }
  }
  say('Turning on the lights…');
  await engine.warm();
  // The renderer's loop (not requestAnimationFrame) keeps running inside a VR session.
  engine.renderer.setAnimationLoop(loop);
  startArrivals();
  activityTimer = setTimeout(refreshSshcode, 1800);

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

  /** Back to where you were. False when you are not there: the place is gone, or a part of the way could not be done. */
  async function resumeSession(s: SavedSession): Promise<boolean> {
    let there = true;
    if (earth && s.lat != null && s.lon != null) {
      const here = earth.frame.toGeo(player.position.x, player.position.z);
      if (haversine(here, { lat: s.lat, lon: s.lon }) > 30) there = await dropAt(s.lat, s.lon, s.label);
    } else if (!earth && s.x != null && s.z != null) player.setWorld(place.world, new THREE.Vector3(s.x, 0, s.z), s.facing);
    else there = false;
    player.facing = player.yaw = s.facing;
    if (there && !s.inside && s.agl > 4) { player.position.y += s.agl; player.mode = 'air'; player.vel.set(0, 0, 0); }
    if (!nowBar || prefs.clock === 'city') dayNight.hour = s.hour;
    // Inside, being in that room is what counts, not how the way to its door went.
    if (s.inside?.kind === 'hq') {
      const site = siteByRepo.get(s.inside.repo);
      if (site && sitesHere()) await enterBuilding(site.repo);
      there = !!site && interior?.repo.name === site.repo.name;
      if (there && s.inside.floor) interior?.debugFloor?.(s.inside.floor);
    } else if (s.inside?.kind === 'home') {
      if (home) {
        await goHome();
        await enterHome();
      }
      there = atHomeInside();
    }
    return there;
  }
  // Going somewhere before the city is shown. When that does not work, the loading screen says so and asks: again, or on
  // without it. How it ended is counted once, under the name it always had: that it opened only when it is on the screen.
  let arrival: Arrival | null = null;
  const arrive = (what: () => string, tell: ConstructorParameters<typeof Arrival>[0], go: () => Promise<boolean>) => {
    const a = arrival = new Arrival(tell);
    window.addEventListener('pagehide', () => a.left());
    return a.go(go, () => loading.ask(`${what()} Did Not Open`, 'The rest of the city is ready.'));
  };
  const resume = takeResume();
  let resumed = false;
  if (resume) {
    say('Going back to where you were…');
    const away = Math.round((Date.now() - resume.savedAt) / 3600_000);
    resumed = await arrive(() => 'Your Last Place', (outcome, leaving) => track('session_resumed', { inside: resume.inside?.kind ?? 'outside', hoursAway: away, outcome }, leaving), () => resumeSession(resume));
  }
  // A link straight into a project: ?repo=<name> walks you into its building, &room=boardroom to its boardroom
  // (what the /boardroom Claude command opens). Anything else on such a link, like the &ask=… of earlier versions, does nothing.
  const link = new URLSearchParams(location.search), linkRepo = link.get('repo')?.toLowerCase();
  let linked = false;
  if (linkRepo && !resume) {
    // On the web demo the public projects are the ones with buildings; anywhere else a link is for your own.
    const r = (DEMO ? place.sites.map((x) => x.repo) : repos).find((x) => x.name.toLowerCase() === linkRepo || x.fullName.toLowerCase() === linkRepo);
    // While private projects are hidden the link may be to one of those: then it is not said which it was.
    if (!r) workToast(DEMO ? `No building for <b>${esc(linkRepo)}</b> in this city.` : projects.hidden ? 'There is no building for that link. Private projects are hidden.' : `No building for <b>${esc(linkRepo)}</b>. It has to be one of your own GitHub repos.`, 8000);
    else {
      const s = siteByRepo.get(r.name);
      say(`Opening ${r.name}…`);
      const from = player.position.clone(), facing = player.facing;
      linked = await arrive(() => (revoked(r) ? 'That Project' : r.name), (outcome, leaving) => track('link_opened', { repo: r.name, room: link.get('room') ?? 'lobby', outcome }, leaving),
        async () => { await (s ? teleportInside(s) : enterBuilding(r)); return interior?.repo.name === r.name; });
      // The way there ended at its door: without it, the visit starts where every visit does.
      if (!linked && !interior && !generic && sitesHere()) player.setWorld(player.world, from, facing);
      if (linked && link.get('room') === 'boardroom') (interior as { toBoardroom?(): void } | null)?.toBoardroom?.();
    }
  }
  // The city opens as a map of all your work, with you in the middle; the street is one click down.
  // (Not when you were brought straight into a building, and ?view=street|map overrides the setting.)
  const viewQ = link.get('view');
  if (overlook && !interior && !generic && !linked && (viewQ === 'map' || (viewQ !== 'street' && prefs.startView === 'map'))) await toggleCityView();
  // The city is shown once it has been drawn: its first frames are the slow ones.
  const arrived = arrival as Arrival | null;
  if (!holdRender) await engine.settled().catch((e) => { arrived?.end('failed'); throw e; });
  arrived?.end('opened');
  if (resume && resumed) toast(`Welcome back. You're where you left off: <b>${esc(resume.label)}</b>.`, 6000);
  loading.done();
  // Once a day, when something happened while you were away: a gentle nudge toward the briefing.
  const showDailyBriefing = () => {
    if (overlook?.active) { setTimeout(showDailyBriefing, 3500); return; }
    void maybePromptBriefing(briefingHooks);
  };
  setTimeout(showDailyBriefing, resumed ? 2500 : 9000);
}

function tierWord(r: Repo) {
  if (r.sshcodeProject) return DEMO ? 'Sample project' : r.sshcodeProject.startsWith('folder:') ? 'Project folder' : 'SSHCode project';
  if (r.chatProject) return r.chatProject === 'general' ? 'The boardroom' : 'Project office';
  if (r.showcase) return 'Public project';
  return { landmark: 'Skyscraper HQ', tower: 'Tower', midrise: 'Office building', small: 'Storefront studio' }[r.tier];
}
