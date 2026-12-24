import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkClock } from './workClock.ts';
import { WeatherState } from './weather.ts';
import { speech, taskBubble } from './city/taskBubble.ts';
import { dimensions, supported } from './earth/build/buildingData.ts';
import { vectorTile } from './earth/vectorTile.ts';

test('a busy city lightens gradually and holds through short queue gaps', () => {
  const clock = new WorkClock();
  const one = clock.update(19, 1, 1, .1);
  const four = clock.update(19, 4, 2, .1);
  assert.ok(four < one && one < 19 && four > 18.8);
  assert.ok(clock.update(19, 0, 10, .1) < 19);
  assert.ok(clock.update(19, 0, 18, .1) > 19);
});

test('a speech bubble says the project, the step and the app, and never a command', () => {
  const who = { id: 'sshcode:1', app: 'Claude Code', doing: 'Running TOKEN=hunter2 npm test', mood: 'work' as const, kind: 'claude', color: '#d97757' };
  const text = (html: string) => html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|');
  assert.equal(taskBubble(who), 'I’m running the tests.');
  assert.equal(text(speech(who, 'Shop')), '|Shop|I’m running the tests.|Claude Code|');
  assert.equal(text(speech({ ...who, doing: 'Editing cart.ts' }, 'Shop', 2)), '|Shop|+2|I’m editing the files.|Claude Code|');
  assert.equal(text(speech({ ...who, mood: 'ask' }, 'Shop')), '|Shop|I need your input.|Claude Code|');
  assert.equal(taskBubble({ mood: 'work', doing: null }), 'I’m working.');
});

test('on the way to work a known step is said before the way there', () => {
  const on = (doing: string | null, mood: 'work' | 'ask' = 'work') => taskBubble({ mood, doing, at: 'Driving to work' });
  assert.equal(on('Reading the files'), 'I’m reading the files.');
  assert.equal(on('Editing payroll.csv'), 'I’m editing the files.');
  for (const none of [null, '', 'Working', 'Asking you: hunter2']) assert.equal(on(none), 'I’m driving to work.', String(none));
  assert.equal(on('Reading the files', 'ask'), 'I need your input.');
});

test('no speech bubble gives away a password, an address or a folder, whatever its mood', () => {
  for (const project of ['Shop', '/Users/me/Hidden Client', 'TOKEN=hunter2'])
    for (const doing of ['Running TOKEN=hunter2 npm test', 'Reading /Users/me/Hidden Client/config.ts', 'Reading https://hidden.example.com/file?token=hunter2', 'Asking you: hunter2', 'Reading hidden.example.com', 'Reading hunter@hidden.example.com', 'Editing /srv/password hunter.txt', 'Editing payroll.csv', null])
      for (const mood of ['work', 'done', 'ask', 'error'] as const) {
        const said = speech({ id: 'sshcode:1', app: 'Codex', doing, mood, kind: 'openai', color: '#2f9a7c' }, project);
        assert.doesNotMatch(said, /hunter|hidden|users|token|payroll|git/i, `${project} / ${doing} / ${mood}`);
        assert.match(said, /task-copy">I(?:’m| )/);
      }
});

test('honor measured parts, levels and units and keep equipment off courtyards', () => {
  assert.equal(dimensions({render_height:2}).height,2);
  assert.equal(dimensions({render_height:0,'building:levels':'5'}).height,15);
  assert.equal(dimensions({height:'10 ft'}).height,3.048);
  assert.equal(dimensions({render_min_height:23}).height,23.5);
  const base=[0,0,20,0,20,20,0,20], court=[8,8,12,8,12,12,8,12];
  assert.equal(supported(base,[court],10,10,3,3),false);
  assert.equal(supported(base,[court],4,4,3,3),true);
});

test('a failed map response is retried while an intentional empty tile succeeds', async (t) => {
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:++calls===1?502:204}));
  assert.equal((await vectorTile('/tile')).extent,4096);
  assert.equal(calls,2);
});

test('older weather cannot overwrite a new location or a manual selection', async t => {
  const requests: ((r: Response)=>void)[] = [];
  t.mock.method(globalThis,'fetch',()=>new Promise<Response>(resolve=>requests.push(resolve)));
  const wx = new WeatherState();
  wx.setLocation(1,1); wx.setLocation(1.02,1); wx.setLocation(1.05,1);
  assert.equal(requests.length,2);
  const send = async(i:number, tempC:number) => {
    requests[i](Response.json({tempC,kind:'cloudy',windDir:0,windKmh:2,cloudCover:.75,precip:0}));
    await new Promise(resolve=>setImmediate(resolve));
  };
  await send(1,12); await send(0,28);
  assert.equal(wx.tempC,12);
  wx.setLocation(4,4); wx.setWeather('clear'); await send(2,6);
  assert.match(wx.summary(), /^Sunny/);
});
