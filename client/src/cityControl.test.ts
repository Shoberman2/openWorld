import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkClock } from './workClock.ts';
import { WeatherState } from './weather.ts';
import { taskBubble } from './city/taskBubble.ts';
import { dimensions, supported } from './earth/build/buildingData.ts';
import { vectorTile } from './earth/vectorTile.ts';
import { workspace } from './chat/workspace.ts';
import type { ChatThreadInfo } from '../../shared/types.ts';

test('a busy city lightens gradually and holds through short queue gaps', () => {
  const clock = new WorkClock();
  const one = clock.update(19, 1, 1, .1);
  const four = clock.update(19, 4, 2, .1);
  assert.ok(four < one && one < 19 && four > 18.8);
  assert.ok(clock.update(19, 0, 10, .1) < 19);
  assert.ok(clock.update(19, 0, 18, .1) > 19);
});

test('pins span projects, recent and working sorts differ, Chairman stays separate', () => {
  const projects = ['beta','alpha'].map(id => ({ id, name: id, dir: null }));
  const threads = ['first','second','chair'].map((id,i)=>({id, title:id, projectId:i?'alpha':'beta', status:i?'idle':'running', updatedAt:String(i)} as ChatThreadInfo));
  const get = (order: 'name'|'working'|'recent') => workspace(projects, threads, 'chair', new Set(threads.map(t=>t.id)), order);
  assert.deepEqual(get('recent').pinned.map(t=>t.id), ['second','first']);
  assert.deepEqual(get('working').groups.map(g=>g.project.id), ['beta','alpha']);
  assert.deepEqual(get('name').groups.map(g=>g.project.id), ['alpha','beta']);
  assert.equal(get('recent').groups[0].chats.length, 1);
});

test('past chats are available across projects even when unpinned, including former Chairman chats', () => {
  const projects = [{ id: 'general', name: 'General', dir: null }];
  const threads = ['old', 'current', 'other'].map((id, i) => ({
    id, title: 'Same title', projectId: i === 2 ? 'elsewhere' : 'general', updatedAt: String(i),
  } as ChatThreadInfo));
  const view = workspace(projects, threads, 'current', new Set(), 'recent');
  assert.deepEqual(view.history.map(t => t.id), ['other', 'old']);
  assert.equal(view.pinned.length, 0);
  assert.equal(threads[0].id, 'old');
});

test('map task stays short and only the first sentence is shown', () => {
  assert.equal(taskBubble('Fix signup. Next step'), 'I’m fixing signup.');
  assert.ok(taskBubble('long '.repeat(100)).length < 80);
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
