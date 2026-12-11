import {cast} from './astra.mjs';
import {install} from './stage.mjs';
import fs from 'node:fs';
const {chromium} = await import(process.env.PLAYWRIGHT || 'playwright-core');
export async function shoot(w,h,dpr,fn){
 const browser=await chromium.launch({channel:'chrome',headless:true,args:[...(process.env.CPU?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--use-angle=metal']),'--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars']});
 try {
 const p=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:dpr});
 p.setDefaultTimeout(90000);
 p.on('pageerror',e=>console.log('error',String(e).slice(0,120)));
 await cast(p);
 await p.addInitScript(install);
 if(w===1696)await p.addInitScript(()=>{
    if(location.hostname==='openworld-phi.vercel.app')localStorage.setItem('ow.chat.ui',JSON.stringify({pos:{r:523,t:59},size:{w:650,h:836},glass:'glass'}));
 });
 await p.goto('https://openworld-phi.vercel.app/?q='+(process.env.TIER||'high')+'&taa=0&look=toy',{waitUntil:'domcontentloaded',timeout:45000});
 await p.getByRole('button',{name:/Enter Default City|Start fresh in Default City/}).first().click({timeout:70000});
 await p.waitForFunction(()=>window.__ow!=null, null, {timeout:60000});
 await p.waitForTimeout(1600);
 console.log(await p.evaluate(()=>{const {engine:e,overlook:o,dayNight:d,place}=__ow;d.setWeather('clear');d.speed=0;d.hour=8.5;return {size:[game.width,game.height],o:[o.center.toArray(),o.zoom],sites:place.sites.filter(s=>s.repo.chatProject).map(s=>[s.repo.name,s.door.toArray(),s.doorOut.toArray()]),p:e.pinned,pr:e.renderer.getPixelRatio(),hour:d.hour}}));
 await p.waitForTimeout(1000);
 await fn(p);
 } finally{await browser.close()}
}
