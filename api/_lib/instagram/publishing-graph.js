import {graphHost} from './graph.js';
import {accessToken} from './token.js';

export function publishingGraph({env=process.env,fetch:request=fetch,token:getToken=()=>accessToken(env)}={}){
  const root=()=>{
    if(!env.IG_ACCESS_TOKEN||!/^\d+$/.test(env.IG_BUSINESS_ID||'')||!/^v\d+\.\d+$/.test(env.META_GRAPH_VERSION||'')) throw new Error('Publicação no Instagram não configurada');
    return `https://${graphHost(env)}/${env.META_GRAPH_VERSION}`;
  };
  async function call(path,input,timeoutMs=12000){
    const base=root();
    const token=await getToken()||env.IG_ACCESS_TOKEN;
    const response=await request(base+'/'+path,{method:input?'POST':'GET',headers:{authorization:`Bearer ${token}`,...(input?{'content-type':'application/json'}:{})},...(input?{body:JSON.stringify(input)}:{}),signal:AbortSignal.timeout(timeoutMs)});
    if(!response.ok) throw new Error(`Instagram recusou a operação (HTTP ${response.status})`);
    return response.json();
  }
  // No automatic POST retries: a lost publish response is an uncertain delivery.
  return {
    async profile(){return call(`${env.IG_BUSINESS_ID}?fields=id,username`);},
    async create({asset_url,caption,format,mediaType='image'}){
      const input=mediaType==='video'
        ?{video_url:asset_url,media_type:format==='story'?'STORIES':'REELS',...(format==='feed'?{caption,share_to_feed:true}:{})}
        :{image_url:asset_url,...(format==='story'?{media_type:'STORIES'}:{caption})};
      const result=await call(`${env.IG_BUSINESS_ID}/media`,input,30000);
      if(!result.id) throw new Error('Instagram não retornou o container');return String(result.id);
    },
    async status(id){const result=await call(`${encodeURIComponent(id)}?fields=status_code`);return result.status_code;},
    async publish(id){const result=await call(`${env.IG_BUSINESS_ID}/media_publish`,{creation_id:id},30000);if(!result.id) throw new Error('Instagram não confirmou a publicação');return String(result.id);}
  };
}
