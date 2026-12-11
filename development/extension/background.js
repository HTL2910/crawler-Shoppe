'use strict';
importScripts('policy.js','categories.js','sync-service.js','controller.js');
let sessionPromise;
const sessionId=()=>sessionPromise||(sessionPromise=(async()=>{const d=await chrome.storage.session.get('browserSession');if(d.browserSession)return d.browserSession;const id=crypto.randomUUID();await chrome.storage.session.set({browserSession:id});return id;})());

const syncService=SCSync.create();

const controller=SCController.create({
 read:async()=>(await chrome.storage.local.get('crawl')).crawl||null,
 write:async state=>chrome.storage.local.set({crawl:state}),
 sessionId,uuid:()=>crypto.randomUUID(),getTab:id=>chrome.tabs.get(id),
 navigate:(id,url)=>chrome.tabs.update(id,{url}),
 cancel:id=>chrome.tabs.sendMessage(id,{type:'SC_CANCEL'}).catch(()=>{}),
 onPageSaved:async(state,batch)=>{
  try{
   const taskId=batch?.syncTask?.id||'auto_'+Date.now();
   await syncService.pushBatch(taskId,{page:batch.page,keyword:batch.keyword,products:batch.rows});
   if(batch?.syncTask){
    await syncService.updateStatus(batch.syncTask.id,{status:'RUNNING',currentPage:batch.page,itemsCollectedSoFar:state.rows?.length||0,message:`Đã lưu trang ${batch.page}`});
   }
  }catch(e){console.warn('Sync batch error:',e.message);}
 },
 onTaskCompleted:async(state,summary)=>{
  if(!summary?.syncTask)return;
  try{
   await syncService.completeTask(summary.syncTask.id,{totalPages:summary.totalPages,totalItems:summary.totalItems});
  }catch(e){console.warn('Sync complete error:',e.message);}
 },
 onTaskFailed:async(state,fail)=>{
  if(!fail?.syncTask)return;
  try{
   await syncService.failTask(fail.syncTask.id,{reason:fail.reason,lastPage:fail.lastPage});
  }catch(e){console.warn('Sync fail error:',e.message);}
 }
});

function compact(r,type){
 if(!r.state)return r;const s=r.state,groups=SCCategories.groups(s);
 if(type==='EXPORT')return {...r,state:{...s,groups}};
 return {...r,state:{...s,count:groups.reduce((n,g)=>n+g.rows.length,0),currentCount:s.rows.length,preview:s.rows.slice(-4),rows:undefined,pagesDone:Object.keys(s.pages).length,pages:undefined,categories:groups.map(g=>({...g,count:g.rows.length,rows:undefined})),categoriesDone:groups.filter(g=>g.status==='completed').length}};
}

async function checkAndExecuteWorkerTask(){
 const cfg=await syncService.readConfig();
 if(!cfg.workerEnabled||!cfg.serverUrl)return {skipped:true,reason:'disabled'};
 const current=await controller.handle({type:'STATUS'});
 if(current?.state?.status==='running')return {skipped:true,reason:'busy'};

 let task=null;
 try{
  task=await syncService.fetchPendingTask();
 }catch(e){
  return {skipped:true,reason:'fetch_error',error:e.message};
 }
 if(!task||!task.keyword)return {skipped:true,reason:'no_task'};

 const tabs=await chrome.tabs.query({url:['https://shopee.vn/*','https://www.shopee.vn/*']});
 let targetTab=tabs[0];
 if(!targetTab){
  targetTab=await chrome.tabs.create({url:'https://shopee.vn',active:false});
  await new Promise(r=>setTimeout(r,2500));
 }

 await syncService.writeConfig({...cfg,currentTaskId:task.id});
 await syncService.updateStatus(task.id,{status:'RUNNING',message:`Bắt đầu cào từ khóa: ${task.keyword}`}).catch(()=>{});

 await controller.handle({
  type:'START',
  tabId:targetTab.id,
  categories:[task.keyword],
  replace:true,
  syncTask:task
 });
 return {started:true,task};
}

// Background alarm to poll tasks periodically (every 15s)
try{
 chrome.alarms.get('SC_WORKER_POLL',alarm=>{
  if(!alarm)chrome.alarms.create('SC_WORKER_POLL',{periodInMinutes:0.25});
 });
 chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name==='SC_WORKER_POLL')checkAndExecuteWorkerTask();
 });
}catch{}

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(message?.channel!=='SC')return;
 const content=!!sender.tab;
 if(content&&!['HELLO','PROGRESS','PAGE','ERROR'].includes(message.type)){respond({ok:false});return;}
 if(!content&&sender.id!==chrome.runtime.id){respond({ok:false});return;}

 if(message.type==='WORKER_CONFIG_GET'){
  syncService.readConfig().then(cfg=>respond({ok:true,config:cfg})).catch(e=>respond({ok:false,error:e.message}));
  return true;
 }
 if(message.type==='WORKER_CONFIG_SET'){
  syncService.writeConfig(message.config).then(cfg=>respond({ok:true,config:cfg})).catch(e=>respond({ok:false,error:e.message}));
  return true;
 }
 if(message.type==='WORKER_TEST'){
  syncService.testConnection(message).then(r=>respond(r)).catch(e=>respond({ok:false,error:e.message}));
  return true;
 }
 if(message.type==='WORKER_POLL_NOW'){
  checkAndExecuteWorkerTask().then(r=>respond({ok:true,...r})).catch(e=>respond({ok:false,error:e.message}));
  return true;
 }

 controller.handle(message,sender).then(r=>respond(compact(r,message.type)),e=>respond({ok:false,error:e.message}));
 return true;
});

chrome.tabs.onRemoved.addListener(tabId=>controller.handle({type:'TAB_CLOSED',tabId}));
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.url)controller.handle({type:'TAB_URL',tabId,url:change.url});});
