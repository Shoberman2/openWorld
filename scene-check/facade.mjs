import {shoot} from './base.mjs'
import {save} from './stage.mjs'
process.env.TIER='low'
process.env.ON_ROUTE='1';
await shoot(3200,1800,1,async p=>{
 await p.evaluate(()=>stage.freeze());await p.waitForTimeout(400);
 await p.evaluate(()=>{stage.map(200,0,.7,20,100);stage.frame();document.querySelector('[data-act=sample][data-sid=fix]').click()});
 await p.waitForTimeout(350);
 console.log(await p.evaluate(()=>{
  for(let n=0;n<7&&!stage.info();n++)stage.frame(false);
  for(let n=0;n<6000;n++){
   const a=__ow.residents.snapshot[0];
   if(['At work','Waiting for input','Sleeping'].includes(a.phase))break;
   stage.map(50,.4,.6,a.position.x,a.position.z);stage.frame(false,50)
  }
  const a=__ow.residents.snapshot[0].site.top;
  window.front=i=>{
   const u=Math.max(0,i)/59;
   __ow.dayNight.hour=16.1;
   stage.map(140,-2.6,.6,a.x,a.z);
   stage.frame((ow,c)=>stage.point(c,a,Math.PI+.22-.28*u,65-14*u,22-u*15,-9.75,31));
   return stage.still()
  }
  return stage.info()
 }));
 for(let i=-1;i<50;i++){
   const jpeg=await p.evaluate(i=>front(i),i);
   if(i>=2)save('rushes/tower'+i,jpeg)
 }
})
