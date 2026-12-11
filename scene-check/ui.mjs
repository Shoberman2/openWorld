import {shoot} from './base.mjs';
const W=1696,H=954;
await shoot(W,H,1.5,async p=>{
 const snap=async(name)=>{
  await p.screenshot({timeout:120000,path:'rushes/'+name+'.png'});
  console.log(name,await p.evaluate(()=>[document.querySelector('.ow-chat').getBoundingClientRect().toJSON(),document.querySelector('.owc-msg.bot')?.innerText]));
 };
 const pause=ms=>p.waitForTimeout(ms);
 await p.evaluate(()=>{__ow.dayNight.hour=8.1;__ow.overlook.idle=0;__ow.overlook.quiet=0;});
 await pause(500);
 // Hold the canvas during the UI take. CSS and the scripted response run on the normal clock.
 await p.evaluate(()=>{ __ow.engine.render=()=>{} });
 await pause(3500);
 await snap('ask');
 const opt=p.locator('[data-act=sample][data-sid=fix]');
 console.log('sample bounds',await opt.boundingBox());
 await opt.hover();await pause(240);
 await snap('choice');
 await opt.click();
 await p.mouse.move(W-20,H/2);
 await pause(850);
 await snap('sent');
 await p.waitForFunction(()=>!!document.querySelector('.owc-step'),null,{timeout:25000});
 await pause(400);
 await snap('thinking');
 await p.waitForFunction(()=>document.querySelector('.owc-tools')?.dataset.state==='idle'&&document.querySelector('.owc-msg.bot')&&!document.querySelector('.owc-live'),null,{timeout:40000});
 await pause(760);
 await snap('done');
 await p.locator('[data-act=home]').first().click();await pause(400);
 await p.locator('[data-act=sample][data-sid=status]').click();await pause(4300);
 await snap('summary');
})
