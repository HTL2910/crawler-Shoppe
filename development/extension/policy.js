(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.SCPolicy=api;})(globalThis,()=>{
 'use strict';
 function category(value){try{const u=new URL(value);if(u.protocol!=='https:'||!['shopee.vn','www.shopee.vn'].includes(u.hostname)||u.username||u.password||u.port)return null;return u.pathname.match(/-cat\.(\d+)(?:\.\d+)*\/?$/)?.[0]?.replace(/\/$/,'')||null;}catch{return null;}}
 function search(value){try{const u=new URL(value);if(u.protocol!=='https:'||!['shopee.vn','www.shopee.vn'].includes(u.hostname)||u.username||u.password||u.port)return null;if(u.pathname.replace(/\/$/,'')!=='/search')return null;const kw=u.searchParams.get('keyword');return kw&&kw.trim()?kw.trim():null;}catch{return null;}}
 function pageIndex(value){try{const p=new URL(value).searchParams.get('page')||'0';return /^\d+$/.test(p)&&Number.isSafeInteger(+p)?+p:-1;}catch{return -1;}}
 function scope(value){
  const id=category(value);
  if(id){const u=new URL(value);u.searchParams.delete('page');u.searchParams.sort();return id+'?'+u.searchParams.toString();}
  const kw=search(value);
  if(kw){const u=new URL(value);u.searchParams.delete('page');u.searchParams.sort();return '/search?'+u.searchParams.toString();}
  return null;
 }
 function firstUrl(value){
  if(!category(value)&&!search(value))throw Error('Mở một trang danh mục hoặc tìm kiếm trên shopee.vn.');
  const u=new URL(value);u.hash='';u.searchParams.delete('page');u.searchParams.set('page','0');return u.href;
 }
 function mergeRows(existing,incoming){const map=new Map(existing.map(r=>[r.shop_id+':'+r.item_id,{...r}]));for(const r of incoming){if(!/^\d+$/.test(r.shop_id)||!/^\d+$/.test(r.item_id))continue;const key=r.shop_id+':'+r.item_id,old=map.get(key);if(!old){map.set(key,{...r});continue;}const next={...old};for(const [k,v] of Object.entries(r))if(v!==null&&v!==undefined&&v!=='')next[k]=v;if(r.price_min!=null||r.price_vnd!=null)for(const k of ['price_text','price_vnd','price_min','price_max'])if(Object.hasOwn(r,k))next[k]=r[k];for(const k of ['source_url','first_page','collected_at'])if(old[k]!=null)next[k]=old[k];map.set(key,next);}return [...map.values()];}
 function fresh(signature,previous){if(!signature)return false;if(!previous)return true;const prior=new Set(previous.split('|'));return signature.split('|').some(id=>!prior.has(id));}
 function decide(state,scan){
  if(scan.page!==state.expectedPage+1)throw Error('Danh sách chưa khớp trang cần quét.');
  const allowEmptyAdSlots=scan.rows.length>=30&&(scan.diagnostics?.cardsWithoutLink||0)===scan.missing;
  if(!scan.rows.length||(scan.missing&&!allowEmptyAdSlots))throw Error('Trang còn sản phẩm chưa tải đủ.');
  if(!fresh(scan.signature,state.previousSignature)||Object.values(state.pages||{}).includes(scan.signature))throw Error('Danh sách sản phẩm lặp lại; chưa xác nhận được trang mới.');
  const maxP=state.syncTask?.max_pages||state.syncTask?.maxPages;
 if((scan.atEnd&&scan.total===scan.page)||(maxP&&scan.page>=maxP))return {type:'complete'};
  if(!scan.nextUrl||scope(scan.nextUrl)!==state.scope||pageIndex(scan.nextUrl)!==state.expectedPage+1)throw Error('Không xác định được trang tiếp theo. Dữ liệu đã lưu, cần kiểm tra.');
  return {type:'next',url:scan.nextUrl};
 }
 return {category,search,pageIndex,scope,firstUrl,mergeRows,fresh,decide};
});
