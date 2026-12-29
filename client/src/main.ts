// Settings first: a saved quality choice must reach the URL before the engine reads it.
import './prefs.ts';
import { prefs, setPref } from './prefs.ts';
import { closeNotes, notify, setTabTitle } from './background.ts';
import * as THREE from 'three';
import type { AgentInfo, GeoPlace, Repo, LocalIdeActivity, LocalIdeRun } from '../../shared/types.ts';
import { api, connectLive, track } from './api.ts';
import { DEMO, REPO_URL } from './demo.ts';
import { showDownloads } from './download.ts';
import { Engine, DayNight, quality } from './engine.ts';
import { WHOLE } from './wholeFrames.ts';
import { makeCityView } from './rooms/cityView.ts';
import { Input } from './input.ts';
import { loadCharacters, setNpcFocus } from './characters.ts';
import { HomeBase, HOME, buildHomeInterior } from './home.ts';
import { makeRobot } from './robot.ts';
import { Player } from './player.ts';
import { holdInCity, nearestInCity } from './cityLimits.ts';
import { Autopilot } from './autopilot.ts';
import { installFlightHud } from './ui/flightHud.ts';
import { Interactions, esc } from './interact.ts';
import { tell, why } from './esc.ts';
import { Labels, type LabelOptions } from './labels.ts';
import type { Place, Site } from './place.ts';
import { beginEarth, buildEarthPlace, type AgentApartment, type EarthApi } from './earth/index.ts';
import { reverseGeo, searchPlaces } from './earth/search.ts';
import { TURN } from './earth/downtown.ts';
import { haversine, WORLD } from './earth/frame.ts';
import { farMask } from './earth/style.ts';
import { Aircraft } from './aircraft.ts';
import { Ambience } from './audio.ts';
import { TileMap } from './ui/tilemap.ts';
import { EarthMinimap, type MapMarker } from './ui/earthMinimap.ts';
import { cityMapOpen, closeCityMap, openCityMap } from './ui/cityMap.ts';
import { installHud, lookLabels, type Hud } from './ui/hud.ts';
import { openDirectory } from './ui/directory.ts';
import { bindPanelInput, closePanel, dropWorkToasts, panelOpen, toast, workToast } from './ui/panel.ts';
import { buildInterior, interiorReady, type Interior } from './interior.ts';
import { PhotoMode } from './ui/photo.ts';
import { installReplay, mayReplay } from './replay.ts';
import type { VehicleId } from './vehicles/index.ts';
import { buildGenericInterior, guessKind, surfacesOf, type BuildingInfo, type GenericInterior } from './rooms/index.ts';
import { surfacesReady } from './rooms/surfaces.ts';
import { updateEntrances } from './city/entrance.ts';
import { paintAhead } from './painter.ts';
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
import { CityOverlook, type CityBounds, type MapSpot } from './city/overlook.ts';
import { CityOverview } from './city/overview.ts';
import { mapKey, shadowsLast } from './city/mapView.ts';
import { Pace } from './pace.ts';
import { still } from './still.ts';
import { CITY_BOX, CITY_PLACES, cityPlaceAt, heldInNewYork, inNewYork } from '../../shared/nyc.ts';
import type { Lobby } from './start/lobby.ts';
import { comeBack, goneIn, jumpTo, tryAgain } from './start/where.ts';
import { CityRewind, CityTimeline } from './city/timeline.ts';
import { hashStr } from './city/hash.ts';
import { openWithKey } from './work/openKey.ts';
import { Newest } from './city/newest.ts';
import { placeWanted } from './earth/projectSites.ts';
import { activityRepo, fetchFreshActivity, fetchLocalIdeActivity, projectKey } from './city/activity.ts';
import { installSettings, openSettings, toggleSettings } from './ui/settings.ts';
import { bubbleClass, speech, whereabouts, type Mood } from './city/taskBubble.ts';
import { cardHtml, cardOf, tagHtml, type Card } from './city/cards.ts';
import { installNowBar } from './ui/nowBar.ts';
import { keymap } from './keymap.ts';
import { pickedAgent } from './ui/agentPick.ts';
import { installTeam } from './team/index.ts';
import { loadShowcase, visitWord } from './showcase.ts';
import { chairName, givenChairName, officeName } from './work/chairName.ts';
import { installWork, type WorkPanel } from './work/panel.ts';
import { installCard, type WorkCard } from './work/card.ts';
import type { WorkItem } from './work/items.ts';
import { newsOf } from './work/news.ts';
import { cityWork } from './work/cityWork.ts';
import { SavedRuns } from './work/savedRuns.ts';
import { demoFeed, SAMPLES, sampleOf } from './work/demoFeed.ts';
import { demoTalk } from './work/demoTalk.ts';
import { projects } from './work/projects.ts';
import { knowRepos } from './work/publicRepos.ts';
import { closedStep } from '../../shared/steps.ts';
import { appName, projectLabel, shownName, STANDING, standing, standsAs, wasCut, workKey } from '../../shared/work.ts';
import { ITSELF, LIVELY, standsAt, standWords, STATE_RANK, studioLink, type StudioState } from '../../shared/studio.ts';
import { buildingsOf, businessRepo, desksOf, isItself, loose, opsKey, planOf, SIZE, standing as standingIn, STATE } from './studio/city.ts';
import { lineOf } from './studio/lines.ts';
import { studio as ops } from './studio/store.ts';
import { openFloors, type FloorsView } from './floors/index.ts';
import { everyone } from './floors/people.ts';
import { adrift } from './design/dom.ts';
import { installBrandChips } from './city/brand.ts';
import { Offices, buildingName, officeRepo } from './work/offices.ts';
import { buildBoardroom, type BoardBusiness } from './rooms/boardroom.ts';
import { installHeadquarters, type Headquarters } from './city/headquarters.ts';
import { Voice, type Outcome } from './voice/index.ts';
import { speakButton } from './voice/button.ts';
import { forCity, understand, type Intent } from './voice/commands.ts';

/** A phone or a tablet: no keys to name. */
const TOUCH = matchMedia('(pointer: coarse)').matches;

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
/** `lobby`: the start screen is up. The city is made ready behind it, and shown once you go in. */
export async function start(where: GeoPlace, lobby?: Lobby) {
  if (started) return;
  started = true;
  let outside = !!lobby;
  // (Over the start screen Settings can be open by now.)
  if (!lobby) closePanel();
  const say = loading.say;
  // (Read before private projects may be hidden: that takes the name of one out of the address.)
  const link = new URLSearchParams(location.search);

  say(DEMO ? 'Finding the projects…' : 'Reading your GitHub…');
  const begun = beginEarth(where);
  paintAhead('walnut', 'marble', 'crowns', 'clouds');
  // Without GitHub the city still loads, just with no repo buildings (they move in once you connect).
  const [repos, agents, , showcase, initialActivity] = await Promise.all([
    api.repos().catch(() => [] as Repo[]), api.agents().catch(() => [] as AgentInfo[]), loadCharacters(say), loadShowcase(),
    fetchLocalIdeActivity().catch(() => null),
    // (Operations is asked once it is known whether private projects may be shown.)
    projects.start().then(() => ops.start()),
  ]);
  let activity = projects.hidden ? null : initialActivity;
  knowRepos(repos);
  /** Your private repos that left the city when they were hidden. They come back, to where they were, once they may be shown. */
  const putAway = new Set<string>();
  /** Which building is the one of each business in Operations, and which businesses you asked to see although they are parked. */
  let homes = new Map<string, string>();
  const called = new Set<string>();
  const inTown = () => ops.feed.businesses.filter((b) => called.has(b.id) || standingIn(ops.feed).includes(b));
  // (One that belongs to a business has no building for itself: its work is in that of the business.)
  const localProjects = (feed: LocalIdeActivity | null) => (feed?.projects ?? [])
    .filter((project) => { const key = projectKey(project, repos); return !repos.some((repo) => repo.name === key) && !putAway.has(project.name) && !(project.business && (homes.get(project.business) ?? project.name) !== project.name); })
    .map(activityRepo);
  /** Found again whenever one of them has news: the ones that have no building yet get one of their own. */
  const housed = (known: Repo[], feed: LocalIdeActivity | null): Repo[] => {
    const town = inTown();
    homes = buildingsOf(town, known, feed?.projects);
    const fresh = town.filter((b) => !homes.has(b.id)).map((b) => businessRepo(b, known.map((r) => r.name)));
    for (const repo of fresh) homes.set(repo.business!, repo.name);
    // (The headquarters has a name of its own, and a face in the place of its initials.)
    for (const b of town) { const repo = b.id !== ITSELF && known.find((r) => r.name === homes.get(b.id)); if (repo) repo.called = b.name; }
    return fresh;
  };
  // Famous public projects to visit: on their own without GitHub, or next to yours when switched on in
  // Settings. `repos` stays your own (the phone only knows those); only the city gets both.
  const local = localProjects(activity);
  // A project you added has the building that carries its name; the ones with no repo get a building of their own.
  const ownOffices = (known: string[]) => projects.list.filter((p) => !known.includes(buildingName(p, known))).map(officeRepo);
  const settled = [...repos.filter((r) => !isItself(r, ops.feed)), ...local, ...ownOffices([...repos, ...local].map((r) => r.name))], opened = housed(settled, activity);
  // How much a business matters now is how tall it stands, also where its building is that of its repo. (One that is set aside keeps the size that has: it is not to change its place for a day of work.) The headquarters picks first.
  for (const b of inTown()) { const repo = b.id !== ITSELF && LIVELY.has(b.tier) && settled.find((r) => r.name === homes.get(b.id)); if (repo) repo.tier = SIZE[b.tier]; }
  for (const r of settled) if (r.chatProject === 'general') r.score = .01 + Math.max(...settled.map((x) => x.score));
  const ownHouses = new Set(localProjects(activity).map((p) => p.name)), owners = [...settled.filter((r) => !r.localideProject || ownHouses.has(r.name)), ...opened];
  /** The plan of the city: who has its middle, and in which order. `list` gets its places in it, as the city has `there`. One that had a place already keeps it. */
  const plan = (list: Repo[], feed: LocalIdeActivity | null, there: Repo[] = []): Repo[] => {
    const busy = new Set((feed?.active ?? []).flatMap((run) => { const project = feed!.projects.find((p) => p.id === run.projectId); return project ? [projectKey(project, repos)] : []; }));
    planOf([...there, ...list], homes, ops.feed.businesses, busy).forEach((some, turn) => some.forEach((r, i) => { if (list.includes(r)) r.rank ??= turn * TURN + i; }));
    return list;
  };
  const guests = showcase.repos.filter((g) => !owners.some((r) => r.name.toLowerCase() === g.name.toLowerCase()));
  for (const r of owners) delete r.rank;
  plan([...owners, ...guests], activity);
  const engine = new Engine($('game') as HTMLCanvasElement);
  // A lost picture: the browser may give it back, and early on the city can be drawn again. Once its shapes have gone to
  // the graphics card they are not kept here as well, so then only opening it again helps. Frames say which it is.
  let missing: ReturnType<typeof setTimeout> | undefined;
  const lookIn = (ms: number) => { clearTimeout(missing); missing = setTimeout(() => { if (engine.drawn < WHOLE) loading.lost(); }, ms); };
  $('game').addEventListener('webglcontextlost', () => lookIn(4000));
  $('game').addEventListener('webglcontextrestored', () => lookIn(1500));
  const input = new Input($('game') as HTMLCanvasElement);
  /** The building that is opened up over the city. `from`, `map`: the room you were in when it was opened, or none, and whether that was over the map. */
  let floors: { site: Site; view: FloorsView; since: number; size: string; from: unknown; map: boolean } | null = null;
  function closeFloors(now = false) { floors?.view.close(now); }
  bindPanelInput((on) => input.setEnabled(on && !outside && !floors));
  if (outside) input.setEnabled(false);

  const place = await buildEarthPlace(where, [...owners, ...guests], say, begun);
  const guestSites = place.sites.filter((s) => s.repo.showcase);
  const showcased = () => { if (guestSites.length) track('showcase_shown', { count: guestSites.length, connected: showcase.connected }); };
  if (!lobby) showcased();
  const { earth } = place;
  let streetSigns = true;
  const cityScene = new THREE.Scene();
  cityScene.add(place.group);
  engine.setScene(cityScene);
  const dayNight = new DayNight(engine, cityScene, place.sky);
  dayNight.hour = place.startHour;
  // Live weather where you are (Open-Meteo), and the sea follows the storm.
  dayNight.setLocation(earth.home.lat, earth.home.lon);
  earth.attach(engine.camera, dayNight);

  const robot = makeRobot(true);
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

  // The small map in the corner, the map screen and the far view from above draw the same map tiles.
  const tileMap = new TileMap(), earthMini = new EarthMinimap(tileMap);
  const hud: Hud = installHud();
  document.body.classList.add('earth-mode');
  let waypoint: { lat: number; lon: number; name: string; repo?: string } | null = null;
  /**
   * Move to another part of the city: your buildings, your agents and you. One world lives on a page, so the
   * page starts again in the new place (the agents keep working: they run in their own apps, not here). The weather
   * goes back to the real weather there, unless a manual override was pinned in Settings.
   */
  const moveTo = (to: GeoPlace) => {
    track('city_switch', { to: cityPlaceAt(to)?.id ?? 'world' });
    if (!prefs.keepWeather) setPref('weather', 'live');
    jumpTo(to);
  };

  // Top left: the time in the city, the weather, and the way into Settings.
  const nowBar = installNowBar({
    dayNight,
    working: () => underWay(),
    openSettings: () => toggleSettings(), track,
    home: where,
    pickPlace: moveTo,
    anywhere: () => openMap(false, { search0: true }),
    cityMap: { on: () => overlook.active, open: () => { void backToMap(); } },
    // (Everybody who lives here, the auto camera and the timeline are in one list over the map: it is asked for here.)
    links: () => [{ label: 'Residents', open: (held: boolean) => { void obey({ do: 'open', what: 'agents' }).then((did) => { if (!did.ok) toast(esc(did.say)); else if (held) overlook.showResidents(true); }); } }, ...(DEMO ? [{ label: 'Get the app', open: () => { track('demo_get', { what: 'mac' }); showDownloads(); } }, { label: 'View on GitHub', open: () => { track('demo_get', { what: 'github' }); window.open(REPO_URL, '_blank', 'noopener'); } }]
      : ops.here ? [{ label: 'Operations', open: () => openOps({}) }, { label: 'Project mail', open: () => openOps({}, 'mail') }] : [])],
  });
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
    residentOffice: (name) => residents.snapshot.filter((r) => r.site.repo.name === name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map((r) => ({
        id: r.id, name: r.name, title: r.title, waiting: r.phase === 'Waiting for input', queued: r.says === 'queued', seed: hashStr(r.id), accent: botAccent(r.provider, r.model), open: () => openAgent(r.id),
        status: r.phase === 'Waiting for input' ? STANDING.ask : r.says === 'queued' ? STANDING.queued : closedStep(runOf(r.id)?.doing) || STANDING.work,
      })),
    masked: () => projects.hidden,
    openWork: (building) => { const site = siteByRepo.get(building); if (site) void openBuilding(site); },
    enterBuilding: (r) => enterBuilding(r),
    exitBuilding: (how) => exitBuilding(how),
  };

  // ---- Building doors & labels ----
  const siteByRepo = new Map<string, Site>(place.sites.map((s) => [s.repo.name, s]));
  const timeline = new CityTimeline();
  const rewind = !DEMO ? new CityRewind(labels) : null;
  const residents = new CityResidents(earth, place.world, labels, interactions, openAgent, (home) => {
    void enterAgentApartment(home);
  });
  // The city as a map, with or without agents living in it.
  const overlook: CityOverlook = new CityOverlook(engine.camera, $('game') as HTMLCanvasElement, input, place.world, timeline, {
    meet: (resident) => { void meetResident(resident); },
    walk: (resident) => {
      if (!residents.startWalk(resident.id)) toast(`No clear walk is available for <b>${esc(resident.name)}</b> right now.`);
    },
    details: (resident, held) => openAgent(resident.id, held),
    meetup: (resident, kind) => {
      if (!residents.planMeetup(resident.id, kind)) toast('No coworker or reachable meetup spot is available for this project right now.');
    },
    sites: () => (sitesHere() ? place.sites : []),
    name: (s) => nameOf(s.repo),
    describe: (spot) => {
      const s = spot.site;
      if (s) {
        const n = agentsByRepo().get(s.repo.name) ?? 0, queued = queuedNow(s.repo.name);
        return { title: nameOf(s.repo), mark: markHtml(s.repo),
          sub: offices.doorWords(s) ?? (n ? `${n} agent${n > 1 ? 's' : ''} working` : queued ? `${queued} queued` : s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)) };
      }
      const area = earth.area(spot.point.x, spot.point.z);
      const street = place.locationName(spot.point.x, spot.point.z);
      return { title: street || area.place || place.title, sub: [street ? area.place : '', area.sub].filter(Boolean).join(', ') || place.title };
    },
    dropIn: (spot) => { void dropIn(spot); },
    // A building where your work is done opens up, floor by floor. A public project has the card over it: there is nobody of yours inside.
    open: (site) => { if (site.repo.showcase) return false; void openBuilding(site); return true; },
    // An agent, or its speech bubble: the view goes to it, and what it is on is at the foot of the picture.
    picked: (id) => openAgent(id),
    elsewhere: () => card?.close(),
    tag: (x, y) => {
      const id = labels.hit(x, y, 2) ?? '', site = id.startsWith('b:') ? siteByRepo.get(id.slice(2)) : undefined;
      return site ? { site } : id.startsWith('resident:') ? { agent: id.slice(9) } : null;
    },
    over: (what) => {
      const same = what && over && ('site' in what ? 'site' in over && what.site === over.site : 'agent' in over && what.agent === over.agent);
      if (same || !what && !over) return;
      over = what;
      tagTick = 0;
    },
    // (The list of the residents is a part of the map.)
    free: (event) => mapFree() && !floors && (adrift(event) || !!(event.target as Element | null)?.closest?.('.city-view-roster')),
  });
  /** Until the tags of the buildings are looked at again, over the map (seconds). */
  let tagTick = 0;
  /** The panels and buttons over the map: the flat map writes no name under them. */
  let onTheMap = labels.keepOut;
  /** All of New York in the city's own coordinates, with a little of what lies around it. */
  const cityFrame = (): CityBounds => { const a = earth.frame.toLocal(CITY_BOX.north, CITY_BOX.west), b = earth.frame.toLocal(CITY_BOX.south, CITY_BOX.east); return { x0: a.x - 3000, x1: b.x + 3000, z0: a.z - 3000, z1: b.z + 3000 }; };
  // Zoomed out past what the 3D city can show, the same view goes on as a flat map, out to the whole of New York.
  overlook.placeName = place.title;
  overlook.overview = new CityOverview($('game') as HTMLCanvasElement, tileMap, {
    toGeo: (x, z) => earth.frame.toGeo(x, z), city: () => cityFrame(), world: () => WORLD * earth.frame.k, night: () => dayNight.night, covered: cityMapOpen,
    taken: () => onTheMap,
  });
  engine.atmo.edge.loaded = farMask;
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
  const { savedRuns, waitingRuns, itemsIn, findWork, attention, workingNow, queuedNow, runOf, agentOf, asks: stillAsks, waits, pick } = cityWork({ feed: () => activity, saved: () => ctx.agents.values(), hidden: () => projects.hidden, buildingOf: activityBuilding });
  /** Everything that is not over, but for what is only in line. */
  const underWay = () => (activity?.active.length ?? 0) - queuedNow();
  const briefed = { waits, waiting: waitingRuns, heard: (told: AgentInfo[]) => saved.heard(told, () => activity, savedChanged) };
  /** The operator's window, opened with a key or in a room. There the mouse may be the one that looks around: it is let go, or nothing in it could be pressed. */
  const talk = () => { input.free(); void work?.talk(); };
  /**
   * An agent, or its speech bubble, was picked: what it is on, and the way to the original. `asked`: whether that was with the keyboard. On the
   * street and in a room it is, and there the mouse may be the one that looks around: it is let go.
   */
  function openAgent(id: string, asked?: boolean) {
    if (id === MASTER) { talk(); return; }
    const held: boolean = asked ?? !overlook.active;
    closePanel();
    if (held) input.free();
    showWork(pick(id)?.key ?? id, held);
  }
  /** One piece of work, by its key: its line at the foot of the picture. (What a session only stands for in Operations is shown as that.) */
  function showWork(key: string, held = false) {
    const item = findWork({ key });
    card?.open(item?.ops && lineOf(ops.feed, item.ops) ? item.ops : key, held);
  }
  const cssColor = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  /** The operator in lists and rooms: he has no body on the street, so he goes by this id rather than a resident's. */
  const MASTER = 'master';
  /** The color his voice and his name have: that of the AI app picked in an earlier setup, else of the first one here. */
  const masterAccent = () => botAccent(pickedAgent() ?? 'claude');
  /** (What Operations has an agent do is drawn as that agent.) */
  const accentOf = (run: Pick<LocalIdeRun, 'provider' | 'model' | 'studio'>) => botAccent(run.studio && run.provider === 'Operations' ? run.model ?? '' : run.provider, run.model);
  /** The face it has in lists and bubbles: that of the company whose model it runs on, or of Operations itself. */
  const chipOf = (run: Pick<LocalIdeRun, 'provider' | 'model' | 'studio'>) => { const kind = botFamily(accentOf(run)); return kind === 'other' && run.provider === 'Operations' ? 'studio' : kind; };
  const accentOfItem = (item: WorkItem) => (item.run ? accentOf(item.run) : botAccent(ctx.agents.get(item.native ?? '')?.provider ?? ''));
  /** Where the panels over the picture are (the bot and its panel, what was picked, the residents, the small map; on the street the compass and its signs): tags keep out from under them. */
  function panelBoxes() {
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.fl:not(.out), .ow-card, .ow-work, .ow-face, .city-view-roster, .city-map-card, .city-map-hint, .ow-minimap, .ow-now, .ow-cwrap, .ow-look.on, .ow-info, .ow-nav, .ow-tp-btn, .prompt, .city-first-task, #panel-root .panel')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden') boxes.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 });
    }
    return boxes;
  }
  /** Where the face on the roof of the headquarters is on the screen: a tag or a bubble leaves it free. */
  function faceBox() {
    if (!sign) return [];
    const { center, radius } = sign.face, at = center.clone().project(engine.camera), side = new THREE.Vector3().setFromMatrixColumn(engine.camera.matrixWorld, 0).multiplyScalar(radius).add(center).project(engine.camera);
    if (at.z >= 1) return [];
    const x = (at.x + 1) / 2 * window.innerWidth, y = (1 - at.y) / 2 * window.innerHeight, r = Math.abs(side.x - at.x) / 2 * window.innerWidth;
    return r > 7 ? [{ x0: x - r, x1: x + r, y0: y - r, y1: y + r, roof: true as const }] : [];
  }
  let streetFirstPerson = false;
  /** The operator's window, and the line of what was picked (made further down, once everything they reach is there). */
  let work: WorkPanel | null = null, card: WorkCard | null = null;
  cityScene.add(residents.group);
  // (They hold the city together and never move.)
  still(place.group, residents.group);
  if (rewind) cityScene.add(rewind.group);
  const activityKeys = new Map<string, string>();
  /** The business of each project in the feed. */
  const businessOf = new Map<string, string>();
  /** How many are at work in each building. (One that is only in line has the door open, and no lights on.) */
  let activityCounts = new Map<string, number>();
  const indexActivity = () => {
    activityKeys.clear();
    businessOf.clear();
    activityCounts = new Map();
    for (const project of activity?.projects ?? []) { activityKeys.set(project.id, projectKey(project, repos)); if (project.business) businessOf.set(project.id, project.business); }
    for (const run of activity?.active ?? []) {
      const name = activityBuilding(run);
      if (name && standing(run) !== 'queued') activityCounts.set(name, (activityCounts.get(name) ?? 0) + 1);
    }
    for (const [name, works] of opsWork()) { const n = works.filter((w) => w.state === 'running').length; if (n) activityCounts.set(name, (activityCounts.get(name) ?? 0) + n); }
  };
  /** The building of a business, and the business in a building ('' when there is none). */
  const siteOf = (business: string | null | undefined) => (business ? siteByRepo.get(homes.get(business) ?? '') ?? null : null);
  const businessIn = (name: string) => { for (const [id, home] of homes) if (home === name) return id; return ''; };
  const businessAt = (repo: Repo) => { const id = businessIn(repo.name); return ops.feed.businesses.find((b) => b.id === id); };
  /** The work of Operations that no session in the city stands for, by building. What belongs to no business is that of Operations itself: in its headquarters. */
  const opsWork = () => {
    const out = new Map<string, typeof ops.feed.work>();
    if (!ops.here) return out;
    for (const work of loose(ops.feed.work, itemsIn())) {
      const site = work.business ? siteOf(work.business) : offices.headquarters();
      if (site) out.set(site.repo.name, [...out.get(site.repo.name) ?? [], work]);
    }
    return out;
  };
  /** How it stands in every building: the sessions that are seen here, and what Operations counts there. Asked often, worked out twice a second. */
  let tallyAt = -1e9, tallied = new Map<string, Record<StudioState, number>>();
  const tally = () => {
    const now = performance.now();
    if (now - tallyAt < 500) return tallied;
    tallyAt = now;
    tallied = new Map();
    const at = (name: string) => { let n = tallied.get(name); if (!n) tallied.set(name, n = { needs_you: 0, failed: 0, running: 0, queued: 0, done: 0 }); return n; };
    for (const x of itemsIn()) {
      // (What failed hours ago is on the list, and no news any more. What is a piece of work in Operations is counted there.)
      if (!x.building || x.run?.studio || x.standing === 'error' && Date.now() - Date.parse(x.at ?? '') > 2 * 3_600_000) continue;
      at(x.building)[STATE[x.standing]]++;
    }
    for (const b of ops.feed.businesses) { const site = siteOf(b.id); if (site) for (const s of ['needs_you', 'failed', 'running', 'queued', 'done'] as const) at(site.repo.name)[s] += b.counts[s]; }
    // (What belongs to no business is with Operations itself, and in the count of none. It is counted the same way here: server/studio-words.ts.)
    const hq = offices.headquarters()?.repo.name;
    if (hq) {
      for (const w of ops.feed.work) if (!w.business && !(w.state === 'needs_you' && w.ask)) at(hq)[w.state]++;
      for (const a of ops.feed.asks) if (!a.business) at(hq).needs_you++;
    }
    return tallied;
  };
  const standsIn = (name: string) => tally().get(name) ?? { needs_you: 0, failed: 0, running: 0, queued: 0, done: 0 };
  function activityBuilding(run: LocalIdeRun) {
    // (The server has it with the business it is for, whatever folder it runs in.)
    const home = siteOf(businessOf.get(run.projectId));
    if (home) return home.repo.name;
    const name = activityKeys.get(run.projectId);
    const site = name && siteByRepo.get(name);
    if (site && !site.repo.showcase) return site.repo.name;
    return siteByRepo.get('Open Work')?.repo.name;
  }
  const nativeWork = (repo: string) => waitingRuns().filter((a) => a.repo === repo).length;
  // The buildings of your own projects: which windows are lit and which doors are locked.
  const offices = new Offices({
    scene: cityScene, sites: () => siteByRepo, night: () => dayNight.night, work: (site) => (activityCounts.get(site.repo.name) ?? 0) + nativeWork(site.repo.name) + queuedNow(site.repo.name), queued: (site) => queuedNow(site.repo.name),
  });
  // (Work that belongs to no business is counted in the headquarters, which the offices know.)
  indexActivity();
  const agentsByRepo = () => new Map(activityCounts);
  /** What a building is called: by its business in Operations, and the one where all of it comes together by what it is. */
  const nameOf = (repo: Repo) => (repo.chatProject === 'general' ? officeName() : businessAt(repo)?.name ?? shownName(repo));
  /** The project of a session, called what its building is. (One in a building that is not its own keeps its name.) */
  const projectCalled = ({ building, project }: WorkItem) => { const repo = siteByRepo.get(building)?.repo; return repo && project && (project === repo.name || project === shownName(repo)) ? nameOf(repo) : project; };
  const sitesHere = () => earth.atHome;
  /** The face of the operator on the building that is his. */
  let sign: Headquarters | null = null, signed: Site | null = null;
  function hangSign() {
    const site = offices.headquarters();
    if (site !== signed) { sign?.dispose(); signed = site; sign = site && installHeadquarters(site, cityScene, engine.renderer); }
    if (!sign) return;
    sign.group.visible = sitesHere();
    sign.update(dayNight.night);
  }
  const LABEL_DIST = { landmark: 1400, tower: 800, midrise: 320, small: 160 } as const;
  /** From above a project where nothing is going on is named once the view is this near (meters). */
  const NEAR_NAME = { landmark: 420, tower: 360, midrise: 260, small: 190 } as const;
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
      label: `${offices.locked(s) ? 'Unlock' : s.repo.localideProject ? 'See the work at' : s.repo.showcase ? 'Visit' : 'Enter'} ${nameOf(s.repo)}`,
      sub: words ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)),
      action: () => enterBuilding(s.repo),
    };
  }
  /** The doors and tags of the city as things are now: at once, or as soon as you are on your way in it again. */
  let owed = false;
  const cityAgain = () => { owed = !!interior || !!generic || busy; if (!owed) addCityInteractions(); };
  /** Out of a room, or somewhere else on Earth: nothing that was said there comes along. */
  const cityAfresh = () => { labels.clear(); tagged.clear(); addCityInteractions(); };
  /** What is said of a building goes now, whatever else is going on. */
  const untag = (name: string) => { for (const id of [`b:${name}`, `d:${name}`]) { labels.remove(id); cityTags.delete(id); } interactions.remove(`door:${name}`); };
  offices.onChange = () => {
    if (busy) owed = true;
    if (interior || generic || busy || !sitesHere()) return;
    for (const s of place.sites) interactions.add(doorOf(s));
    refreshCityLabels();
  };
  /** The tags there are of buildings, and what the card of each one says: it goes on with that while it is so (city/cards.ts). */
  let cityTags = new Set<string>();
  /** And those of the agents in the room you are in. */
  const tagged = new Set<string>();
  const cards = new Map<string, Card>();
  /** The building or the agent the mouse is on, over the map. */
  let over: { site: Site } | { agent: string } | null = null;
  /** The tags of the buildings as things are now. One that is there already stays where it is, and only its words change. */
  function refreshCityLabels() {
    const now = new Set<string>(), tell = (id: string, ...what: [pos: THREE.Vector3, html: string, opts: LabelOptions]) => { now.add(id); labels.set(id, ...what); };
    if (sitesHere()) { if (overlook.active) tellMap(tell); else tellStreet(tell); }
    for (const id of cityTags) if (!now.has(id)) labels.remove(id);
    cityTags = now;
  }
  type Tell = (id: string, pos: THREE.Vector3, html: string, opts: LabelOptions) => void;
  /** From above: a card over every building where something is going on, a small tag over the others in the middle of the city, and the name of any building that is near or pointed at. */
  function tellMap(tell: Tell) {
    const works = opsWork(), inside = new Map<string, WorkItem[]>(), workplaces = new Set(offices.workplaces());
    const due = new Map<string, string>(ops.feed.asks.flatMap((a) => (a.until ? [[`ask ${a.id}`, a.until] as const] : []))), until = new Map<string, string>();
    for (const x of itemsIn()) {
      if (x.building) inside.set(x.building, [...inside.get(x.building) ?? [], x]);
      const by = x.ops && due.get(x.ops);
      if (by) until.set(x.key, by);
    }
    for (const s of place.sites) {
      const { name } = s.repo, called = nameOf(s.repo), hq = offices.isHeadquarters(s), business = !!businessIn(name), meant = !!over && 'site' in over && over.site === s;
      const card = cardOf({
        name: called, counts: standsIn(name), was: cards.get(name), finished: workplaces.has(s) && !!offices.finished(s), until: (w) => until.get(w.key),
        work: prefs.taskBubbles ? everyone(desksOf(inside.get(name) ?? [], works.get(name) ?? [])) : [],
      });
      cards.set(name, card);
      if (hq) hangSign();
      const top = hq && sign ? sign.top.clone() : new THREE.Vector3(s.top.x, s.top.y + 3, s.top.z), mark = markHtml(s.repo), tint = projectColor(s.repo);
      if (card.lines.length) {
        // (The headquarters chooses its place first: all of it comes together there.)
        const rank = (card.state === 'running' ? 6 : 7) + (hq ? .5 : 0);
        tell(`b:${name}`, top, cardHtml(mark, called, card), { cls: 'card', small: { html: tagHtml(mark, called, card), cls: 'brief pin' }, tint, maxDist: 1e6, rank, always: true });
      } else if (business || hq || card.words || s.repo.rank !== undefined || workplaces.has(s) && !offices.locked(s)) {
        tell(`b:${name}`, top, tagHtml(mark, called, card, true), { cls: `brief pin calm${card.words === 'Finished' ? ' done' : ''}`, small: { html: tagHtml(mark, called, card), cls: 'brief pin calm' }, tint, maxDist: 1e6, rank: hq ? 5 : s.repo.showcase ? 2 : 4, always: true });
      } else tell(`b:${name}`, top, meant ? tagHtml(mark, called, card) : esc(called), { cls: meant ? 'brief pin calm' : 'near', tint, maxDist: meant ? 1e6 : NEAR_NAME[s.repo.tier], rank: meant ? 8 : s.repo.showcase ? 0 : 1, always: meant });
    }
  }
  /** On the street: the names high on the buildings, and a sign at every door. */
  function tellStreet(tell: Tell) {
    const busy = agentsByRepo();
    for (const s of place.sites) {
      const atWork = busy.get(s.repo.name) ?? 0, queued = queuedNow(s.repo.name);
      tell(`b:${s.repo.name}`, new THREE.Vector3(s.top.x, s.top.y + 10, s.top.z),
        `${esc(nameOf(s.repo))}${s.repo.showcase ? '<small>Public project</small>' : ''}${atWork ? `<small>${atWork} working</small>` : queued ? `<small>${queued} queued</small>` : ''}`,
        { maxDist: LABEL_DIST[s.repo.tier], minDist: 30 });
      tell(`d:${s.repo.name}`, s.door.clone().add(new THREE.Vector3(0, 7.2, 0)).addScaledVector(s.doorOut, 1), `${esc(nameOf(s.repo))}<small>${esc(offices.doorWords(s) ?? (s.repo.showcase ? visitWord(s.repo) : tierWord(s.repo)))}</small>`, { maxDist: 40 });
    }
  }
  addCityInteractions();
  earth.onRebase = () => { offices.reset(); if (!interior && !generic) cityAfresh(); };
  // Long flights re-center the world under you: carry the player (and their ride) across.
  earth.onShift = (map) => { player.shift(map); xrShift?.(map); };
  let xrShift: ((map: (v: THREE.Vector3) => void) => void) | null = null;
  // The state of the work on the buildings: CI beacons, lit floors, releases, commits, walk-by news.
  const partsNear = (x: number, z: number, r: number) => earth.footprintsNear(x, z, r).map((n) => ({ ring: n.ring, base: n.fp.base, top: n.fp.top, cx: n.cx, cz: n.cz }));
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
    const here = sitesHere();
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
  let there: (() => void) | null = null;
  async function fade(on: boolean) {
    $('fade').classList.toggle('on', on);
    // (What is made ready in the dark is no measure of how finely this can be drawn.)
    if (on) there ??= engine.leave(); else { there?.(); there = null; }
    await new Promise((r) => setTimeout(r, 460));
  }
  async function enterBuilding(repo: Repo) {
    if (busy || interior) return;
    if (generic) await exitGeneric('door', 0);
    if (repo.localideProject) {
      const site = siteByRepo.get(repo.name);
      if (site) void openBuilding(site);
      return;
    }
    if (repo.chatProject || repo.business) {
      const site = siteByRepo.get(repo.name);
      if (site) enterResidentOffice(site);
      return;
    }
    busy = true;
    lastDoor = siteByRepo.get(repo.name) ?? null;
    if (repo.showcase) track('showcase_entered', { repo: repo.name });
    if (player.vehicle !== 'foot') player.setVehicle('foot');
    void interiorReady();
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
      toast(revoked(repo) ? 'That project is hidden now.' : `Couldn't open ${esc(repo.name)}: ${esc(why(e))}`);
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
  const revoked = (repo: Repo) => repo.isPrivate && !repo.showcase && !repo.localideProject && !repo.chatProject && !repo.business && projects.hidden && !projects.unsure;
  /** Out of the building and into the city, in one step. */
  function stepOut(how: 'door' | 'roof') {
    if (!interior) return;
    // (You leave before it is torn down.)
    interior.scene.remove(robot.root);
    interior.dispose();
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
    cityAfresh();
    ambience.indoor = false;
  }

  // ---- Every other building: walk up to a wall and press E ----
  /** `site`: the project whose office it is, and what the room is called when that may be said. */
  let generic: { it: GenericInterior; hit: BuildingHit; office?: { site: Site; meeting: boolean } } | null = null;
  /** A project of this computer that may not be named now. */
  const concealed = (repo: Repo) => revoked(repo) || projects.hidden && (!!repo.localideProject || !!repo.business || (!!repo.chatProject && !projects.list.some((p) => p.id === repo.chatProject)));
  const roomName = ({ site: { repo }, meeting }: { site: Site; meeting?: boolean }) => (concealed(repo) ? 'Private project' : `${nameOf(repo)}${meeting ? ' meeting room' : ''}`);
  /** The project whose office you are standing in (null in any other room). */
  let officeSite: Site | null = null;
  let directory: ReturnType<typeof openDirectory> | null = null;
  const KIND_WORD: Record<string, string> = { house: 'house', apartments: 'apartments', office: 'offices', shop: 'shop', mall: 'mall', church: 'church', warehouse: 'warehouse', tower: 'tower' };
  const kindOf = (hit: BuildingHit) => {
    const cls = hit.fp.poi?.cls ?? '';
    if (cls === 'place_of_worship') return 'church' as const;
    if (cls === 'mall' || cls === 'department_store') return 'mall' as const;
    if (['shop', 'grocery', 'clothing_store', 'bakery', 'books', 'convenience'].includes(cls)) return 'shop' as const;
    return guessKind({ height: hit.fp.h, area: hit.fp.area, name: hit.fp.poi?.name });
  };
  let doorHit: BuildingHit | null = null, doorTimer = 0;
  function updateGenericDoor(dt: number) {
    doorTimer -= dt;
    if (doorTimer > 0) return;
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
  function tagOccupants() {
    const spots = generic?.it.occupantSpots?.() ?? [];
    const seen = new Set<string>();
    for (const spot of spots) {
      if (spot.id === MASTER) {
        seen.add(`room:${MASTER}`);
        labels.set(`room:${MASTER}`, new THREE.Vector3(spot.position.x, spot.position.y + 2.3, spot.position.z), `${esc(chairName())}<small>Talk</small>`, { cls: 'agent', maxDist: 22, minDist: 4.8 });
        continue;
      }
      const r = residents.snapshot.find((x) => x.id === spot.id);
      if (!r) continue;
      const key = `room:${spot.id}`;
      seen.add(key);
      const mood: Mood | null = r.phase === 'Sleeping' || !prefs.taskBubbles ? null : r.says ?? (r.state === 'waiting' ? 'ask' : r.state === 'running' ? 'work' : null);
      const run = runOf(r.id), accent = botAccent(r.provider, r.model);
      if (mood) {
        labels.set(key, new THREE.Vector3(spot.position.x, spot.position.y + 2.15, spot.position.z), speech({ app: appName(r.provider), doing: run?.doing, about: run?.studio?.title, mood, kind: botFamily(accent) }, nameOf(r.site.repo)), { cls: bubbleClass(mood), maxDist: 18 });
        continue;
      }
      labels.set(key, new THREE.Vector3(spot.position.x, spot.position.y + (r.phase === 'Sleeping' ? 1.3 : 2.15), spot.position.z),
        `${esc(r.name)}<small>${esc(nameOf(r.site.repo))}</small><small>${r.phase === 'Sleeping' ? 'Asleep' : esc(whereabouts(r))}</small>`, { cls: 'agent', maxDist: 18 });
    }
    for (const key of tagged) if (!seen.has(key)) labels.remove(key);
    tagged.clear();
    for (const key of seen) tagged.add(key);
  }
  async function enterGeneric(hit: BuildingHit, kindOverride?: ReturnType<typeof kindOf>, make?: () => GenericInterior,
    activityRoom?: { name?: string; site?: Site; occupants: NonNullable<BuildingInfo['occupants']> }) {
    if (busy || interior || generic) return;
    const f = hit.fp;
    // (Its floors and walls are painted on another thread while the door opens. What is made in another way has none.)
    const covered = make ? null : surfacesReady(...surfacesOf({ ring: f.ring, height: f.h, kind: kindOverride ?? kindOf(hit), poi: activityRoom ? undefined : f.poi }));
    busy = true;
    await fade(true);
    try {
      await covered;
      const ring = f.ring.map((v, i) => v - (i % 2 ? f.cz : f.cx));
      // (Asked for now, not when the door was opened: it may have been hidden on the way in.)
      const office = activityRoom?.site && { site: activityRoom.site, meeting: activityRoom.occupants.kind === 'meeting' };
      const it = make ? make() : buildGenericInterior({ key: f.key, ring, height: f.h, kind: kindOverride ?? kindOf(hit), name: office ? roomName(office) : activityRoom?.name ?? f.poi?.name, poi: activityRoom ? undefined : f.poi, occupants: activityRoom?.occupants, doorWall: hit.wall, seed: f.key, view: { capture: cityView, origin: new THREE.Vector3(f.cx, hit.point.y, f.cz), yaw: 0, footprint: hit.ring }, pmrem: engine.pmrem, sun: dayNight.sun, lite: engine.renderer.xr.isPresenting });
      generic = { it, hit, office };
      interactions.remove('door:generic'); doorHit = null;
      labels.clear();
      cityScene.remove(robot.root, player.vehicleGroup);
      it.scene.add(robot.root);
      engine.setScene(it.scene);
      labels.occluder = null;
      player.setWorld(it.world, it.spawn, it.spawnFacing);
      if (it.spawnPitch !== undefined) player.pitch = it.spawnPitch;
      it.onInteractionsChanged = genericInteractions;
      it.onExit = (how, floor) => { void exitGeneric(how, floor); };
      genericInteractions();
      ambience.indoor = true;
      track('generic_entered', { kind: it.kind, floors: it.floors });
    } catch (e) {
      console.error(e);
      toast(`Couldn't go inside: ${esc(why(e))}`);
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
    cityAfresh();
    ambience.indoor = false;
    await fade(false);
    busy = false;
  }

  /** Somebody asks for a spot outside of the city: a teammate who is there, an old link. */
  const outOfTown = (lat: number, lon: number) => { if (inNewYork({ lat, lon })) return false; toast('That is outside New York City.'); return true; };
  /** Drop into any spot in the city (streams it in behind a fade). */
  async function dropAt(lat: number, lon: number, to: string | { readonly name: string }): Promise<boolean> {
    if (busy || outOfTown(lat, lon)) return false;
    let there = false;
    closeFloors();
    overlook.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    busy = true;
    await fade(true);
    const t = toast(`Going to <b>${esc(typeof to === 'string' ? to : to.name)}</b>…`, 60000);
    try {
      const pos = await earth.teleport(lat, lon, (m) => { if (t) t.innerHTML = esc(m); });
      player.setWorld(place.world, pos, player.facing);
      there = true;
      if (haversine(earth.home, { lat, lon }) > 2000) track('explore_teleport', { km: Math.round(haversine(earth.home, { lat, lon }) / 1000) });
    } catch (e) {
      console.error(e);
      toast(`Couldn't get there: ${esc(why(e))}`);
    }
    t?.remove();
    await fade(false);
    busy = false;
    return there;
  }
  const siteGeo = (s: Site) => earth.frame.toGeo(s.approach.x, s.approach.z);
  // (A place that is a building is called what that is called right now: a business has another name while private projects are hidden.)
  const setWaypoint = (s: Site) => {
    const g = earth.atHome ? siteGeo(s) : null;
    waypoint = g ? { ...g, repo: s.repo.name, get name() { return nameOf(s.repo); } } : null;
    if (!g) { toast(`<b>${esc(nameOf(s.repo))}</b> is back home. Use <b>Go</b> to fly there.`); return; }
    toast(`Waypoint set: <b>${esc(nameOf(s.repo))}</b>`);
  };
  /** A spot that somebody picked on a map. A building on it goes with it, so that its name is let go together with the building. */
  const spotNamed = (lat: number, lon: number, name: string) => { const site = place.sites.find((s) => !s.repo.showcase && nameOf(s.repo) === name); return { lat, lon, repo: site?.repo.name, get name() { return site ? nameOf(site.repo) : name; } }; };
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
    closeFloors();
    overlook.close();
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    if (!earth.atHome) await dropAt(earth.home.lat, earth.home.lon, 'home');
    await fade(true);
    const { at, facing } = doorstep(s);
    player.setWorld(player.world, at, facing);
    waypoint = null;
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
    if (!overlook.active || busy || !sitesHere()) return;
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
        toast(TOUCH ? 'You are on the street. Drag to look around. <b>Back to map</b> takes you up again.' : 'You are on the street. Press <b>Esc</b> to go back to the map.', 7000);
      }
    } catch (e) {
      console.error(e);
      toast(`Couldn't land there: ${esc(why(e))}`);
    }
    await fade(false);
    busy = false;
  }

  function officeHit(site: Site) {
    const out = site.door.clone().addScaledVector(site.doorOut, .45);
    const hit = earth.buildingNear(out.x, out.z, 1);
    const fp = (site as Site & { fp?: { key: number } }).fp;
    return hit && (!fp || hit.fp.key === fp.key) ? hit : null;
  }
  function enterResidentOffice(site: Site, arrive: 'door' | 'desk' = 'door'): Promise<void> {
    if (!site.repo.localideProject && !site.repo.chatProject && !site.repo.business) return enterBuilding(site.repo);
    const hit = officeHit(site);
    if (!hit) {
      toast(`The office entrance for <b>${esc(roomName({ site }))}</b> is unavailable in this neighborhood.`);
      if (site.repo.localideProject) void openBuilding(site);
      return Promise.resolve();
    }
    const atDesks = () => residents.snapshot.filter((r) =>
      r.site.repo.name === site.repo.name && (r.phase === 'At work' || r.phase === 'Waiting for input')).map(asRoomOccupant);
    // The headquarters is the control room of the operator: he is at the round desk, whoever else works here sits at the table.
    const room = offices.isHeadquarters(site)
      ? enterGeneric(hit, 'office', () => buildBoardroom({
        people: () => [masterOccupant(), ...atDesks()], arrive, pmrem: engine.pmrem, lite: engine.renderer.xr.isPresenting,
        glow: (strength) => { engine.bloom.strength = strength; }, title: 'Control Room', heading: officeName, slim: window.innerHeight > window.innerWidth, businesses: board, night: () => dayNight.night,
        view: { capture: cityView, origin: new THREE.Vector3(hit.fp.cx, hit.fp.top - Math.min(10, hit.fp.h * .4), hit.fp.cz), yaw: 0, footprint: hit.ring },
      }))
      : enterGeneric(hit, 'office', undefined, { site, occupants: { kind: 'working', list: atDesks } });
    return room.then(() => { officeSite = generic ? site : null; });
  }
  const masterOccupant = () => ({
    id: MASTER, name: chairName(), seed: 11, action: talk, task: summaryWords(), accent: masterAccent(),
    waiting: false, resting: true, label: 'Talk', lead: true, listening: voice?.state.phase === 'listening', talking: !!voice?.state.talking, thinking: !!work?.thinking,
  });
  /** Every business, or every project of yours, for the board in the control room: what needs you first. */
  const board = (): BoardBusiness[] => {
    if (projects.hidden) return [];
    const now = tally(), row = (name: string, n: Record<StudioState, number>): BoardBusiness => ({ name, state: (standsAt(n) || (n.queued ? 'queued' : '')) as BoardBusiness['state'], words: standWords(n).split(', ')[0] || (n.queued ? `${n.queued} next` : '') });
    const all = ops.feed.businesses.length ? inTown().filter((b) => b.id !== ITSELF).map((b) => row(b.name, now.get(homes.get(b.id) ?? '') ?? b.counts)) : place.sites.filter((s) => !s.repo.showcase && !offices.isHeadquarters(s)).map((s) => row(nameOf(s.repo), standsIn(s.repo.name)));
    const first = (b: BoardBusiness) => (b.state ? STATE_RANK[b.state] : 9);
    return all.sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
  };
  let boardShown = '';
  /** The board hangs in the control room, and is drawn again when one of them stands otherwise. */
  function followBoard() {
    if (!generic || !officeSite || !offices.isHeadquarters(officeSite)) { boardShown = ''; return; }
    const now = JSON.stringify(board());
    if (now !== boardShown) { boardShown = now; generic.it.redraw?.(); }
  }
  const summaryWords = () => { const n = workingNow(), ask = attention(), queued = queuedNow(); return [ask ? `${ask} ${ask > 1 ? 'need' : 'needs'} you` : '', n ? `${n} working` : '', queued ? `${queued} queued` : ''].filter(Boolean).join(', ') || 'Nobody is at work'; };
  /** Go and stand before the operator's desk: across town if need be, then through his door. */
  async function visitMaster() {
    const site = offices.headquarters();
    if (!site) { toast('The headquarters is not on this map.'); return; }
    if (busy || photo.active) return;
    closePanel();
    closeFloors();
    if (generic && officeSite === site) { talk(); return; }
    streetFirstPerson = true;
    await travelTo(site);
    await enterResidentOffice(site, 'desk');
    track('chairman_visited', {});
  }
  const asRoomOccupant = (r: ResidentInfo) => ({
    id: r.id, name: r.name, seed: hashStr(r.id), action: () => openAgent(r.id), task: r.title,
    accent: botAccent(r.provider, r.model), waiting: r.phase === 'Waiting for input', queued: r.says === 'queued', label: 'See the work',
  });

  /** Work that began longer ago than this (milliseconds) was going on before you came to look: whoever is on it is at the desk. */
  const SETTLED = 90_000;
  function syncResidents() {
    if (!sitesHere()) return;
    const jobs = new Map<string, CityWork>();
    for (const run of [...(activity?.active ?? []), ...(activity?.recent ?? [])]) {
      const residentId = `localide:${run.residentId ?? run.id}`;
      // (A question that waits for you and what plain code does are nobody on the street: their building says it.)
      if (jobs.has(residentId) || run.id.startsWith('studio:') && run.studio && run.studio.by !== 'agent') continue;
      const name = activityBuilding(run);
      const site = name ? siteByRepo.get(name) : undefined;
      if (!site) continue;
      // (One that ended with a question which nobody answered yet waits, whatever its app says.)
      const asks = stillAsks(run), state = asks ? 'waiting' : run.finishedAt ? 'idle' : run.status === 'waiting' ? 'waiting'
        : run.status === 'running' ? 'running' : 'prompted';
      jobs.set(residentId, { id: residentId, name: appName(run.provider), provider: run.provider, failed: standing(run) === 'error', cut: wasCut(run),
        title: `${appName(run.provider)} · ${asks ? STANDING.ask : standsAs({ standing: standing(run), cut: wasCut(run) })}`, doing: run.doing, about: run.studio?.title, model: run.model, state, says: !asks && standing(run) === 'queued' ? 'queued' : undefined, site, place: nameOf(site.repo), assignmentId: run.id,
        settled: !DEMO && Date.now() - Date.parse(run.startedAt ?? '') > SETTLED,
        parentId: run.parentResidentId ? `localide:${run.parentResidentId}` : undefined });
    }
    for (const agent of savedRuns()) {
      const site = siteByRepo.get(agent.repo);
      if (!site) continue;
      const state = agent.status === 'needs_input' ? 'waiting' : 'idle';
      const id = `openworld:${agent.id}`;
      jobs.set(id, { id, name: agent.name, provider: agent.provider === 'codex' ? 'Codex'
        : agent.provider === 'gemini' ? 'Gemini' : agent.provider === 'grok' ? 'Grok'
        : agent.provider === 'opencode' ? 'OpenCode' : 'Claude Code', title: `${appName(agent.provider)} · Agent Lab`, state, site, place: nameOf(site.repo), assignmentId: agent.id, settled: true });
    }
    const ordered = [...jobs.values()].sort((a, b) => Number(a.state === 'idle') - Number(b.state === 'idle'));
    // Whoever is at work has a place in the city; the rest fill the apartments that are left.
    const busyOthers = ordered.filter((job) => job.state !== 'idle').length;
    residents.sync(ordered.slice(0, Math.max(busyOthers, 16)));
    if (frameLater && overlook.active && residents.snapshot.length) {
      frameLater = false;
      const frame = mapFrame();
      overlook.reframe(frame.center, frame.reach, frame.spots);
    }
  }

  async function enterAgentApartment(home: AgentApartment) {
    if (busy) return;
    overlook.close();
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
      occupants: { kind: 'sleeping', list: () => residents.sleepingAt(home.id).map(asRoomOccupant) ?? [] },
    });
  }

  async function meetResident(resident: ResidentInfo) {
    if (busy || photo.active) return;
    closePanel();
    overlook.close();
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
            site,
            occupants: { kind: 'meeting', list: () => residents.snapshot.filter((r) =>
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
    closeFloors();
    const sample = DEMO ? sampleOf(item.id) : null;
    if (sample) {
      track('demo_sample', { id: sample.id });
      if (demoFeed.start(sample.id, Date.now() / 1000)) await refreshLocalIde();
    }
    if (!overlook.active) await toggleCityView();
    // On a phone the talk steps aside: the agent has the screen.
    if (matchMedia('(max-width: 700px)').matches) work?.close();
    if (overlook.active && residents.snapshot.some((r) => r.id === item.id)) { overlook.watch(item.id); return; }
    const site = siteByRepo.get(item.building);
    if (site) await travelTo(site); else toast('This agent has no place in the city yet.');
  }

  async function toggleCityView() {
    if (busy || photo.active || replay.busy || engine.renderer.xr.isPresenting || panelOpen()) return;
    closeFloors();
    if (overlook.active) {
      overlook.close();
      streetFirstPerson = true;
      return;
    }
    if (interior) await exitBuilding();
    if (generic) await exitGeneric('door', 0);
    if (!earth.atHome) await dropAt(earth.home.lat, earth.home.lon, place.title);
    if (!earth.atHome) return;
    showMap();
  }
  /** Up to the map from wherever you stand: the street, a room, a rooftop. A panel that is open closes first. */
  async function backToMap() {
    // Pressed while you are still landing: it goes up as soon as you stand.
    for (let i = 0; busy && i < 30; i++) await new Promise((done) => setTimeout(done, 100));
    if (overlook.active || floors || replay.busy || photo.active) return;
    if (panelOpen()) closePanel();
    await toggleCityView();
  }
  /** The whole city from above, with your projects in the middle: out of the street, or from where the start screen had the camera. */
  function showMap() {
    player.setVehicle('foot');
    const frame = mapFrame();
    overlook.setBounds(cityEdge());
    overlook.open(frame.center, frame.reach, frame.spots);
    frameLater = !frame.crew;
    track('map_open', { projects: frame.projects });
  }
  /** The map opened before anyone had moved in: it is framed again once they have. */
  let frameLater = false;
  /**
   * What the map opens on: the projects that have the middle of the city (the public ones when you have none), close enough to read
   * what is going on in each one, and far enough out to see every one of them.
   */
  function mapFrame() {
    const center = player.position.clone();
    const crew = residents.snapshot;
    const own = place.sites.filter((site) => !site.repo.showcase), middle = place.sites.filter((site) => site.repo.rank !== undefined);
    const shown = middle.length ? middle : own.length ? own : place.sites;
    if (shown.length) {
      const xs = shown.map((site) => site.center.x), zs = shown.map((site) => site.center.z);
      center.set((Math.min(...xs) + Math.max(...xs)) / 2, center.y, (Math.min(...zs) + Math.max(...zs)) / 2);
    }
    let reach = 150;
    for (const site of shown) reach = Math.max(reach, Math.hypot(site.center.x - center.x, site.center.z - center.z) + 50);
    return { center, reach, crew: crew.length, projects: own.length, spots: middle.map((site) => site.top) };
  }
  /** How far the view from above goes: over all of the city, wherever in it you started. */
  function cityEdge(): CityBounds | null {
    if (!earth.atHome) return null;
    const a = earth.frame.toLocal(CITY_BOX.north, CITY_BOX.west), b = earth.frame.toLocal(CITY_BOX.south, CITY_BOX.east);
    overlook.within = nearestInCity(earth.frame);
    return { x0: a.x, x1: b.x, z0: a.z, z1: b.z };
  }
  /** The city limits are as far as you go (cityLimits.ts). It is said now and then, and not to the autopilot. */
  let edgeToldAt = -1e9;
  function atTheLimits() {
    if (holdInCity(player, earth.frame) && !autopilot.active && time - edgeToldAt > 20) { edgeToldAt = time; toast('This is as far as New York City goes.'); }
  }

  let activitySignature = JSON.stringify(activity);
  let nextPlacement = 0;
  let placementProjects = '';
  let activitySyncing: Promise<boolean> | null = null;
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  /** Read who is at work, now. False when it could not be read (the last that was known stays). One read at a time. */
  function refreshLocalIde(): Promise<boolean> {
    clearTimeout(activityTimer);
    return activitySyncing ??= readActivity().finally(() => {
      activitySyncing = null;
      activityTimer = setTimeout(refreshLocalIde, 2500);
    });
  }
  /** Who stopped, or stopped to ask, since the last look: say so when nobody is looking at this window. */
  function tellNews(was: LocalIdeActivity, next: LocalIdeActivity) {
    const project = (run: LocalIdeRun) => projectLabel(next.projects.find((x) => x.id === run.projectId)?.name ?? '');
    // (Operations tells you by itself what became of its own work, or what it waits for.)
    for (const run of newsOf(was, next)) if (!opsKey(run)) {
      const how = standing(run), open = () => openAgent(`localide:${run.residentId}`), words = `${appName(run.provider)} · ${standsAs({ standing: how, cut: wasCut(run) })}`;
      // (The start screen counts them itself, and on the map it is on the card of the building: nothing pops up over that.)
      if (how !== 'done' && !outside && !overlook.active) {
        const note = workToast(`<b>${esc(project(run))}</b> · ${esc(words)}`, 9000);
        note.style.cursor = 'pointer';
        note.addEventListener('click', () => { note.remove(); open(); });
      }
      // And when OpenWorld is not the window in front: a desktop notification, if you asked for them.
      if (notify(project(run), words, `ow-work-${run.residentId}`, open)) track('chat_notified', { error: how === 'error' });
    }
  }
  /** Reads are numbered as they are asked for: an answer that was asked for before the one on show is too late to count. */
  const reads = new Newest<LocalIdeActivity>(activity, () => projects.hidden);
  /** A session in the newest of them, from the moment that came. (`activity` follows once its buildings are up.) */
  const latestRun = (key: string) => [...reads.value?.active ?? [], ...reads.value?.recent ?? []].find((run) => workKey(run) === key);
  /** What stands in the city, and that together with what is only out of it for now. */
  const inCity = () => [...siteByRepo.values()].map((site) => site.repo), builtRepos = () => [...inCity(), ...earth.sitesAside().map((site) => site.repo)];
  /** Take buildings out of the city: the ones that may no longer be shown. */
  function dropSites(gone: Site[], keep = projects.unsure) {
    if (!gone.length) return;
    const names = new Set(gone.map((site) => site.repo.name)), called = gone.flatMap(({ repo }) => [repo.name, projectLabel(repo.name), nameOf(repo)]);
    if (floors && names.has(floors.site.repo.name)) closeFloors(true);
    // Not known for sure: they come back where they were as soon as it is.
    earth.removeProjectSites(names, keep);
    directory?.close();
    for (const note of document.querySelectorAll('#toasts .toast')) if (called.some((name) => note.textContent?.includes(name))) note.remove();
    for (const name of names) siteByRepo.delete(name);
    if (waypoint?.repo && names.has(waypoint.repo)) waypoint = null;
    // The flight there goes on, to a place without a name.
    if (autopilot.target?.repo && names.has(autopilot.target.repo)) autopilot.target = { lat: autopilot.target.lat, lon: autopilot.target.lon, name: 'the waypoint' };
    // (Also in the moment between a room and the street: there nobody else would take them away.)
    for (const name of names) untag(name);
    offices.reset();
    cityAgain();
  }
  /** Private projects were hidden, here or in another window. Every read that was asked for before this is out of date. */
  function hideProjects() {
    const now = projects.unsure ? 'unsure' : 'sure', news = now !== hid;
    hid = now;
    // (Any of the messages on the screen can have a name in it, and so can what is being read out.)
    if (news) { for (const note of document.querySelectorAll('#toasts .toast')) note.remove(); hush(); }
    // (Nothing of it fades: what a tag said is gone now.)
    labels.cut();
    saved.forget();
    void takeActivity(null, reads.hide());
    residents.forget((id) => id.startsWith('openworld:'));
    const listed = new Set(projects.list.map((p) => p.id));
    dropSites([...siteByRepo.values()].filter(({ repo }) => repo.localideProject || repo.business || (repo.chatProject && !listed.has(repo.chatProject))));
    // The ones that stay are those of repos: what they are called in Operations is no longer said either.
    for (const { repo } of siteByRepo.values()) if (repo.called) { delete repo.called; if (busy) untag(repo.name); }
    if (news && now === 'sure') {
      // Now it is sure: nothing is kept for coming back.
      earth.removeProjectSites(new Set());
      hideRepos();
    }
    // Not known for sure: the buildings stay, without what was counted of this computer's own runs.
    if (news && now === 'unsure') pulse.forget(() => true);
    if (generic?.office) generic.it.rename?.(roomName(generic.office));
    if (news) { closeFloors(true); redrawAll(); }
  }
  /** What was last heard: not hidden (''), hidden, or not known for sure. */
  let hid: '' | 'unsure' | 'sure' = '';
  /** Your private repos leave the city, and you leave theirs. Their places are kept, so that they can come back to them. */
  function hideRepos() {
    for (let i = repos.length - 1; i >= 0; i--) if (repos[i].isPrivate) putAway.add(repos.splice(i, 1)[0].name);
    pulse.forget((name) => repos.some((repo) => repo.name === name));
    pulse.load();
    // Nor does the address say which one you came to see, or the screen that was over the city meanwhile.
    const at = new URL(location.href), asked = at.searchParams.get('repo')?.toLowerCase();
    if (asked && !repos.some((repo) => [repo.name, repo.fullName].some((name) => name.toLowerCase() === asked))) { at.searchParams.delete('repo'); at.searchParams.delete('room'); history.replaceState(history.state, '', at); }
    loading.forget();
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
    card?.revoke();
    timeline.clear();
    dropWorkToasts();
    closeNotes();
    directory?.close();
    closeCityMap();
    nowBar.renew();
    if (document.querySelector('#panel-root .boardroom-panel')) closePanel();
    overlook.revoke();
    renewBriefing();
    interior?.privacy();
    generic?.it.redraw?.();
    hud.forget();
    $('hud-agents').textContent = '';
    $('hud-agents').classList.add('hidden');
    cityAgain();
    retitle();
    tallyAt = -1e9;
    redrawXr?.();
  }
  let redrawXr: (() => void) | null = null;
  /** Ends what is being read out. */
  let hush = () => { /* Nobody can speak yet. */ };
  /** Your private repos may be shown again: ask which there are, and take in the ones that were put away. */
  async function returnRepos() {
    if (projects.hidden || ![...putAway].some((name) => !repos.some((repo) => repo.name === name))) return;
    const { turn } = projects, now = await Promise.race([api.repos(), new Promise<null>((ok) => { setTimeout(() => ok(null), 4500); })]).catch(() => null);
    if (!now || projects.hidden || turn !== projects.turn) return;
    knowRepos(now);
    for (const name of [...putAway]) {
      const repo = now.find((x) => x.name === name);
      // (One that is no more leaves its building: a business that had it gets another.)
      if (!repo) { putAway.delete(name); earth.letGo([name]); } else if (!repos.some((x) => x.name === name)) repos.push(repo);
    }
  }
  /** They may be shown (again). */
  function showProjects() {
    hid = '';
    if (generic?.office) generic.it.rename?.(roomName(generic.office));
    pulse.load();
    renewBriefing();
    interior?.privacy();
    void readSaved().then(syncResidents, () => {});
    // A repo that comes back has its own building: work in it is not to be given another.
    void returnRepos().then(() => placeProjects()).then(() => refreshLocalIde());
  }
  async function readActivity(): Promise<boolean> {
    const n = reads.ask();
    try { return await takeActivity(await fetchLocalIdeActivity(), n); }
    catch { return false; /* Keep the last valid snapshot during a short read or connection failure. */ }
  }
  /** Read for one click, whatever else is being read. The city learns from it too, and nobody waits for that. */
  async function freshWork() {
    const n = reads.ask(), feed = await fetchFreshActivity();
    void takeActivity(feed.activity, n).catch(() => false);
    return { ...feed, activity: reads.heard(feed.activity, n) };
  }
  /** The folders that have a building kept for them and are in no list, and since when. After this long (milliseconds) it is free. */
  const unlisted = new Map<string, number>(), UNLISTED = 60_000;
  async function takeActivity(read: LocalIdeActivity | null, n: number): Promise<boolean> {
    if (!reads.take(read, n)) return true;
    const next = reads.value;
    const signature = JSON.stringify(next);
    // What may no longer be seen goes first, whatever else there is to do.
    if (!next && activity) {
      activity = null;
      activitySignature = signature;
      indexActivity();
      residents.forget((id) => id.startsWith('localide:'));
      timeline.clear();
      placementProjects = '';
      nextPlacement = 0;
      unlisted.clear();
      cityAgain();
      syncResidents();
      return true;
    }
    // It is known again who may be shown: a folder that nobody works in any more does not come back, and its building is free. (A business that had it gets another. One list alone does not say so: the first ones of a server that has only just begun can be without somebody.)
    if (next && !projects.hidden) {
      const names = new Set(localProjects(next).map((p) => p.name)), aside = earth.sitesAside().filter(({ repo }) => repo.localideProject ? !names.has(repo.name) : !!repo.chatProject && !projects.list.some((p) => p.id === repo.chatProject)).map(({ repo }) => repo.name), now = performance.now();
      for (const name of unlisted.keys()) if (!aside.includes(name)) unlisted.delete(name);
      for (const name of aside) if (!unlisted.has(name)) unlisted.set(name, now);
      const over = aside.filter((name) => now - unlisted.get(name)! > UNLISTED);
      if (over.length) { earth.letGo(over); void placeProjects(); }
    } else unlisted.clear();
    let additions: Site[] = [];
    const missing = localProjects(next).filter((project) => !siteByRepo.has(project.name));
    const requested = JSON.stringify(missing.map((project) => project.name).sort());
    if (missing.length && sitesHere() && (requested !== placementProjects || Date.now() >= nextPlacement)) {
      // (Before a door gets its sign it has to be known whose it is.)
      housed([...builtRepos(), ...missing], next);
      // Only for projects the newest read still has: hidden meanwhile, no building goes up.
      additions = await placeWanted(plan(missing, next, inCity()), (repo) => localProjects(reads.value).some((project) => project.name === repo.name), earth);
      if (reads.current(n)) { placementProjects = requested; nextPlacement = Date.now() + 30_000; }
    }
    // Something newer came while the buildings went up.
    if (!reads.current(n)) {
      for (const site of additions) siteByRepo.set(site.repo.name, site);
      if (additions.length) activitySignature = '';
      return true;
    }
    if (signature !== activitySignature || additions.length) {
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
    // No news of the sessions. A read of the saved runs that failed is made up for all the same.
    } else saved.catchUp(() => activity, savedChanged);
    return true;
  }

  // ---- Home: your apartment on Central Park South, reachable from anywhere in the city ----
  const home = new HomeBase(earth, () => new Set(place.sites.map((s) => (s as Site & { fp?: { key: number } }).fp?.key).filter((k): k is number => k != null)));
  cityScene.add(home.group);
  const enterHome = async () => {
    const hit = home.hit(), r = home.resolved;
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
    closeFloors();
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
        place: a || !interior ? [earth.area(at.x, at.z).place, earth.area(at.x, at.z).sub].filter(Boolean).join(', ') : place.title,
      };
    },
    teleport: async (t) => {
      // They're in a project HQ you have too: walk in and take the lift to their floor.
      const s = t.repo ? siteByRepo.get(t.repo) : null;
      if (s) { if (interior?.repo.name !== s.repo.name) await teleportInside(s); interior?.debugFloor?.(hqFloor(s.repo, t.y)); return; }
      if (!await dropAt(t.lat, t.lon, t.name)) return;
      // dropAt lands on the nearest street; step over to where they actually stand (their roof, their side of the road).
      if (t.agl < 30) {
        const L = earth.frame.toLocal(t.lat, t.lon), y = t.alt - earth.e0;
        if (Math.hypot(L.x - player.position.x, L.z - player.position.z) > 3 || Math.abs(y - player.position.y) > 2) { player.position.set(L.x, y + 0.4, L.z); player.mode = 'air'; player.vel.set(0, 0, 0); }
      }
    },
    setWaypoint: (lat, lon, name) => { if (outOfTown(lat, lon)) return; waypoint = spotNamed(lat, lon, name); toast(`Waypoint set: <b>${esc(name)}</b>`); },
    wave: () => { if (player.mode === 'walk') robot.play('wave'); },
  });

  const briefingHooks: BriefingHooks = {
    travelTo: (repo) => { const s = siteByRepo.get(repo); if (s) void travelTo(s); },
    openAgent: (id) => openAgent(`openworld:${id}`),
    goHome: () => { void goHome().then(() => enterHome()); },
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
    { lat: HOME.lat, lon: HOME.lon, color: '#3ddc97', label: 'Home', sub: HOME.address, big: true, teleport: () => { void goHome().then(() => enterHome()); } },
    ...(earth.atHome ? place.sites.map((s) => ({ ...earth.frame.toGeo(s.center.x, s.center.z), color: projectColor(s.repo), mark: projectInitials(nameOf(s.repo)), busy: busyProjects().has(s.repo.name), label: nameOf(s.repo), sub: tierWord(s.repo), big: s.repo.rank !== undefined, teleport: () => { void teleportInside(s); } })) : []),
    ...team.markers(),
  ];
  const openMap = (teleport = false, on: { search0?: boolean } = {}) => {
    if (busy || cityMapOpen()) return;
    hud.setMode('map');
    openCityMap({
      map: tileMap,
      teleport,
      ...on,
      // The spot's own name when the map knows it.
      onMoveCity: (lat, lon, name) => { void reverseGeo(lat, lon).then((g) => moveTo({ name: g?.name || name, label: g?.label || name, lat, lon, kind: g?.kind ?? 'place' })); },
      // Indoors you stand in the interior's own space: the map shows the building you're in.
      here: () => { const a = interior && lastDoor ? lastDoor.door : generic ? generic.hit.point : player.position; return { ...earth.frame.toGeo(a.x, a.z), heading: headingDeg() }; },
      markers,
      places: [
        { name: 'Home', sub: HOME.address, lat: HOME.lat, lon: HOME.lon },
        ...place.sites.slice(0, 12).map((s) => ({ name: nameOf(s.repo), sub: tierWord(s.repo), ...(earth.atHome ? siteGeo(s) : earth.home) })),
        ...CITY_PLACES.map((c) => ({ name: c.place.name, sub: c.short, lat: c.place.lat, lon: c.place.lon })),
      ],
      search: searchPlaces,
      onDrop: (lat, lon, name) => { void dropAt(lat, lon, spotNamed(lat, lon, name)); },
      onNavigate: (lat, lon, name) => { waypoint = spotNamed(lat, lon, name); toast(`Waypoint set: <b>${esc(name)}</b>`); },
      onAutopilot: (lat, lon, name) => { waypoint = spotNamed(lat, lon, name); startAutopilot(); },
      settings: [
        { label: 'Clouds', value: () => (dayNight.clouds ? 'On' : 'Off'), next: () => { dayNight.clouds = !dayNight.clouds; } },
        { label: 'Time of day', value: () => dayNight.label(), next: () => { setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; } },
        { label: 'Time speed', value: () => (dayNight.speed > 0.05 ? 'Fast' : 'Normal'), next: () => { setPref('clock', 'city'); dayNight.speed = dayNight.speed > 0.05 ? 1 / 60 : 0.5; } },
        { label: 'Weather', value: () => (dayNight.weather.mode === 'live' ? 'Live' : dayNight.weather.kind[0].toUpperCase() + dayNight.weather.kind.slice(1)), next: () => {
          const order = ['live', 'clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'dust'] as const;
          const cur = dayNight.weather.mode === 'live' ? 'live' : dayNight.weather.kind;
          dayNight.setWeather(order[(order.indexOf(cur as typeof order[number]) + 1) % order.length]);
        } },
        { label: 'Building names', value: () => (lookLabels.on ? 'On' : 'Off'), next: () => { lookLabels.on = !lookLabels.on; } },
        { label: 'Street signs', value: () => (streetSigns ? 'On' : 'Off'), next: () => { streetSigns = !streetSigns; earth.setStreetSigns(streetSigns); } },
        { label: 'VR headset', value: () => (xrSettings.get().enabled ? 'On' : 'Off'), next: () => xrSettings.set({ enabled: !xrSettings.get().enabled }) },
        { label: 'VR view', value: () => (xrSettings.get().view === 'first' ? 'First person' : 'Behind robot'), next: () => xrSettings.set({ view: xrSettings.get().view === 'first' ? 'third' : 'first' }) },
      ],
      onClose: () => { hud.setMode(player.flying ? 'fly' : 'walk'); floors?.view.el.focus({ preventScroll: true }); },
    });
    // (Over an open building the keyboard would stay in that.)
    if (floors && !on.search0) document.querySelector<HTMLElement>('.ow-wmap')?.focus({ preventScroll: true });
  };

  // ---- Vehicles (1–7): on foot, skateboard, bike, jeep, prop plane, kayak, motorboat ----
  function ride(id: VehicleId) {
    if (interior || busy || panelOpen() || photo.active || overlook.active) return;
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
    onToggle: (on) => { document.body.classList.toggle('photo-mode', on); hud.setMode(on ? 'photo' : player.flying ? 'fly' : 'walk'); if (on) track('photo_mode', {}); },
    where: () => {
      const g = earth.frame.toGeo(player.position.x, player.position.z);
      return { place: interior ? `${interior.repo.name} HQ` : `${place.locationName(player.position.x, player.position.z)}, ${place.title}`, ...g };
    },
  });
  // ---- Replay history: a film camera around one of your buildings (replay.ts) ----
  const replay = installReplay({
    engine, input, scene: cityScene, dayNight, sites: () => place.sites, film: cityPulse.film, travelTo,
    world: { solidTop: (x, z) => Math.max(place.world.groundY(x, z), place.colliders.topBelow(x, z, 1e5)), ray: (a, b) => place.colliders.rayFraction(a, b) },
    free: () => !interior && !generic && !busy && !floors && !photo.active && !overlook.active && !panelOpen() && !engine.renderer.xr.isPresenting && sitesHere(),
  });
  input.onPress('KeyF', () => { if (!panelOpen() && !busy && !photo.active && !overlook.active) photo.toggle(player.yaw, player.pitch); });

  // ---- Keys ----
  input.onPress('KeyE', () => { if (!panelOpen() && !busy && !photo.active && !overlook.active) interactions.trigger(); });
  input.onPress('KeyM', () => {
    if (busy) return;
    // The map opens indoors too, so you can teleport from one building straight into another.
    if (!cityMapOpen() && !panelOpen()) openMap();
  });
  hud.onTeleport = () => { if (photo.active) return; if (panelOpen() && !cityMapOpen()) closePanel(); openMap(true); };
  input.onPress('KeyT', () => { setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; });
  // Time-lapse (L): clouds race and the day flies by, like sitting down in his game.
  input.onPress('KeyL', () => { dayNight.timelapse(!dayNight.timelapsing); toast(dayNight.timelapsing ? `Time-lapse on (<b>${keymap.label('timelapse')}</b> to stop)` : 'Time-lapse off', 2500); });
  input.onPress('KeyG', () => { if (!panelOpen() && player.mode === 'walk') robot.play('wave'); });
  // Wingsuit (Q, in the air) and autopilot (O, in the shuttle or plane, to the waypoint).
  input.onPress('KeyQ', () => {
    if (panelOpen() || busy || interior || generic) return;
    if (!player.toggleWingsuit()) toast(player.flying ? 'Too close to the ground for the wingsuit.' : `Jump off something high (or bail out of a plane) first, then <b>${keymap.label('wingsuit')}</b>.`, 3000);
  });
  const autopilot = new Autopilot({
    earth, player, input, dayNight,
    onArrive: (t) => toast(`Arrived over <b>${esc(t.name)}</b>. You have the controls.`, 6000),
    onCancel: (why) => toast(why, 3000),
  });
  function startAutopilot() {
    if (interior || generic) return;
    if (!waypoint) { toast(`Set a destination first: <b>${keymap.label('map')}</b> for the map, pick a place, <b>Autopilot</b>.`, 4000); return; }
    closeFloors();
    // Not in an aircraft? The shuttle it is (it launches from anywhere dry).
    if (player.vehicle !== 'shuttle' && player.vehicle !== 'plane') ride('shuttle');
    if (autopilot.engage(waypoint)) { toast(`Autopilot to <b>${esc(waypoint.name)}</b>: climbing out.`, 3500); track('autopilot', { km: Math.round(haversine(earth.frame.toGeo(player.position.x, player.position.z), waypoint) / 1000) }); }
  }
  input.onPress('KeyO', () => {
    if (panelOpen() || busy) return;
    if (autopilot.active) autopilot.disengage('Autopilot off.'); else startAutopilot();
  });
  const flightHud = installFlightHud();
  input.onPress('KeyX', () => { if (!panelOpen() && player.mode === 'walk' && player.speed < 0.5) robot.play(robot.state === 'sit' ? 'idle' : 'sit'); });
  const showDirectory = () => {
    if (panelOpen() || interior) return;
    directory = openDirectory(place.sites, agentsByRepo(), place.title, { name: (s) => nameOf(s.repo), waypoint: setWaypoint, travel: travelTo,
      activity: (s) => (s.repo.showcase ? undefined : () => { void openBuilding(s); }), home: { address: HOME.address, waypoint: waypointHome, travel: () => { void goHome(); } } });
  };
  input.onPress('Tab', showDirectory);
  installSettings({ location: () => hud.location ?? null, folders: () => work?.show('projects'), setup: () => work?.show('setup') });
  // ---- Voice (the microphone of the operator, or its key): say it and the city does it ----
  /** What is called this: a business (which gets a building now, if it has none yet), a sign, a repository or a project of yours. */
  const siteNamed = async (name: string) => {
    const like = (other: string) => other.toLowerCase() === name.toLowerCase(), own = projects.list.find((p) => like(p.name)), business = ops.feed.businesses.find((b) => like(b.name));
    return (business ? await homeOf(business.id) : null) ?? place.sites.find((s) => !s.repo.showcase && like(nameOf(s.repo))) ?? siteByRepo.get(name) ?? (own ? offices.site(own.id) : null);
  };
  const leaveRoom = async () => { if (interior) await exitBuilding(); if (generic) await exitGeneric('door', 0); };
  const TIME_SAID = { real: 'The real time.', morning: 'Morning.', midday: 'Midday.', evening: 'Evening.', night: 'Night.' };
  const WEATHER_SAID = { live: 'The real weather.', clear: 'Clear skies.', cloudy: 'Clouds.', rain: 'Rain.', storm: 'A storm.', snow: 'Snow.', fog: 'Fog.', dust: 'Dust.' };
  const LOOK_SAID = { toy: 'The toy look.', smooth: 'The realistic look.', animated: 'The animated look.', pixel: 'The pixel look.' };
  const RIDE_SAID = { foot: 'On foot.', skate: 'Skateboard.', bike: 'Bike.', jeep: 'Jeep.', plane: 'Plane.', kayak: 'Kayak.', boat: 'Boat.', shuttle: 'Shuttle.' };
  /** Do what was said. The words that come back are shown, and read aloud. */
  async function obey(intent: Intent): Promise<Outcome> {
    const yes = (say: string): Outcome => ({ ok: true, say }), no = (say: string): Outcome => ({ ok: false, say });
    if (busy || photo.active || replay.busy) return no('One moment, the city is busy.');
    switch (intent.do) {
      case 'view': {
        closePanel();
        closeFloors();
        if (intent.to === 'map') {
          if (!overlook.active) await toggleCityView();
          return overlook.active ? yes('Here is the map.') : no('The map is not ready yet.');
        }
        if (overlook.active) await toggleCityView(); else await leaveRoom();
        streetFirstPerson = true;
        return yes('On the street.');
      }
      case 'home':
        closePanel();
        overlook.close();
        await goHome();
        return yes('Home.');
      case 'chairman':
        if (!offices.headquarters()) return no('The headquarters is not on this map.');
        await visitMaster();
        return yes('The control room.');
      case 'outside':
        if (interior || generic) { closePanel(); await leaveRoom(); return yes('Outside.'); }
        if (floors) { closeFloors(); return yes('Outside.'); }
        if (player.vehicle !== 'foot' && !overlook.active) { ride('foot'); return yes(RIDE_SAID.foot); }
        return no('You are outside.');
      case 'time': return nowBar.setTime(intent.to) ? yes(TIME_SAID[intent.to]) : no('This city keeps its own clock.');
      case 'weather': return nowBar.setWeather(intent.to) ? yes(WEATHER_SAID[intent.to]) : no('This city keeps its own weather.');
      case 'open':
        switch (intent.what) {
          case 'settings': openSettings(); return yes('Settings.');
          case 'activity': return yes(`${summaryWords()}.`);
          case 'directory': closePanel(); await leaveRoom(); showDirectory(); return yes('The directory.');
          case 'agents':
            closePanel();
            closeFloors();
            // (Where there is no room for both, the talk makes way: work/work.css.)
            if (matchMedia('(max-width: 810px)').matches) work?.close();
            if (!overlook.active) await toggleCityView();
            return overlook.showResidents() ? yes('Everyone who lives here.') : no('The list opens on the city map.');
          default:
            closePanel();
            openMap();
            return yes('New York.');
        }
      case 'close': closePanel(); card?.close(); closeFloors(); work?.close(); return yes('Closed.');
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
        closeFloors();
        if (overlook.active) await toggleCityView();
        if (player.vehicle !== intent.to) ride(intent.to);
        return player.vehicle === intent.to ? yes(RIDE_SAID[intent.to]) : no('Not here.');
      }
      case 'go': {
        const site = await siteNamed(intent.project);
        // (Its name is not said: private projects can have been hidden while a building was looked for.)
        if (!site) return no('That is not on this map.');
        closePanel();
        streetFirstPerson = true;
        await travelTo(site);
        if (intent.inside) await enterResidentOffice(site);
        // (Private projects can have been hidden on the way.)
        if (siteByRepo.get(site.repo.name) !== site) return no('That building is not here any more.');
        return yes(intent.inside && (interior || generic) ? `Inside ${nameOf(site.repo)}.` : `${nameOf(site.repo)}.`);
      }
      case 'watch': {
        const item = itemsIn().find((x) => x.id === intent.agent);
        if (!item) return no('That session was closed or is hidden now.');
        closePanel();
        await followWork(item);
        // (The same here: only what is still shown is called by its name.)
        const now = itemsIn().find((x) => x.id === item.id);
        return now ? yes(`${now.app} in ${now.project}.`) : no('That session was closed or is hidden now.');
      }
      default: return no('');
    }
  }
  const known = () => ({
    projects: [...new Set([...place.sites.flatMap((s) => [nameOf(s.repo), s.repo.name]), ...projects.list.map((p) => p.name), ...ops.feed.businesses.map((b) => b.name)])],
    agents: itemsIn().map((x) => ({ id: x.id, title: `${x.project} ${x.app}` })),
    chair: givenChairName() || undefined,
  });
  /** A sentence of the talk that is for the city: the sky, the look, the way around. What names a thread is the bot's own. */
  async function cityDoes(said: string) {
    const { intent } = understand(said, known());
    if (!intent || !forCity(intent, said)) return null;
    try { return await obey(intent); } catch { return { ok: false, say: 'That did not work.' }; }
  }
  const voice: Voice | null = Voice.supported ? new Voice({
    known,
    run: obey,
    ask: (said) => { input.free(); return work?.talk(said) ?? Promise.resolve({ ok: false, say: '' }); },
    note: (html, ms) => { toast(html, ms); },
    track,
  }) : null;
  hush = () => voice?.hush();
  input.onPress('KeyH', () => { if (voice && !photo.active && !replay.busy) voice.toggle(); });
  // ---- The operator in the corner (Enter), and the line of whoever is picked: what they are on, and the way back to it ----
  const line = (key: string) => lineOf(ops.feed, key);
  const panel: WorkPanel = work = installWork({
    items: itemsIn,
    called: projectCalled,
    find: findWork,
    go: (item) => { panel.close(); card!.go(item); },
    // (What he names is shown where it is: the view goes to it, and where there is no room for both he goes: work/card.css.)
    pick: (key) => { const item = findWork({ key }), at = item?.building ?? siteOf(ops.feed.work.find((w) => `work ${w.id}` === key)?.business ?? ops.feed.asks.find((a) => `ask ${a.id}` === key)?.business)?.repo.name; if (matchMedia('(max-width: 900px), (max-height: 520px) and (max-width: 1100px)').matches) panel.close(); if (item && overlook.active && !floors) overlook.watch(item.id); else if (at && siteByRepo.get(at) !== floors?.site) { const site = siteByRepo.get(at); if (site) void openBuilding(site).then(() => showWork(key)); } showWork(key); },
    speak: voice ? (status) => speakButton(voice, status) : undefined,
    keys: () => ({ activity: keymap.label('chat'), map: keymap.label('map'), walk: keymap.label('city-view') }),
    city: cityDoes,
    alone: DEMO ? demoTalk(() => itemsIn()) : undefined,
    studio: {
      here: () => ops.here, line, inView: () => (floors ? businessIn(floors.site.repo.name) : ''), yours: () => ops.yours,
      visit: (place) => { if (place.business && !place.page) void goTo(place.business); else openOps(place, place.page === 'mail' ? 'mail' : 'ops'); },
    },
  });
  /** At which desk of a building somebody sits, by the key on the line: what Operations works on is there as itself, or as the one who walks about for it (`desksOf`). */
  const deskOf = (key: string) => itemsIn().find((x) => x.ops === key)?.key ?? key.replace(/^work /, 'studio ');
  card = installCard({
    items: itemsIn,
    called: projectCalled,
    find: findWork,
    fresh: freshWork,
    latest: latestRun,
    freshSaved: readSaved,
    kind: (item) => (item.run ? chipOf(item.run) : botFamily(accentOfItem(item))),
    ops: (key) => { const l = line(key); return l && { standing: l.standing, name: l.name, sub: [l.when, l.sub].filter(Boolean).join(' · '), label: l.label, open: () => { if (l.href) window.open(l.href, '_blank', 'noopener'); else openOps(l.place ?? {}); } }; },
    follow: (item) => { void followWork(item); },
    another: (item, held) => { const all = itemsIn(), next = all[(all.findIndex((x) => x.key === item.key) + 1) % all.length]; if (next) { closeFloors(); card!.open(next.key, held); void followWork(next); } },
    changed: () => {
      floors?.view.select(card?.key ? deskOf(card.key) : null);
      // (The view went along with whoever was picked. Closed, it goes back to where it was.)
      if (!floors && !card?.key && overlook.selected && !overlook.touring) overlook.comeBack();
    },
    under: () => floors?.view.el ?? null,
  });
  // ---- A building, opened up floor by floor over the city it stands in ----
  /** Until what the picture keeps clear of is looked up again (the windows over it, seconds). */
  let panelTick = 0;
  const roomsNow = () => interior ?? generic ?? null;
  /** The city lies under it: it has neither the keyboard nor the mouse meanwhile, and is not drawn (its last picture stays around the edge). */
  const under = (on: boolean) => { input.setEnabled(!on && !outside && !panelOpen()); document.body.classList.toggle('inside-building', on); for (const el of document.querySelectorAll('#hud, #labels, .ow-now, .city-view-roster, .city-map-card, .city-map-hint, .city-first-task')) el.toggleAttribute('inert', on); };
  const windowSize = () => `${window.innerWidth} ${window.innerHeight}`;
  /** The part of the window the tags have, and what is in it that they leave free. (Settings lie over all of it, behind a veil: nobody there makes room for them.) */
  function keepClear() {
    const above = overlook.active, there = !overlook.restoringPast && (!above || !interior && !generic && !busy);
    if (!document.body.classList.contains('settings-open')) labels.keepOut = there ? [...panelBoxes(), ...above ? faceBox() : []] : [];
    labels.frame = above ? { x0: 0, x1: window.innerWidth, y0: 0, y1: window.innerHeight } : null;
  }
  labels.around = keepClear;
  /** A building, opened up floor by floor right where it stands: who sits where, and what each one is on. */
  async function openBuilding(site: Site) {
    // (It may have been hidden by now, or taken out of the city, or built anew.)
    const there = siteByRepo.get(site.repo.name);
    if (!there || busy || photo.active || replay.busy) return;
    if (engine.renderer.xr.isPresenting) { toast('A building opens up in the desktop view. Leave VR first.'); return; }
    site = there;
    closePanel();
    card?.close();
    floors?.view.close();
    const { repo } = site, business = businessAt(repo), hq = offices.isHeadquarters(site), own = offices.projectOf(site), from = overlook.active ? onScreen(site) : null;
    const links = [
      // (From the map into a place of yours: that is what is counted, as it was with the card over a building.)
      ...(interior?.repo.name === repo.name ? [] : [{ label: 'Walk in', run: () => { track('map_drop_in', { kind: 'project' }); closeFloors(); if (hq) void visitMaster(); else void travelTo(site).then(() => enterResidentOffice(site)); } }]),
      ...(business || hq && ops.here ? [{ label: 'Open in Operations', run: () => openOps(business ? { business: business.id } : {}) }] : []),
      ...(business?.site ? [{ label: 'Open the site', run: () => { window.open(business.site!, '_blank', 'noopener'); } }] : []),
      ...(mayReplay(repo) ? [{ label: 'Replay history', run: () => { closeFloors(); void replay.play(site); } }] : []),
      // A label on the building, and nothing else: who is at work in it goes on.
      ...(own && own.id !== 'general' ? [{ label: own.finishedAt ? 'Reopen project' : 'Finish project', run: () => { void projects.finish(own.id, !own.finishedAt).then(() => closeFloors(), (e: unknown) => toast(esc(why(e)))); } }] : []),
    ];
    const view = openFloors({
      name: nameOf(repo), mark: markHtml(repo), color: projectColor(repo), links, from,
      notice: business?.hold ?? (business?.paused ? 'Paused: nothing new starts here' : ''),
      work: () => desksOf(itemsIn(repo.name), opsWork().get(repo.name) ?? []),
      open: (key, held) => showWork(key.startsWith('studio ') ? `work ${key.slice(7)}` : key, held),
      front: () => { if (!card?.key) return false; card.close(); return true; },
      closed: () => { if (floors?.view === view) { floors = null; panelTick = 0; under(false); card?.close(); overlook.comeBack(true); } },
    });
    floors = { site, view, since: performance.now(), size: '', from: roomsNow(), map: overlook.active };
    under(true);
    if (overlook.active) overlook.visit(site.center, site.top.y - site.door.y);
  }
  /** Where the middle of a building is in the window. */
  function onScreen(site: Site) {
    const at = new THREE.Vector3(site.center.x, (site.top.y + site.door.y) / 2, site.center.z).project(engine.camera);
    return at.z < 1 ? { x: Math.max(0, Math.min(1, (at.x + 1) / 2)) * window.innerWidth, y: Math.max(0, Math.min(1, (1 - at.y) / 2)) * window.innerHeight } : null;
  }
  /** A page of Operations itself. OpenWorld's own window has its server open it, signed in. */
  function openOps(to: Parameters<typeof studioLink>[0], app: 'ops' | 'mail' = 'ops') {
    if (!ops.yours) { window.open(app === 'mail' ? `${studioLink({})}mail` : studioLink(to), '_blank', 'noopener'); return; }
    void ops.open(to, app).then((did) => { if (!did.ok) toast(esc(did.say)); });
  }
  /** The building of a business. One that is parked gets it now. */
  async function homeOf(id: string) {
    if (!siteOf(id) && ops.feed.businesses.some((b) => b.id === id)) { called.add(id); await placeProjects(); }
    return siteOf(id);
  }
  /** The building of that business, or of that project, opened up. */
  async function goTo(id: string) {
    const site = siteOf(id) ?? siteByRepo.get(id) ?? await homeOf(id);
    if (site) await openBuilding(site); else toast('There is no room for that building in this city right now.');
  }
  // One button says what there is to do. The web demo: send a sample agent to work and ride along. The app: until the
  // first work of any kind shows up, where it will.
  const idleCity = () => (DEMO || !ctx.agents.size && !activity?.active.length && !activity?.recent.length);
  const firstTask = document.createElement('button');
  firstTask.type = 'button';
  firstTask.className = 'city-first-task';
  firstTask.textContent = DEMO ? 'Follow an agent' : 'Show my agents';
  firstTask.hidden = true;
  let told = false, next = 0;
  firstTask.addEventListener('click', () => {
    if (!DEMO) { panel.summon(); return; }
    if (!told) { track('demo_first_task', {}); toast('This is a sample agent in a sample project.', 7000); }
    told = true;
    const sample = SAMPLES[next++ % SAMPLES.length], item = itemsIn().find((x) => x.id === `localide:${sample.id}`);
    if (!item) return;
    card!.open(item.key);
    void followWork(item);
  });
  $('hud').append(firstTask);
  // The tab says what is going on, for when OpenWorld is one tab among many: who needs you, then who is at work.
  const retitle = () => setTabTitle(workingNow(), attention());
  retitle();
  setInterval(retitle, 2000);
  setInterval(followBoard, 1000);
  // A project you add gets its building without a restart.
  let placing = false, placeAgain = false;
  const placeProjects = async () => {
    if (!sitesHere()) return;
    // The list changed while buildings went up: once more after that.
    if (placing) { placeAgain = true; return; }
    await returnRepos();
    if (placing) { placeAgain = true; return; }
    // (A business whose building is only out of the city for now has one: it comes back to that, and gets no other.)
    const back = projects.hidden ? [] : earth.sitesAside().map((s) => s.repo).filter((repo) => repo.business), moved = projects.hidden ? [] : housed(builtRepos(), activity);
    const missing = plan([...ownOffices([...siteByRepo.keys()]), ...repos.filter((repo) => putAway.has(repo.name) && !siteByRepo.has(repo.name)), ...back, ...moved], activity, inCity());
    if (!missing.length) return;
    placing = true;
    try {
      const additions = await placeWanted(missing, (repo) => (repo.chatProject ? projects.list.some((p) => p.id === repo.chatProject) : repo.business ? ops.feed.businesses.some((b) => b.id === repo.business) : repos.some((own) => own.name === repo.name)), earth);
      for (const site of additions) { siteByRepo.set(site.repo.name, site); putAway.delete(site.repo.name); }
      if (additions.length) cityAgain();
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
  // Operations has news: whose work it is, how it stands, and businesses that are new or came to life.
  ops.onChange(() => {
    tallyAt = -1e9;
    if (!projects.hidden) housed(builtRepos(), activity);
    indexActivity();
    syncResidents();
    if (!interior && !generic && !busy) refreshCityLabels();
    work?.redraw();
    card?.update();
    void placeProjects();
    if (generic?.office) generic.it.rename?.(roomName(generic.office));
  });
  // Hidden, or shown (again), while the city was being built.
  if (projects.hidden) hideProjects(); else if (projects.turn !== knownFrom) showProjects(); else followSaved();
  setTimeout(() => { void placeProjects(); }, 4000);
  // Shown again while you were away from the city: they go up when you are back.
  setInterval(() => { void placeProjects(); }, 30_000);
  input.onPress('Enter', (e) => { if (!photo.active && !replay.busy && !panelOpen() && !cityMapOpen()) openWithKey(e, () => { input.free(); panel.summon(); }); });
  input.onPress('KeyV', () => { void toggleCityView(); });
  // Escape leads back up to the map, as a press on the button at the top left does. Whatever lies over the street takes the key first.
  input.onEscape = () => {
    // (A dialog that came up let go of the mouse, and not Escape.)
    if (panelOpen() || cityMapOpen() || document.querySelector('dialog[open]')) return;
    if (card?.key) card.close(); else void backToMap();
  };
  window.addEventListener('keydown', (e) => {
    const at = e.target as HTMLElement | null;
    if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || panelOpen() || cityMapOpen() || at?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at?.tagName ?? '')) return;
    void backToMap();
  });
  // 0 or Home: this city's opening view, from anywhere on the map, and up to it from the street or a room. (+ and - zoom the map, for whoever has only keys.)
  const mapFree = (): boolean => overlook.active && !busy && !photo.active && !replay.busy && !panelOpen() && !cityMapOpen();
  input.onPress('Digit0', (e) => { if (!mapKey(e)) return; if (!overlook.active) void toggleCityView(); else if (mapFree()) { closeFloors(); overlook.resetView(); } });
  input.first = (e) => {
    // Over a building that is open only the keys that lead somewhere else are still the city's. Tab goes into it, wherever the keyboard was, unless something lies over it.
    if (floors) {
      if (e.code === 'Tab') { if (e.target === document.body && !panelOpen() && !cityMapOpen()) floors.view.el.focus({ preventScroll: true }); return true; }
      const code = keymap.translate(e.code);
      return !!code && !['Enter', 'Digit0', 'KeyV', 'KeyM', 'KeyK', 'KeyH'].includes(code);
    }
    const way = mapFree() && mapKey(e) ? keymap.zooms(e) : 0;
    if (way && !e.repeat) overlook.zoomStep(way);
    return !!way;
  };
  // On the street: through the robot's eyes, or from behind it.
  input.onPress('KeyB', () => { if (!overlook.active && !busy && !photo.active) streetFirstPerson = !streetFirstPerson; });
  input.onPress('KeyK', () => { if (!busy && !photo.active) toggleSettings(); });
  window.addEventListener('pointerdown', () => ambience.start(), { once: true });

  // ---- HUD ----
  $('hud').classList.remove('hidden');
  // Only what the city does not show by itself: whose work this is, or how your own gets here.
  const hello = DEMO ? 'The agents here are samples. Follow one to work, or walk into a building.'
    : ops.here || local.length || repos.length ? ''
    : guestSites.length ? `Connect GitHub in Settings (<b>${keymap.label('settings')}</b>) and your repos get their buildings here. Until then these are ${guestSites.length} well-known public projects.`
    : `Connect GitHub in Settings (<b>${keymap.label('settings')}</b>) and your repos get their buildings here.`;
  if (hello) toast(hello, 10000).classList.add('city-welcome');
  const agentEl = $('hud-agents'), lookEl = $('click-to-look');
  let hudTimer = 0;
  let exploredFar = false;
  let wxTimer = 0;
  const headingDeg = () => ((Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)) * 180) / Math.PI + 360) % 360;

  (window as unknown as { __ow: unknown }).__ow = { voice, THREE, player, robot, makeBot, botAccent, nowBar, dayNight, place, earth, ctx, enterBuilding, exitBuilding, engine, dropAt, photo, ride, residents, overlook, timeline, get generic() { return generic; }, get interior() { return interior; }, visitMaster, offices, get work() { return work; }, refresh: refreshLocalIde, items: itemsIn, enterGeneric, exitGeneric, get waypoint() { return waypoint; }, setWaypointAt: (lat: number, lon: number, name: string) => { waypoint = { lat, lon, name }; }, autopilot, goHome, pulse: cityPulse.debug, lights: { set: setWorking, level: officeLevel, state: workLight }, replay, team };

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
    skipTime: () => { setPref('clock', 'city'); dayNight.hour = (dayNight.hour + 3) % 24; },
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
  const NOBODY: ReadonlySet<string> = new Set();
  let greeted: string | null = null;
  let labelsForMap = false;
  const youAt = new THREE.Vector3();
  let loopAt = performance.now(), marksTick = 0, marks: MapMarker[] = [], drawing = false;
  const pace = new Pace();
  pace.touch(performance.now());
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'gesturechange', 'keydown']) window.addEventListener(type, (e) => {
    pace.touch(performance.now());
    // A finger that is held still is a hand on it too.
    if (type === 'pointerdown') pace.holding.add((e as PointerEvent).pointerId); else if (type !== 'pointermove') pace.holding.delete((e as PointerEvent).pointerId);
  }, { capture: true, passive: true });
  window.addEventListener('blur', () => pace.holding.clear());
  function loop(asked: number) {
    const whole = engine.renderer.xr.isPresenting || photo.active || replay.busy, held = !document.hasFocus() && !whole;
    engine.paced = held;
    if (!pace.due(asked, held, whole || input.keys.size > 0)) return;
    engine.leftOut = pace.leftOut;
    const nowMs = performance.now();
    // Seconds since the last frame, however long: a hidden tab draws none.
    const gap = (nowMs - loopAt) / 1000;
    loopAt = nowMs;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    time += dt;
    xr.beforePlayer(dt);
    const canLook = !photo.active && !replay.busy && !engine.renderer.xr.isPresenting;
    if (!canLook) { overlook.close(); closeFloors(true); }
    const isOverhead = overlook.active;
    engine.shadowEvery = 1;
    player.firstPerson = streetFirstPerson && canLook && !isOverhead;
    if (!engine.renderer.xr.isPresenting) robot.root.visible = !player.firstPerson || player.vehicle !== 'foot';
    if (replay.busy) { replay.update(dt); robot.update(dt); }
    else if (photo.active) { photo.update(dt); robot.update(dt); }
    else if (isOverhead) robot.update(dt);
    else { player.update(dt); atTheLimits(); }
    xr.afterPlayer(dt);
    if (overlook.active) overlook.update(dt, () => residents.snapshot);
    overlook.streamed = earth.streamed;
    if (overlook.active) Object.assign(engine.atmo.edge, overlook.edge); else engine.atmo.edge.share = 0;
    // From above, the toy look keeps the spot the camera looks at sharp and lets the rest fall out of focus.
    engine.pixel.focus(overlook.active ? overlook.eye : 0, overlook.miniature);
    // ... and from up there the night is a clear blue hour (the street keeps its own dark).
    dayNight.mapLift = overlook.active ? overlook.miniature : 0;
    dayNight.parting = overlook.active ? overlook.parting : 0;
    const inReplay = overlook.restoringPast;
    resyncResidents -= dt;
    if (resyncResidents <= 0) {
      resyncResidents = 1.4;
      syncResidents();
    }
    const center = isOverhead ? overlook.focus : player.position;
    const outdoors = !interior && !generic && sitesHere();
    // Back from a hidden tab: everyone is where the time away took them (a walk to work is over, not paused).
    if (gap > 2) {
      syncResidents();
      for (let left = Math.min(gap, 120); left > 0; left -= 0.05) residents.update(0.05, center, false, isOverhead);
    }
    // (Whoever you point at or follow says what they are on, and once the view is over one street, everybody there does.)
    residents.named = isOverhead ? new Set([over && 'agent' in over ? over.agent : null, overlook.touring ? null : overlook.selected].filter((id) => id !== null)) : NOBODY;
    residents.voices = isOverhead && overlook.distance < 170;
    // From high above they are drawn larger than life, so the city reads as busy from the starting view.
    residents.update(dt, center, outdoors && !inReplay, isOverhead, isOverhead ? Math.max(350, overlook.reach) : 350,
      isOverhead ? overlook.figure : 1,
      isOverhead ? THREE.MathUtils.smoothstep(overlook.distance, 45, 110) : 0,
      isOverhead ? THREE.MathUtils.smoothstep(overlook.distance, 200, 420) : 0);
    // Picked out on the map: they look up at you and wave.
    const picked = isOverhead ? overlook.selected : null;
    if (picked !== greeted) { greeted = picked; if (picked) residents.notice(picked, engine.camera.position); }
    if (sitesHere() && timeline.end + 250 <= Date.now()) timeline.record(residents.snapshot);
    rewind?.show(overlook.replayFrame, center, dt, overlook.playing);
    if (interior || generic) nowBar.wayUp();
    if (interior) {
      interior.update(dt);
    } else if (generic) {
      generic.it.update(dt, player);
      tagOccupants();
    } else {
      if (!isOverhead) updateGenericDoor(dt);
      const center = isOverhead ? overlook.focus : player.position;
      // From the map the whole view has to stay readable: fog never closes in nearer than the camera is
      // far, and the camera stays under the clouds until you take it through them.
      dayNight.clearTo = isOverhead ? overlook.distance : 0;
      overlook.ceiling = engine.atmo.clouds.base - 90;
      nowBar.update(dt);
      dayNight.update(dt, center);
      // From the map there is nobody standing at the middle of the view for the cars to stop for.
      earth.traffic.afoot = !isOverhead;
      place.update(dt, time, center);
      overlook.clip();
      // From above, the sun's shadows cover everything in view: towers shade their neighbors, and the city has depth.
      if (isOverhead) dayNight.shadowReach = THREE.MathUtils.clamp(overlook.distance * .85, 150, 1100);
      // (In every frame while the sun races: a day that is played back, a time-lapse.)
      if (isOverhead && dayNight.turned < 5e-4) engine.shadowEvery = shadowsLast(overlook.grain, dt);
      cityPulse.update(dt, center, isOverhead ? null : player.agl);
      updateOffices(dt, isOverhead);
      offices.update(dt, sitesHere());
      hangSign();
      updateEntrances(dt, isOverhead ? engine.camera.position : player.position, residents.visitors);
      air.update(dt);
    }
    // The map names the buildings its own way (and shows where you are); the street gets its signs back after.
    if (owed && !interior && !generic && !busy) cityAgain();
    if (isOverhead !== labelsForMap && !interior && !generic && !busy) {
      labelsForMap = isOverhead;
      labels.maxVisible = isOverhead ? 40 : 7;
      refreshCityLabels();
    }
    if ((panelTick -= dt) <= 0) {
      panelTick = .3;
      // (You went in somewhere, or out, down to the street or up over the map: that is where you are now.)
      if (floors) { if (!busy && roomsNow() === floors.from && overlook.active === floors.map) floors.view.update(); else closeFloors(); }
    }
    if (panelTick === .3) {
      const show = isOverhead && !inReplay && !interior && !generic && !busy;
      firstTask.hidden = !show || panel.isOpen || !!card!.key || !!floors || !idleCity();
      // Nothing on the map goes under a window: the card over a place stays beside it, and tags there wait.
      const box = panel.isOpen && window.innerWidth > 700 ? panel.el.getBoundingClientRect() : null;
      overlook.rightInset = box ? window.innerWidth - box.left : 0;
      keepClear();
      const task = !firstTask.hidden ? firstTask.getBoundingClientRect() : null;
      onTheMap = task ? [...labels.keepOut, { x0: task.left - 6, y0: task.top - 6, x1: task.right + 6, y1: task.bottom + 6 }] : labels.keepOut;
    }
    // The buildings' tags follow the work inside them.
    if (isOverhead && labelsForMap && (tagTick -= dt) <= 0) { tagTick = .7; refreshCityLabels(); }
    if (isOverhead && labelsForMap) labels.set('you', youAt.copy(player.position).setY(player.position.y + 3), 'You', { cls: 'you', maxDist: 1e6, rank: 9 });
    else labels.remove('you');
    home.update(dt, player.position, !interior && !generic && !busy ? { interactions, labels, enter: enterHome } : null);
    setNpcFocus(player.position);
    team.update(dt);
    interactions.update(player.position, player.facing, !panelOpen() && !busy && !isOverhead && !floors);
    if (isOverhead) { labels.brief = !overlook.telling; labels.maxVisible = overlook.high ? overlook.room : 40; } else labels.brief = false;
    // (A building that is opened up lies over all of it: see `under`.)
    const covered = !!floors && performance.now() - floors.since > 500 && floors.size === windowSize();
    labels.adrift = isOverhead && overlook.swaying;
    labels.hold = isOverhead && (overlook.arriving || !!floors);
    if (!covered) labels.update(engine.camera);
    ambience.update(dt, interior ? Infinity : air.nearest(player.position), dayNight.night);
    if (drawing && !covered && (!holdRender || (window as unknown as { __owRender?: boolean }).__owRender)) { engine.render(); if (floors) floors.size = windowSize(); }
    if (engine.drawn === WHOLE) loading.drawn();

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
      if (!isOverhead) earthMini.zoom = THREE.MathUtils.clamp(16.6 - Math.log2(1 + Math.max(0, player.agl) / 60) - player.speed / 40, 10.5, 16.6);
      if ((marksTick -= dt) <= 0) { marksTick = .1; marks = markers(); }
      if (isOverhead) {
        // (From above it is the map of what you look at, with the arrow where your own person stands: the same way up, and as far as you are.)
        const over = earth.frame.toGeo(overlook.center.x, overlook.center.z), up = engine.camera.matrixWorld.elements;
        earthMini.zoom = THREE.MathUtils.clamp(16.9 - Math.log2(1 + overlook.distance / 150), 9.5, 16.6);
        earthMini.draw(over.lat, over.lon, ((Math.atan2(up[4], -up[6]) * 180) / Math.PI + 360) % 360, marks, waypoint, { ...g, heading });
      } else earthMini.draw(g.lat, g.lon, heading, marks, waypoint);
    }
    hudTimer -= dt;
    if (hudTimer < 0) {
      hudTimer = 0.1;
      const area = earth.area(anchor.x, anchor.z), seen = interior || generic || photo.active ? null : earth.lookingAt();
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
        waypoint,
        surface: player.mode === 'swim' ? 'swimming' : player.agl > 3 ? 'in the air' : '',
        weather: dayNight.weather.summary(dayNight.hour),
        looking: seen?.site ? { title: nameOf(seen.site.repo), sub: seen.sub } : seen,
      });
      if (!cityMapOpen() && !photo.active) hud.setMode(interior ? 'walk' : player.vehicle !== 'foot' ? player.vehicle : player.flying ? 'fly' : 'walk');
      earthMini.setVisible(!interior && !generic);
      const veh = player.vehicleObj;
      const kind = interior || generic || photo.active ? null : player.vehicle === 'shuttle' ? 'shuttle' : player.vehicle === 'plane' ? 'plane' : player.wingsuit ? 'wingsuit' : player.flying && player.agl > 3 ? 'rockets' : null;
      flightHud.update({
        kind, speed: veh ? veh.speed : Math.hypot(player.vel.x, player.vel.y, player.vel.z),
        altitude: player.position.y + earth.e0, climb: veh ? veh.vy : player.vel.y,
        throttle: player.throttle, burst: input.down('ShiftLeft') || input.down('ShiftRight'), burning: input.down('Space') || robot.rockets > 0.3,
        g: veh && 'g' in veh ? (veh as { g: number }).g : undefined,
        autopilot: autopilot.active ? { scale: autopilot.scale, limited: autopilot.limited, name: autopilot.target!.name, distance: autopilot.distance, eta: autopilot.eta() } : null,
      });
      const n = underWay();
      agentEl.classList.toggle('hidden', n === 0);
      tell(agentEl, `⚙ ${n} agent${n === 1 ? '' : 's'} working`);
      lookEl.classList.toggle('hidden', input.locked || panelOpen());
    }
  }
  say('Turning on the lights…');
  // Once around without a picture: whoever is at work, their cars and the headquarters are in the city then, and their shaders are made with all the others.
  syncResidents();
  try { loop(performance.now()); } catch (e) { console.warn('The first round did not go well', e); }
  drawing = true;
  await engine.warm();
  // The renderer's loop (not requestAnimationFrame) keeps running inside a VR session.
  engine.renderer.setAnimationLoop(loop);
  activityTimer = setTimeout(refreshLocalIde, 1800);

  // ---- Where you left off: saved every few seconds and on the way out; resumed when the landing asks ----
  const atHomeInside = () => !!generic && generic.hit.fp.key === home.hit()?.fp.key;
  const snapshot = () => {
    if (busy) return;
    const hq = interior && lastDoor ? lastDoor : null;
    const anchor = hq ? hq.door : generic ? generic.hit.point : player.position;
    const g = earth.frame.toGeo(anchor.x, anchor.z), area = earth.area(anchor.x, anchor.z);
    // HQ floors are FH apart (see interior.ts): lobby 0, work floor 1, Agent Lab 2, boardroom 3.
    const floor = interior ? Math.max(0, Math.min(3, Math.round(player.position.y / ((interior.repo.tier === 'landmark' ? 5 : 4.2) + 2.6)))) : 0;
    const inside: SavedSession['inside'] = hq ? { kind: 'hq', repo: hq.repo.name, floor } : atHomeInside() ? { kind: 'home' } : null;
    const outside = [area.place, area.sub].filter(Boolean).join(', ');
    saveSession({
      start: where,
      lat: g.lat, lon: g.lon,
      agl: interior || generic ? 0 : Math.max(0, player.agl),
      facing: generic && !inside ? Math.atan2(generic.hit.out.x, generic.hit.out.z) : player.facing,
      inside,
      hour: dayNight.hour,
      street: !overlook.active || !!interior || !!generic,
      label: hq ? `Inside ${hq.repo.name} HQ${floor ? `, floor ${floor + 1}` : ''}` : inside?.kind === 'home' ? `Home, ${HOME.address}` : outside || place.title,
    });
  };

  /** Back to where you were. False when you are not there: the place is gone, or a part of the way could not be done. */
  async function resumeSession(s: SavedSession): Promise<boolean> {
    let there = true;
    const here = earth.frame.toGeo(player.position.x, player.position.z);
    if (haversine(here, s) > 30) there = await dropAt(s.lat, s.lon, s.inside && projects.hidden ? 'where you were' : s.label);
    player.facing = player.yaw = s.facing;
    if (there && !s.inside && s.agl > 4) { player.position.y += s.agl; player.mode = 'air'; player.vel.set(0, 0, 0); }
    if (prefs.clock === 'city') dayNight.hour = s.hour;
    // Inside, being in that room is what counts, not how the way to its door went.
    if (s.inside?.kind === 'hq') {
      const site = siteByRepo.get(s.inside.repo);
      if (site && sitesHere()) await enterBuilding(site.repo);
      there = !!site && interior?.repo.name === site.repo.name;
      if (there && s.inside.floor) interior?.debugFloor?.(s.inside.floor);
    } else if (s.inside?.kind === 'home') {
      await goHome();
      await enterHome();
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
    return a.go(go, () => loading.ask(() => `${what()} Did Not Open`, 'The rest of the city is ready.'));
  };
  // ---- The start screen: the city is drawn behind it, and waits until you go in ----
  if (lobby) {
    nowBar.dawn();
    overlook.front((offices.headquarters() ?? place.sites.find((s) => !s.repo.showcase))?.center ?? player.position);
    if (!holdRender) await engine.settled();
    loading.done();
    await lobby.ready(() => ({ working: workingNow(), needs: attention(), studio: ops.here, hidden: projects.hidden }));
    outside = false;
    input.setEnabled(!panelOpen());
    loading.entered();
    showcased();
  }
  const resume = takeResume(), viewQ = link.get('view');
  /** The city opens as a map of all your work, with you in the middle; the street is one click down. (?view=street|map overrides the setting.) */
  const onMap = () => viewQ === 'map' || viewQ !== 'street' && prefs.startView !== 'street';
  // From the start screen down into the street, or to where you were: another view, which is drawn behind the loading screen.
  const down = !!lobby && (!!resume || !onMap());
  if (down) { engine.leave(); overlook.close(); loading.show(where, tryAgain(resume ? comeBack : () => jumpTo(where))); }
  let resumed = false;
  if (resume) {
    say('Going back to where you were…');
    const away = Math.round((Date.now() - resume.savedAt) / 3600_000);
    resumed = await arrive(() => 'Your Last Place', (outcome, leaving) => track('session_resumed', { inside: resume.inside?.kind ?? 'outside', hoursAway: away, outcome }, leaving), () => resumeSession(resume));
  }
  // A link straight into a project: ?repo=<name> walks you into its building, &room=boardroom to its boardroom
  // (what the /boardroom Claude command opens). Anything else on such a link, like the &ask=… of earlier versions, does nothing.
  const linkRepo = link.get('repo')?.toLowerCase();
  let linked = false;
  if (linkRepo && !resume) {
    // On the web demo the public projects are the ones with buildings; anywhere else a link is for your own.
    const r = (DEMO ? place.sites.map((x) => x.repo) : repos).find((x) => x.name.toLowerCase() === linkRepo || x.fullName.toLowerCase() === linkRepo);
    // While private projects are hidden the link may be to one of those: then it is not said which it was.
    if (!r) workToast(DEMO ? `No building for <b>${esc(linkRepo)}</b> in this city.` : projects.hidden ? 'There is no building for that link. Private projects are hidden.' : `No building for <b>${esc(linkRepo)}</b>. It has to be one of your own GitHub repos.`, 8000);
    else {
      const s = siteByRepo.get(r.name);
      say(`Opening ${r.name}…`, r.isPrivate);
      const from = player.position.clone(), facing = player.facing;
      linked = await arrive(() => (revoked(r) ? 'That Project' : r.name), (outcome, leaving) => track('link_opened', { repo: r.name, room: link.get('room') ?? 'lobby', outcome }, leaving),
        async () => { await (s ? teleportInside(s) : enterBuilding(r)); return interior?.repo.name === r.name; });
      // The way there ended at its door: without it, the visit starts where every visit does.
      if (!linked && !interior && !generic && sitesHere()) player.setWorld(player.world, from, facing);
      if (linked && link.get('room') === 'boardroom') (interior as { toBoardroom?(): void } | null)?.toBoardroom?.();
    }
  }
  // (Not the map when you were brought straight into a building, or back to where you were.)
  if (!interior && !generic && !linked && onMap() && (!resumed || viewQ === 'map')) { if (overlook.active) showMap(); else await toggleCityView(); }
  // The city is shown once it has been drawn: its first frames are the slow ones. (Behind the start screen it has been.)
  const arrived = arrival as Arrival | null;
  if (down) say('Turning on the street lights…');
  if (!holdRender && (!lobby || down)) await engine.settled().catch((e) => { arrived?.end('failed'); throw e; });
  arrived?.end('opened');
  if (resume && resumed) toast(`Welcome back. You're where you left off: <b>${esc(resume.label)}</b>.`, 6000);
  loading.done();
  // From here on it is kept where you are. (Not before you have arrived: until then the last visit is the one to go on with.)
  if (!DEMO) {
    goneIn();
    setInterval(snapshot, 4000);
    window.addEventListener('pagehide', snapshot);
  }
  // (The list itself, also for somebody new: what is shown to them first can wait until the operator is asked for.)
  // Once a day, when something happened while you were away: a gentle nudge toward the briefing.
  const showDailyBriefing = () => {
    if (overlook.active) { setTimeout(showDailyBriefing, 3500); return; }
    void maybePromptBriefing(briefingHooks);
  };
  setTimeout(showDailyBriefing, resumed ? 2500 : 9000);
}

function tierWord(r: Repo) {
  if (r.localideProject) return DEMO ? 'Sample project' : r.localideProject.startsWith('folder:') ? 'Project folder' : 'Local IDE project';
  if (r.chatProject) return r.chatProject === 'general' ? 'Control room' : 'Project office';
  if (r.business) return 'Business';
  if (r.showcase) return 'Public project';
  return { landmark: 'Skyscraper HQ', tower: 'Tower', midrise: 'Office building', small: 'Storefront studio' }[r.tier];
}
