// Session-local casting for the scripted film. The shipped public catalog is unchanged.
export const nova='91bf0617-e16d-48a1-8862-6b0cac303d00';
export async function cast(p){
 await p.route('**/assets/index-*.js',async route=>{
   const res=await route.fetch();
   const raw=await res.text();
   const catalog=raw.match(/\{id:`codex:`,engine:`codex`,model:``,label:`Codex`,group:`ChatGPT`,agent:!0,settings:\[.*?\]\},\{id:`grok:`/);
   if(!catalog) throw Error('Unexpected demo catalog');
   const tag=catalog[0].split('},{id:`grok:`')[0]+'}';
   const astra=tag.replace('codex:', 'codex:gpt-6.3-astra').replace('model:``','model:`gpt-6.3-astra`').replace('label:`Codex`','label:`GPT-6.3-Astra`');
   // Keep the demo task in progress at real frame rates as well as during offline stepping.
   const timed=process.env.ON_ROUTE ? raw.replace('e.timer=window.setTimeout(i,a.ms)', 'e.timer=window.setTimeout(i,7200000)') : raw;
   if(process.env.ON_ROUTE && timed===raw)throw Error('Unexpected demo timer');
   const body=timed.replace(/id:\w+\(\),title:`New chat`,projectId:/,'id:(window.castID||crypto.randomUUID)(),title:`New chat`,projectId:').replace('[{id:`claude:sonnet`,engine:', '['+astra+',{id:`claude:sonnet`,engine:').replaceAll('model:`claude:sonnet`,mode:', 'model:`codex:gpt-6.3-astra`,mode:');
   if(!body.includes('label:`GPT-6.3-Astra`')||!body.includes('to:`harbor`,model:`codex:gpt-6.3-astra`')) throw Error('Model not found');
   await route.fulfill({response:res,body});
 });
 await p.addInitScript(({nova,sleep})=>{
   if(location.hostname!=='openworld-phi.vercel.app')return;
   const rand=crypto.randomUUID.bind(crypto);
   let next=true;
   window.castID=()=>{if(!sleep&&next){next=false;return nova}return rand()};
   if(sleep){
     const now=new Date(Date.now()-48*60*1000).toISOString();
     const t={id:nova,title:'Fix the date bug in the signup form',projectId:'harbor',agent:'Nova',model:'codex:gpt-6.3-astra',access:'edit',mode:'work',options:{},queue:[],status:'idle',lastAction:null,createdAt:now,updatedAt:now,startedAt:now,finishedAt:now,unread:false,preview:'',messages:[]};
     sessionStorage.setItem('ow.demo.chat.v1',JSON.stringify({threads:[t],projects:[{id:'harbor',name:'Harbor App',dir:'/Users/you/code/harbor-app'},{id:'launch',name:'Launch Site',dir:'/Users/you/code/launch-site'}]}));
   }
 },{nova,sleep:!!process.env.HOME_SHOT});
}
