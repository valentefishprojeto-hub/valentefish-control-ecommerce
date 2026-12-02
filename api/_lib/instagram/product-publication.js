import {randomUUID} from 'node:crypto';
import {arrivalPresets} from '../../../shared/instagram-arrivals.js';
import {captionFor,productLink} from '../../../shared/instagram-publishing.js';
import {fingerprint} from './publishing.js';
import {productPhoto,uploadPublication} from './publishing-media.js';
import {renderArrivalPublication} from './arrival-media.js';
import {productVideo,silentVideo,uploadVideoPublication} from './publishing-video.js';
import {publishingGraph} from './publishing-graph.js';

const fail=(message,status=422)=>{throw Object.assign(new Error(message),{status});};
const legacyPresets={novidade:'animal',destaque:'coral',colecao:'geral'};
const presetConfig=preset=>arrivalPresets[legacyPresets[preset]||preset]?.config;
const valid=(format,preset,mediaType='image')=>{
  if(!['feed','story'].includes(format)||!presetConfig(preset)||!['image','video'].includes(mediaType)) fail('Escolha formato, mídia e modelo válidos');
  return {...presetConfig(preset),mediaType};
};
async function productForPost(sql,id,mediaType='image'){
  const [product]=await sql`select * from public.products where id=${id} and active=true and stock_quantity>0`;
  if(!product||(mediaType==='video'?!productVideo(product):!productPhoto(product))) fail('O produto precisa estar visível, com mídia e estoque para publicar');
  return product;
}
export async function previewProductPublication({sql,env=process.env,productId,format,preset,mediaType='image',render=renderArrivalPublication}={}){
  const config=valid(format,preset,mediaType);
  if(!env.APP_URL) fail('Endereço da loja não configurado',409);
  const product=await productForPost(sql,productId,mediaType);
  const image=mediaType==='image'?await render(product,config,format,{env}):null;
  return {image:image?'data:image/jpeg;base64,'+image.toString('base64'):null,videoUrl:mediaType==='video'?productVideo(product):null,
    caption:format==='feed'?captionFor(config.caption,product,env.APP_URL):null,productLink:productLink(product,env.APP_URL),fingerprint:fingerprint(product),name:product.name};
}
async function claim(sql,{product,format,preset,mediaType,requestId}){
  return sql.begin(async tx=>{
    await tx`select id from public.ig_publish_settings where id=1 for update`;
    const [existing]=await tx`select * from public.ig_publish_jobs where schedule_fingerprint=${'manual-product:'+requestId} for update`;
    if(existing){
      if(existing.product_id!==product.id||existing.format!==format||existing.template_config?.title!==presetConfig(preset).title||(existing.template_config?.mediaType||'image')!==mediaType) fail('Esta solicitação pertence a outra publicação',409);
      if(existing.status!=='publishing') return {job:existing,owned:false};
      if(existing.claim_token){
        if(existing.lease_until&&new Date(existing.lease_until)<new Date()){
          const [uncertain]=await tx`update public.ig_publish_jobs set status='uncertain',claim_token=null,lease_until=null,error_message='Envio interrompido. Confira o Instagram antes de tentar novamente.' where id=${existing.id} returning *`;
          return {job:uncertain,owned:false};
        }
        return {job:existing,owned:false};
      }
      const [job]=await tx`update public.ig_publish_jobs set claim_token=${randomUUID()},lease_until=${new Date(Date.now()+120000)} where id=${existing.id} returning *`;
      return {job,owned:true};
    }
    const [template]=await tx`select id from public.ig_publish_templates order by created_at limit 1`;
    if(!template) fail('Cadastre um modelo de publicação primeiro',409);
    let [schedule]=await tx`select id from public.ig_publish_schedules where name='Publicação manual de produto' limit 1`;
    if(!schedule) [schedule]=await tx`insert into public.ig_publish_schedules(name,template_id,format,days,hours,enabled)
      values ('Publicação manual de produto',${template.id},'feed',${[1]},${['10:00']},false) returning id`;
    const [job]=await tx`insert into public.ig_publish_jobs(schedule_id,product_id,scheduled_at,format,template_config,schedule_fingerprint,status,claim_token,lease_until,fingerprint)
      values (${schedule.id},${product.id},${new Date()},${format},${tx.json(valid(format,preset,mediaType))},${'manual-product:'+requestId},'publishing',${randomUUID()},${new Date(Date.now()+120000)},${fingerprint(product)}) returning *`;
    return {job,owned:true};
  });
}
export async function publishProductPublication({sql,env=process.env,productId,format,preset,mediaType='image',requestId,expectedFingerprint,
  provider=publishingGraph({env}),render=renderArrivalPublication,upload=uploadPublication,transcode=silentVideo,uploadVideo=uploadVideoPublication}={}){
  const config=valid(format,preset,mediaType);
  if(env.IG_PUBLISH_ENABLED!=='true'||!env.IG_ACCESS_TOKEN||!env.IG_BUSINESS_ID||!env.APP_URL) fail('Publicação no Instagram não configurada ou desativada',409);
  const product=await productForPost(sql,productId,mediaType);
  if(fingerprint(product)!==expectedFingerprint) fail('O produto mudou. Gere uma nova prévia antes de publicar',409);
  const profile=await provider.profile();
  if(String(profile.username||'').toLowerCase()!=='valentefish') fail('A conta conectada precisa ser @valentefish',409);
  const {job,owned}=await claim(sql,{product,format,preset,mediaType,requestId});
  if(job.status==='published') return {status:'published',mediaId:job.media_id,alreadyPublished:true};
  if(job.status==='failed'||job.status==='uncertain'||job.status==='skipped') return {status:job.status,error:job.error_message};
  if(!owned) fail('Publicação já está em andamento',409);
  const finish=async(status,error=null,mediaId=null)=>sql`update public.ig_publish_jobs set status=${status},error_message=${error},media_id=${mediaId},
    published_at=${status==='published'?new Date():null},claim_token=null,lease_until=null where id=${job.id} and claim_token=${job.claim_token}`;
  if(!job.container_id){
    if(job.asset_url){await finish('uncertain','Confira o Instagram antes de tentar novamente');return {status:'uncertain'};}
    let asset,caption;
    try{
      const media=mediaType==='video'?await transcode(product,{env,config}):await render(product,config,format,{env});
      asset=mediaType==='video'?await uploadVideo(media,job.id,env):await upload(media,job.id,env);
      caption=format==='feed'?captionFor(config.caption,product,env.APP_URL):null;
      const current=await productForPost(sql,productId,mediaType);
      if(fingerprint(current)!==job.fingerprint){await finish('skipped','Produto alterado durante a criação');return {status:'skipped'};}
      await sql`update public.ig_publish_jobs set asset_url=${asset},caption=${caption} where id=${job.id} and claim_token=${job.claim_token}`;
    }catch(error){
      const reason=/^Não foi possível armazenar|^Armazenamento não configurado/.test(error?.message||'')
        ?'Não foi possível armazenar a peça. Confira o armazenamento do Instagram.'
        :'Não foi possível gerar a peça. Confira a foto e tente novamente.';
      await finish('failed',reason);
      return {status:'failed',error:reason};
    }
    try{
      job.container_id=await provider.create({asset_url:asset,caption,format,mediaType});
      await sql`update public.ig_publish_jobs set container_id=${job.container_id} where id=${job.id} and claim_token=${job.claim_token}`;
    }catch(error){
      const http=String(error?.message||'').match(/^Instagram recusou a operação \(HTTP (4\d\d)\)$/);
      if(http){
        const reason=`Instagram recusou a mídia (HTTP ${http[1]}). Confira a conta, as permissões e a peça.`;
        await finish('failed',reason);
        return {status:'failed',error:reason};
      }
      const reason=error?.name==='TimeoutError'||error?.name==='AbortError'
        ?'A Meta não respondeu à criação da mídia em 30 segundos. Confira o Instagram antes de tentar novamente.'
        :/^Instagram recusou a operação \(HTTP (429|5\d\d)\)$/.test(error?.message||'')
          ?`A Meta recusou temporariamente a criação da mídia (${error.message.match(/HTTP \d{3}/)[0]}). Confira o Instagram antes de tentar novamente.`
          :'A conexão com a Meta falhou durante a criação da mídia. Confira o Instagram antes de tentar novamente.';
      await finish('uncertain',reason);
      return {status:'uncertain',error:reason};
    }
  }
  let state;
  try{state=await provider.status(job.container_id);}
  catch{await finish('uncertain','Não foi possível consultar a mídia na Meta');return {status:'uncertain'};}
  if(state==='IN_PROGRESS'){
    await sql`update public.ig_publish_jobs set claim_token=null,lease_until=null where id=${job.id} and claim_token=${job.claim_token}`;
    return {status:'processing'};
  }
  if(state!=='FINISHED'){await finish('uncertain','Confira a mídia no Instagram antes de tentar novamente');return {status:'uncertain'};}
  let latest;
  try{latest=await productForPost(sql,productId,mediaType);}
  catch{await finish('skipped','Produto indisponível antes da publicação');return {status:'skipped'};}
  if(fingerprint(latest)!==job.fingerprint){await finish('skipped','Produto alterado antes da publicação');return {status:'skipped'};}
  try{
    const mediaId=await provider.publish(job.container_id);
    await finish('published',null,mediaId);
    return {status:'published',mediaId};
  }catch{
    await finish('uncertain','Sem confirmação do Instagram. Confira a conta antes de tentar novamente.');
    return {status:'uncertain',error:'Sem confirmação do Instagram. Confira a conta antes de tentar novamente.'};
  }
}
