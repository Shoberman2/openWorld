import {shoot} from './base.mjs';
import {save} from './stage.mjs';
process.env.HOME_SHOT='1';
const scouting=!!process.env.SCOUT,w=scouting?768:1920;
await shoot(w,w*9/16,1,async p=>{
 const ev=(f,arg)=>p.evaluate(f,arg);
 await p.waitForFunction(()=>__ow.residents.snapshot.length);
 console.log(await ev(()=>{
   const ow=__ow;ow.dayNight.hour=7.4;
   let r=[...ow.residents.residents.values()][0];r.rest=10000;
   ow.dock.close();
   ow.residents.enterHome(r.home);
   return [r.home.name,r.home.door.toArray(),r.home.approach.toArray(),r.phase,r.work.model];
 }));
 await p.waitForFunction(()=>__ow.generic?.it?.occupantSpots()?.length,null,{timeout:12500});
 await p.waitForTimeout(850);
 console.log(await ev(()=>{
   stage.freeze();
   const ow=__ow,T=ow.THREE;
   const scene=ow.generic.it.scene;
   const old=scene.children.find(x=>x.name==='bot');
   const a=old.position.clone(), yaw=new T.Euler().setFromQuaternion(old.quaternion,'YXZ').y;
   const r=[...ow.residents.residents.values()][0];
   const bot=ow.makeBot({name:r.work.name,seed:9,accent:r.accent});
   scene.add(bot.root);old.visible=false;
   const forward=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
   const hip=a.clone().addScaledVector(forward,-.56);
   const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
   window.sleepFrame=(i,angle,draw)=>{
     // Match the in-game bed pose and pivot around the hips as the prompt arrives.
     const wake=ease((i-62)/25),tilt=-Math.PI/2+1.46*wake;
     const u=ease(i/100);
     bot.asleep=i<54;bot.seated=i>=62;bot.signal=i<52?'off':'prompt';bot.reading=i>=80;
     bot.root.rotation.set(tilt,yaw,0,'YXZ');
     const hips=bot.root.children.find(x=>x.isGroup);
     bot.update(1/24);
     const localHip=hips?.position?.y??.56;
     bot.root.position.copy(hip).addScaledVector(forward,-Math.sin(tilt)*localHip);
     bot.root.position.y-=Math.cos(tilt)*localHip;
     const target=hip.clone().addScaledVector(forward,-.31+.32*wake);
     stage.frame(!draw?false:(game,c)=>stage.point(c,target,yaw+angle-.32*u,2.73-.65*u,1.64-.75*u,.12+.28*wake,44));
     return draw?stage.still():null
   };
   return [a.toArray(),yaw,old.rotation.toArray(),bot.root.children.map(x=>[x.type,x.position.toArray()]),ow.generic.it.title]
 }));
 await p.waitForTimeout(140);
 const angle=Number(process.env.ANGLE??1.25);
 if(scouting){
   for(let i=0;i<100;i++){
    if([0,50,76,96].includes(i))for(let j=0;j<8;j++)save('review/bed'+i+'a'+j,await ev(([i,j])=>sleepFrame(i,j*Math.PI/4,true),[i,j]));
    else await ev(i=>sleepFrame(i,0,false),i);
   }
 }else for(let i=0;i<102;i++)save('rushes/home'+i,await ev(([i,a])=>sleepFrame(i,a,true),[i,angle]));
})
