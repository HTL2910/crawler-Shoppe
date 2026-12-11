(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SCSync=api;
})(globalThis,function(){
  'use strict';

  const DEFAULT_CONFIG={
    workerEnabled:true,
    serverUrl:'https://ynvgnoovxjwfatowgpnf.supabase.co',
    apiKey:'sb_publishable_0BCfuSYblcq0c_EbuJz3mg_j28ufSLH',
    pollIntervalSeconds:15,
    lastSync:null,
    lastError:null,
    currentTaskId:null
  };

  function normalizeUrl(url){
    if(!url||typeof url!=='string')return '';
    return url.trim().replace(/\/+$/,'');
  }

  function isSupabase(url){
    return /supabase\.(co|in|net)/i.test(url||'');
  }

  function create(deps={}){
    const fetchFn=deps.fetch||globalThis.fetch?.bind(globalThis);
    const now=deps.now||(()=>Date.now());
    const sleep=deps.sleep||(ms=>new Promise(r=>setTimeout(r,ms)));

    async function readConfig(){
      if(deps.readConfig)return deps.readConfig();
      if(typeof chrome!=='undefined'&&chrome.storage?.local){
        const data=await chrome.storage.local.get('sc_worker_config');
        const stored=data.sc_worker_config||{};
        return {
          ...DEFAULT_CONFIG,
          ...stored,
          workerEnabled: stored.workerEnabled !== undefined ? stored.workerEnabled : DEFAULT_CONFIG.workerEnabled,
          serverUrl: (stored.serverUrl && stored.serverUrl.trim()) ? stored.serverUrl.trim() : DEFAULT_CONFIG.serverUrl,
          apiKey: (stored.apiKey && stored.apiKey.trim()) ? stored.apiKey.trim() : DEFAULT_CONFIG.apiKey
        };
      }
      return {...DEFAULT_CONFIG};
    }

    async function writeConfig(cfg){
      const merged={...DEFAULT_CONFIG,...cfg};
      if(deps.writeConfig)return deps.writeConfig(merged);
      if(typeof chrome!=='undefined'&&chrome.storage?.local){
        await chrome.storage.local.set({sc_worker_config:merged});
      }
      return merged;
    }

    function buildHeaders(apiKey){
      const h={'Content-Type':'application/json'};
      if(apiKey&&apiKey.trim()){
        h['Authorization']='Bearer '+apiKey.trim();
        h['apikey']=apiKey.trim(); // Required for Supabase REST API
      }
      return h;
    }

    async function request(url,options={},retries=0,backoffMs=300){
      let lastErr=null;
      for(let attempt=0;attempt<=retries;attempt++){
        try{
          const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
          const timer=(ctrl&&typeof setTimeout==='function')?setTimeout(()=>ctrl.abort(),15000):null;
          const res=await fetchFn(url,{
            ...options,
            signal:ctrl?.signal
          });
          if(timer&&typeof clearTimeout==='function')clearTimeout(timer);
          if(!res.ok){
            const text=await res.text().catch(()=>'');
            let json=null;
            try{json=JSON.parse(text);}catch{}
            const msg=json?.message||json?.error||text||`HTTP ${res.status}`;
            const err=new Error(`Yêu cầu thất bại (${res.status}): ${msg}`);
            err.status=res.status;
            if(res.status>=500&&attempt<retries){
              await sleep(backoffMs*Math.pow(2,attempt));
              continue;
            }
            throw err;
          }
          const text=await res.text();
          return text?JSON.parse(text):{};
        }catch(e){
          lastErr=e;
          if(e.status&&e.status<500)throw e;
          if(attempt<retries){
            await sleep(backoffMs*Math.pow(2,attempt));
            continue;
          }
        }
      }
      throw lastErr||new Error('Lỗi kết nối mạng.');
    }

    async function testConnection(params={}){
      const base=normalizeUrl(params.serverUrl);
      if(!base)return {ok:false,error:'Vui lòng nhập Server API URL.'};
      if(!/^https?:\/\//i.test(base))return {ok:false,error:'Server API URL phải bắt đầu bằng http:// hoặc https://.'};
      try{
        if(isSupabase(base)){
          const url=`${base}/rest/v1/shopee_products?select=item_id&limit=1`;
          await request(url,{
            method:'GET',
            headers:buildHeaders(params.apiKey)
          },0);
          return {ok:true,message:'Kết nối Supabase (bảng shopee_products) thành công!'};
        }
        const url=`${base}/tasks/pending`;
        await request(url,{
          method:'GET',
          headers:buildHeaders(params.apiKey)
        },0);
        return {ok:true,message:'Kết nối máy chủ thành công!'};
      }catch(e){
        return {ok:false,error:e.message};
      }
    }

    async function fetchPendingTask(){
      const cfg=await readConfig();
      if(!cfg.workerEnabled)return null;
      const base=normalizeUrl(cfg.serverUrl);
      if(!base)return null;
      try{
        if(isSupabase(base)){
          const url=`${base}/rest/v1/crawl_tasks?status=eq.pending&order=created_at.asc&limit=1`;
          const res=await request(url,{
            method:'GET',
            headers:buildHeaders(cfg.apiKey)
          },1).catch(()=>null);
          await writeConfig({...cfg,lastSync:new Date(now()).toISOString(),lastError:null});
          if(Array.isArray(res)&&res.length>0){
            const t=res[0];
            await request(`${base}/rest/v1/crawl_tasks?id=eq.${encodeURIComponent(t.id)}`,{
              method:'PATCH',
              headers:buildHeaders(cfg.apiKey),
              body:JSON.stringify({status:'running',updated_at:new Date(now()).toISOString()})
            },1).catch(()=>{});
            return t;
          }
          return null;
        }

        const url=`${base}/tasks/pending`;
        const res=await request(url,{
          method:'GET',
          headers:buildHeaders(cfg.apiKey)
        },1);
        await writeConfig({...cfg,lastSync:new Date(now()).toISOString(),lastError:null});
        if(res?.has_task&&res.task){
          return res.task;
        }
        return null;
      }catch(e){
        await writeConfig({...cfg,lastSync:new Date(now()).toISOString(),lastError:e.message});
        throw e;
      }
    }

    async function updateStatus(taskId,statusData={}){
      const cfg=await readConfig();
      const base=normalizeUrl(cfg.serverUrl);
      if(!base||!taskId)return null;
      if(isSupabase(base))return null;
      const url=`${base}/tasks/${encodeURIComponent(taskId)}/status`;
      return request(url,{
        method:'POST',
        headers:buildHeaders(cfg.apiKey),
        body:JSON.stringify({
          status:statusData.status||'RUNNING',
          current_page:statusData.currentPage||statusData.current_page||1,
          total_pages_estimated:statusData.totalPagesEstimated||statusData.total_pages_estimated||null,
          items_collected_so_far:statusData.itemsCollectedSoFar||statusData.items_collected_so_far||0,
          message:statusData.message||''
        })
      },2);
    }

    async function pushBatch(taskId,batchData={}){
      const cfg=await readConfig();
      const base=normalizeUrl(cfg.serverUrl);
      if(!base)return null;

      if(isSupabase(base)){
        const url=`${base}/rest/v1/shopee_products?on_conflict=item_id,shop_id`;
        const rows=(batchData.products||[]).map(r=>({
          item_id:Number(r.item_id)||r.item_id,
          shop_id:Number(r.shop_id)||r.shop_id,
          name:r.name||'',
          price_vnd:r.price_vnd!=null?Number(r.price_vnd):null,
          price_min:r.price_min!=null?Number(r.price_min):null,
          price_max:r.price_max!=null?Number(r.price_max):null,
          price_text:r.price_text||null,
          sold_number:r.sold_number!=null?Number(r.sold_number):null,
          sold_text:r.sold_text||null,
          sold_kind:r.sold_kind||null,
          url:r.url||null,
          image_url:r.image_url||null,
          keyword:batchData.keyword||null
        }));
        return request(url,{
          method:'POST',
          headers:{
            ...buildHeaders(cfg.apiKey),
            'Prefer':'resolution=merge-duplicates'
          },
          body:JSON.stringify(rows)
        },3);
      }

      if(!taskId)return null;
      const url=`${base}/tasks/${encodeURIComponent(taskId)}/batches`;
      return request(url,{
        method:'POST',
        headers:buildHeaders(cfg.apiKey),
        body:JSON.stringify({
          page:batchData.page||1,
          keyword:batchData.keyword||'',
          batch_size:(batchData.products||[]).length,
          products:batchData.products||[]
        })
      },3);
    }

    async function completeTask(taskId,completeData={}){
      const cfg=await readConfig();
      const base=normalizeUrl(cfg.serverUrl);
      if(!base)return null;

      if(isSupabase(base)){
        if(taskId&&!taskId.startsWith('manual_')){
          const url=`${base}/rest/v1/crawl_tasks?id=eq.${encodeURIComponent(taskId)}`;
          await request(url,{
            method:'PATCH',
            headers:buildHeaders(cfg.apiKey),
            body:JSON.stringify({
              status:'completed',
              total_items:completeData.totalItems||0,
              updated_at:new Date(now()).toISOString()
            })
          },1).catch(()=>{});
        }
        await writeConfig({...cfg,currentTaskId:null,lastError:null});
        return {success:true};
      }

      if(!taskId)return null;
      const url=`${base}/tasks/${encodeURIComponent(taskId)}/complete`;
      const res=await request(url,{
        method:'POST',
        headers:buildHeaders(cfg.apiKey),
        body:JSON.stringify({
          status:'COMPLETED',
          total_pages:completeData.totalPages||completeData.total_pages||1,
          total_items:completeData.totalItems||completeData.total_items||0,
          duration_seconds:completeData.durationSeconds||completeData.duration_seconds||0,
          completed_at:new Date(now()).toISOString()
        })
      },2);
      await writeConfig({...cfg,currentTaskId:null,lastError:null});
      return res;
    }

    async function failTask(taskId,failData={}){
      const cfg=await readConfig();
      const base=normalizeUrl(cfg.serverUrl);
      if(!base)return null;

      if(isSupabase(base)){
        if(taskId&&!taskId.startsWith('manual_')){
          const url=`${base}/rest/v1/crawl_tasks?id=eq.${encodeURIComponent(taskId)}`;
          await request(url,{
            method:'PATCH',
            headers:buildHeaders(cfg.apiKey),
            body:JSON.stringify({
              status:'failed',
              updated_at:new Date(now()).toISOString()
            })
          },1).catch(()=>{});
        }
        await writeConfig({...cfg,currentTaskId:null,lastError:failData.reason});
        return {success:true};
      }

      if(!taskId)return null;
      const url=`${base}/tasks/${encodeURIComponent(taskId)}/fail`;
      const res=await request(url,{
        method:'POST',
        headers:buildHeaders(cfg.apiKey),
        body:JSON.stringify({
          status:'FAILED',
          reason:failData.reason||'UNKNOWN_ERROR',
          last_page:failData.lastPage||failData.last_page||1,
          failed_at:new Date(now()).toISOString()
        })
      },2);
      await writeConfig({...cfg,currentTaskId:null,lastError:failData.reason});
      return res;
    }

    return {
      DEFAULT_CONFIG,
      normalizeUrl,
      isSupabase,
      readConfig,
      writeConfig,
      testConnection,
      fetchPendingTask,
      updateStatus,
      pushBatch,
      completeTask,
      failTask
    };
  }

  return {
    DEFAULT_CONFIG,
    normalizeUrl,
    isSupabase,
    create
  };
});
