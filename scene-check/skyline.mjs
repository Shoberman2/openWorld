import {shoot} from './base.mjs';
import {save} from './stage.mjs';
await shoot(1920,1080,1,async p=>{
 await p.evaluate(()=>stage.freeze());await p.waitForTimeout(450);
 await p.evaluate(()=>{
   window.air=(shot,i)=>{
     const {dayNight:d,overlook:o}=__ow;
     o.quiet=o.idle=0;
     const u=Math.max(i,0)/(shot==='dawn'?119:89);
     if(shot==='dawn'){
        d.hour=7.19+.46*u;
        stage.map(446-u*207,-1.05+.42*u,.51+.18*u,4+u*23,69+u*50);
     }else{
        d.hour=16.05+2.3*u;
        stage.map(210+175*u,.27+.39*u,.49-.14*u,28,124);
     }
     stage.frame();return stage.still();
   }
 });
 for(const key of ['dawn','evening']){
   for(let n=-3;n<90;n++){
     const still=await p.evaluate(([name,n])=>air(name,n),[key,n]);
     if(n>=0)save('rushes/'+key+n,still);
     if(n%10===0)console.log(new Date(),key,n,still.length);
   }
 }
});
