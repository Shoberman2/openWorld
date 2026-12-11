// The only scene source is Default City on the deployed public web demo.
import {shoot} from './base.mjs';
import {save} from './stage.mjs';
import fs from 'node:fs';
const select=process.argv[2]||'all', scout=!!process.env.SCOUT, W=scout?800:process.env.TIER==="low"?3200:1920;
const root=scout?'review':'rushes';
const include=s=>select==='all'||select.split(',').includes(s);
await shoot(W,W*9/16,1,async p=>{
 const ev=(f,args)=>p.evaluate(f,args), sleep=t=>p.waitForTimeout(t);
 const freeze=async()=>{await ev(()=>stage.freeze());await sleep(190)};
 await freeze();
 // Run the demo clock with the cast and camera choreography below. Lens and dolly are applied before drawing.
 await ev(()=>{
  window.take=(name,u,i,draw)=>{
    const {residents,overlook:o,dayNight:d,engine:e}=__ow;
    o.quiet=o.idle=0;
    const r=residents.snapshot[0],point=stage.point;
    let shot=null;
    if(name==='dawn'){
     d.hour=7.19+.46*u;
     stage.map(446-u*207,-1.05+.42*u,.51+.18*u,4+u*23,69+u*50);
    } else if(name==='evening'){
     d.hour=16.05+2.3*u;
     stage.map(210+175*u,.27+.39*u,.49-.14*u,28,124);
    } else if(name==='chair'){
     shot=(ow,c)=>{
      const a=ow.generic.it.occupantSpots()[0];
      point(c,a.position,.16-.21*u,4.79-.93*u,1.62-.25*u,1.00,37);
     }
    } else if(name==='office'||name==='keys'){
     shot=(ow,c)=>{
      const bot=ow.generic.it.scene.children.find(c=>c.name==='bot');
      point(c,bot.position,bot.rotation.y-1.48+.62*u,1.92-.6*u,1.03-.44*u,.39,42,.14);
     }
    } else if(name==='tower'||name==='lights'){
     const a=r.site.top;
     d.hour=name==='tower'?16.1:16.9;
     stage.map(140,-2.6,.6,a.x,a.z);
     shot=(ow,c)=>point(c,a,Math.PI+.22-.28*u,65-14*u,22-u*15,-9.75,31);
    } else if(r){
     d.hour=10.75;
     const a=r.position;
     stage.map(33,.66,.71,a.x,a.z);
     const actor=[...residents.residents.values()][0];
     if(name==='exit'){
      actor.timer=2.22;actor.bot.reading=false;
      shot=(ow,c)=>{
        const p=actor.bot.root.position.copy(r.home.door).lerp(r.home.approach,.08+.92*u);
        actor.bot.speed=r.home.door.distanceTo(r.home.approach)*.92*24/44;
        actor.bot.update(1/24);
        point(c,p,doorHeading+.22+.39*u,5.15-1.4*u,1.55-.54*u,.85,34);
      }
     }
     if(name==='group'){
       const h=streetHeading;
       if(!window.crew){
        window.crew=[1,2].map((j)=>{
          const b=__ow.makeBot({accent:actor.accent,name:'Astra',seed:j*27});
          residents.group.add(b.root);b.carry=true;b.hurry=true;b.signal='work';
          for(let k=0;k<30+j*5;k++)b.update(1/24);
          return b;
        });
       }
       crew.forEach((b,j)=>{
         const gap=(j+1)*1.82+u*(j?-.16:.25),side=j?.54:-.54;
         b.root.position.copy(a);
         b.root.position.x+=Math.cos(h)*side-Math.sin(h)*gap;
         b.root.position.z-=Math.sin(h)*side+Math.cos(h)*gap;
         b.root.scale.copy(actor.bot.root.scale);b.root.rotation.y=h;b.speed=actor.speed;
         b.update(1/24)
       });
       shot=(ow,c)=>{const target=a.clone();target.x-=Math.sin(h)*1.8;target.z-=Math.cos(h)*1.8;
       point(c,target,h+.68+.54*u,6.1+1.35*u,3.18+1.7*u,.8,33)};
     }
     if(name==='arrival'){
       const front=r.site.doorOut;
       shot=(ow,c)=>point(c,a,Math.atan2(front.x,front.z)-.31+.24*u,5.5+2*u,2.3+1.2*u,1.3,41);
     }
     if(name==='prompt')shot=(ow,c)=>point(c,a,window.doorHeading-.41+.61*u,3.65-.74*u,1.21-.25*u,.79,33);
     if(name==='walk')shot=(ow,c)=>point(c,a,window.doorHeading+.64+.63*u,3.3+.54*u,1.02-.42*u,.84,32,.14);
     if(name==='track')shot=(ow,c)=>point(c,a,window.streetHeading+.55+.82*u,3.7+.82*u,.94-.22*u,.84,32,.16);
     if(name==='pass')shot=(ow,c)=>point(c,a,window.streetHeading+2.74+.49*u,4.44+3*u,2.15+2.8*u,1.2,32);
    }
    stage.frame(draw?shot:false);
    return [draw?stage.still():null,stage.info()];
  };
 });
 const span=async(name,n,pre=0)=>{
  let state;
  for(let i=-pre;i<n;i++){
    const draw=!scout||i===0||i===n-1||i%10===0||i<0;
    let [jpeg,info]=await ev(([key,i,n,draw])=>take(key,Math.max(i,0)/(n-1),i,draw),[name,i,n,draw]);
    state=info;
    if(i>=0&&draw)save(root+'/'+name+i,jpeg);
    if(i==0||i==n-1||name==="lights"&&i%10===0)console.log(name,i,JSON.stringify(state),await ev(()=>__ow.lights.level("Harbor App")));
  }
 };
 if(include('dawn'))await span('dawn',120,6);
 if(include('street')||include('pickup')){
  await ev(()=>{stage.map(200,0,.7,20,100);stage.frame();document.querySelector('[data-act=sample][data-sid=fix]').click()});
  await sleep(200);
  console.log('agent',await ev(()=>{for(let k=0;k<6&&!stage.info();k++)stage.frame(false);
   const r=__ow.residents.snapshot[0];window.doorHeading=r.heading;
   return [stage.info(),r.id,Array.from(__ow.residents.residents.values())[0].trip.map(a=>[a.mode,a.points.length])]}));
  if(include('street')){
  console.log('door',await ev(()=>{let r=__ow.residents.snapshot[0];return [r.home.door.toArray(),r.home.approach.toArray(),r.site.door.toArray(),r.site.doorOut.toArray(),r.model]}));
  await span('exit',45);
  await ev(()=>{const actor=[...__ow.residents.residents.values()][0];actor.bot.reading=true;actor.timer=2.08});
  await span('prompt',45,3);
  console.log('start',await ev(()=>{for(let k=0;k<80&&stage.info()[0]==='Getting a prompt';k++)stage.frame(false);return stage.info()}));
  await span('walk',36,0);
  const straight=await ev(()=>{for(let k=0;k<2200;k++){
    const r=Array.from(__ow.residents.residents.values())[0];let t=r.trip[r.leg]?.points[r.point];
    if(t&&k>138&&r.trip[r.leg].points.slice(r.point).some(b=>b.distanceTo(r.position)>11&&Math.sin(Math.atan2(b.x-r.position.x,b.z-r.position.z)-r.heading)**2<.003&&b.distanceTo(r.position)<43)&&r.speed>1.95&&r.phase==='Walking to work'&&Math.abs(Math.sin(Math.atan2(t.x-r.position.x,t.z-r.position.z)-r.heading))<.04){window.streetHeading=r.heading;return stage.info()}
    stage.frame(false)
   }});
  console.log('street',straight);
  if(straight){await span('track',54,3);await span('group',45);await ev(()=>window.crew.forEach(b=>b.root.removeFromParent()));await span('pass',35)}
  }
  for(let i=0;i<42;i++){
   let info=await ev(()=>{const {residents:r}=__ow;for(let k=0;k<200;k++){
    const a=r.snapshot[0];if(['At work','Waiting for input','Sleeping'].includes(a.phase)||a.position.distanceTo(a.site.door)<5.4)break;
    stage.map(50,.4,.6,a.position.x,a.position.z);
    stage.frame(false,50)
   }return stage.info()});
   console.log('path',i,info[0],info[1],info[3]);
   if(await ev(()=>{let a=__ow.residents.snapshot[0];return a.position.distanceTo(a.site.door)<5.4})){
     await span('arrival',52);
     await ev(()=>{for(let k=0;k<160&&!['At work','Waiting for input','Sleeping'].includes(stage.info()[0]);k++)stage.frame(false)});break;
   }
   if(['At work','Waiting for input','Sleeping'].includes(info[0]))break;
  }
  if(process.env.TIER==='low')await span(process.env.TIER==='low'?'tower':'lights',60,1);
  if(process.env.TIER==='low')return;
  if(include('evening'))await span('evening',90,6);
  await ev(()=>{__ow.dayNight.hour=16.3;stage.frame()});
  await ev(()=>{stage.thaw();document.querySelector('.owc-head [data-act=more]').click()});
  await sleep(330);
  await ev(()=>document.querySelector('.owc-pop [data-act=watch]').click());
  await p.waitForFunction(()=>__ow.generic?.it.occupantSpots()?.length,null,{timeout:14000});
  await sleep(930);
  await freeze();
  console.log('office',await ev(()=>[__ow.generic.it.occupantSpots(),__ow.generic.it.scene.children.filter(c=>c.name==='bot').map(c=>[c.position.toArray(),c.rotation.y])]));
  await span('keys',60,4);
 }
 if(include('chair')){
  await ev(()=>{stage.thaw();void __ow.visitMaster()});
  await p.waitForFunction(()=>__ow.generic?.it.title?.includes('Boardroom'),null,{timeout:20000});await sleep(1050);
  await freeze();
  console.log('chair',await ev(()=>[__ow.generic.it.occupantSpots(),__ow.engine.camera.position.toArray()]));
  await span('chair',60,4);
 }
})
