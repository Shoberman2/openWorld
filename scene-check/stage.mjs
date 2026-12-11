import fs from 'node:fs';
export function install(){
 const raf=requestAnimationFrame, now=performance.now.bind(performance);
 let active=false,time=0,held=[],cine=null;
 // Drive the public demo frame-by-frame, so the recorded motion never depends on screen refresh.
 window.requestAnimationFrame=fn=>raf(t=>active?held.push(fn):fn(t));
 window.stage={
  freeze(){
    if(active)return;
    active=true;time=performance.now();performance.now=()=>time;
    const {engine:e}=__ow;
    if(e.film)return;e.film=true;const render=e.render.bind(e);
    e.render=()=>{
      if(!active)return render();
      if(cine===false)return;
      if(cine) cine(__ow,e.camera);
      e.paced=true;
      render();
    }
  },
  thaw(){
    const diff=time-now();active=false;performance.now=()=>now()+diff;
    held.splice(0).forEach(f=>raf(f));
  },
  frame(camera,step=1000/24){
    cine=camera;time+=step;
    const callbacks=held.splice(0);
    const paused=window.requestAnimationFrame;
    window.requestAnimationFrame=fn=>held.push(fn);
    try{for(const fn of callbacks)fn(time)}finally{window.requestAnimationFrame=paused}
  },
  still(){return document.getElementById('game').toDataURL("image/jpeg",.977).split(',')[1]},
  info(){ const r=__ow.residents.snapshot[0];return r?[r.phase,...r.position.toArray(),r.heading,r.driving]:null },
  map(zoom,rot,tilt,x,z){
    const {overlook:o}=__ow;o.idle=o.quiet=0;o.azimuth=rot;o.incline=tilt;o.distance=o.zoom=zoom;
    o.goal.set(x,8,z);o.center.copy(o.goal)
  },
  point(cam,p,angle,dist,h,target,fov,lead=0){
    cam.fov=fov;cam.updateProjectionMatrix();
    cam.position.set(p.x+Math.sin(angle)*dist,p.y+h,p.z+Math.cos(angle)*dist);
    cam.lookAt(p.x+Math.cos(angle)*lead,p.y+target,p.z-Math.sin(angle)*lead);
    cam.updateMatrixWorld();
  }
 }
}
export const save=(key,data)=>{if(!data)throw Error('no frame');fs.writeFileSync(key+'.jpg',Buffer.from(data,'base64'))};
