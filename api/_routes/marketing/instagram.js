import {timingSafeEqual} from 'node:crypto';
import {adminLoginRequired,currentUser,isAdmin,profileRole} from '../../_lib/auth.js';
import {body,method} from '../../_lib/http.js';
import {db} from '../../_lib/db.js';
import {validateTemplate,validateSchedule,captionFor,productLink} from '../../../shared/instagram-publishing.js';
import {allowedAsset,renderPublication} from '../../_lib/instagram/publishing-media.js';
import {runPublishing} from '../../_lib/instagram/publishing.js';
import {runMaintenance} from '../../_lib/instagram/maintenance.js';
import {campaignCaption,campaignImage,publishCampaign} from '../../_lib/instagram/campaign.js';
import {previewProductPublication,publishProductPublication} from '../../_lib/instagram/product-publication.js';
import {productVideo} from '../../_lib/instagram/publishing-video.js';

const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
export {isAdmin};
export function cronAuthorized(req,env=process.env){
  const expected=env.CRON_SECRET?'Bearer '+env.CRON_SECRET:'';
  const actual=req.headers?.authorization;
  return !!expected&&typeof actual==='string'&&Buffer.byteLength(actual)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
export function readiness(env=process.env){return {
  meta:!!(env.IG_ACCESS_TOKEN&&env.IG_BUSINESS_ID&&env.META_GRAPH_VERSION),
  storage:!!((env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL)&&(env.SUPABASE_SERVICE_ROLE_KEY||env.SUPABASE_SECRET_KEY)),
  store:!!env.APP_URL,worker:!!env.CRON_SECRET,enabled:env.IG_PUBLISH_ENABLED==='true'
};}
export async function cron(req,res){
  if(!method(req,res,['GET','POST'])) return;
  if(!cronAuthorized(req)) return res.status(401).json({error:'Agendador não autorizado'});
  if(req.query?.check==='1') return res.status(200).json({ok:true});
  try{return res.status(200).json(await runPublishing());}
  catch{return res.status(503).json({error:'Não foi possível executar o agendador'});}
}
// Chamada diária pela Vercel Cron (Authorization: Bearer CRON_SECRET).
export async function maintenance(req,res){
  if(!method(req,res,['GET','POST'])) return;
  if(!cronAuthorized(req)) return res.status(401).json({error:'Agendador não autorizado'});
  try{
    const result=await runMaintenance();
    // Só estados e datas (nunca tokens), para o resultado aparecer nos logs da Vercel.
    console.log('Instagram manutenção:',JSON.stringify(result));
    return res.status(200).json(result);
  }catch(error){
    console.error('Instagram manutenção falhou:',String(error?.message||error).slice(0,160));
    return res.status(503).json({error:'Não foi possível executar a manutenção'});
  }
}
export function createMarketingHandler({sql:client,authenticate=currentUser,roleOf=profileRole,env=process.env,render=renderPublication}={}){return async function instagramMarketing(req,res){
  if(!method(req,res,['GET','POST'])) return;
  res.setHeader('Cache-Control','no-store');
  try{
    if(adminLoginRequired(env)){
      const user=await authenticate(req,{required:true});
      if(!isAdmin(user,env)&&await roleOf(user.id,{sql:client})!=='admin') return res.status(403).json({error:'Esta área está disponível apenas para administradores autorizados'});
    }
    const sql=client||db();
    if(req.method==='GET'){
      const [data]=await sql`
        select
          (select row_to_json(s) from public.ig_publish_settings s where id=1) as settings,
          (select coalesce(json_agg(t),'[]'::json) from (select * from public.ig_publish_templates order by created_at) t) as templates,
          (select coalesce(json_agg(s),'[]'::json) from (select * from public.ig_publish_schedules order by created_at) s) as schedules,
          (select coalesce(json_agg(j),'[]'::json) from (
            select job.*,p.name as product_name,s.name as schedule_name
            from public.ig_publish_jobs job
            left join public.products p on p.id=job.product_id
            join public.ig_publish_schedules s on s.id=job.schedule_id
            order by job.scheduled_at desc limit 50
          ) j) as jobs,
          (select coalesce(json_agg(c),'[]'::json) from (select slug,name from public.categories where active=true order by sort_order) c) as categories,
          (select coalesce(json_agg(p),'[]'::json) from (
            select id,name,slug,price_cents,
              (select m->>'url' from jsonb_array_elements(media) m where m->>'kind'='video' and coalesce(m->>'url','')<>'' limit 1) as video_url,
              coalesce((select m->>'url' from jsonb_array_elements(media) m where m->>'kind'='image' and coalesce(m->>'url','')<>'' limit 1),
                case when exists(select 1 from jsonb_array_elements(media) m where m->>'kind'='video' and m->>'url'=image_url) then null else nullif(image_url,'') end) as image_url
            from public.products
            where active=true and stock_quantity>0
              and (coalesce(image_url,'')<>'' or exists(select 1 from jsonb_array_elements(media) m where m->>'kind' in ('image','video') and coalesce(m->>'url','')<>''))
            order by created_at desc,id desc limit 100
          ) p) as products,
          (select row_to_json(j) from (
            select status,media_id,error_message from public.ig_publish_jobs
            where schedule_fingerprint='manual-ecommerce-test' limit 1
          ) j) as campaign_feed,
          (select row_to_json(j) from (
            select status,media_id,error_message from public.ig_publish_jobs
            where schedule_fingerprint='manual-ecommerce-story-test' limit 1
          ) j) as campaign_story
      `;
      return res.status(200).json({...data,readiness:readiness(env)});
    }
    const input=body(req);
    if(input.action==='product-preview'){
      if(!uuid(input.productId)) return res.status(422).json({error:'Produto inválido'});
      return res.status(200).json(await previewProductPublication({sql,env,productId:input.productId,format:input.format,preset:input.preset,mediaType:input.mediaType}));
    }else if(input.action==='product-publish'){
      if(!uuid(input.productId)||!uuid(input.requestId)||!(/^[a-f\d]{64}$/i.test(input.fingerprint||''))) return res.status(422).json({error:'Gere a prévia do produto antes de publicar'});
      return res.status(200).json(await publishProductPublication({sql,env,productId:input.productId,format:input.format,preset:input.preset,mediaType:input.mediaType,
        requestId:input.requestId,expectedFingerprint:input.fingerprint}));
    }else if(input.action==='campaign-preview'){
      if(!['feed','story'].includes(input.format)) return res.status(422).json({error:'Formato inválido'});
      const image=await campaignImage(input.format);
      return res.status(200).json({image:'data:image/jpeg;base64,'+image.toString('base64'),caption:input.format==='feed'?campaignCaption(env):null});
    }else if(input.action==='campaign-publish'){
      if(!['feed','story'].includes(input.format)) return res.status(422).json({error:'Formato inválido'});
      return res.status(200).json(await publishCampaign({sql,env,format:input.format}));
    }else if(input.action==='template'){
      const value=validateTemplate(input);
      if(value.config.logoUrl) allowedAsset(value.config.logoUrl,env);
      let saved;
      if(input.id){
        if(!uuid(input.id)) return res.status(422).json({error:'Modelo inválido'});
        [saved]=await sql`update public.ig_publish_templates set name=${value.name},config=${sql.json(value.config)} where id=${input.id} returning id`;
      }else [saved]=await sql`insert into public.ig_publish_templates(name,config) values (${value.name},${sql.json(value.config)}) returning id`;
      return res.status(saved?200:404).json(saved?{ok:true,id:saved.id}:{error:'Modelo não encontrado'});
    }else if(input.action==='schedule'){
      const value=validateSchedule(input);
      if(input.id&&!uuid(input.id)) return res.status(422).json({error:'Programação inválida'});
      if(value.category){const [category]=await sql`select id from public.categories where slug=${value.category} and active=true`;if(!category) return res.status(422).json({error:'Categoria inválida'});}
      let saved;
      if(input.id) [saved]=await sql`update public.ig_publish_schedules set name=${value.name},template_id=${value.template_id},format=${value.format},category=${value.category},days=${value.days},hours=${value.hours},repeat_days=${value.repeat_days},enabled=${value.enabled} where id=${input.id} returning id`;
      else [saved]=await sql`insert into public.ig_publish_schedules(name,template_id,format,category,days,hours,repeat_days,enabled) values (${value.name},${value.template_id},${value.format},${value.category},${value.days},${value.hours},${value.repeat_days},${value.enabled}) returning id`;
      return res.status(saved?200:404).json(saved?{ok:true,id:saved.id}:{error:'Programação não encontrada'});
    }else if(input.action==='toggle'){
      if(typeof input.enabled!=='boolean') return res.status(422).json({error:'Estado inválido'});
      if(input.enabled&&!Object.values(readiness(env)).every(Boolean)) return res.status(409).json({error:'Conclua a configuração do Instagram, armazenamento e agendador no servidor antes de ativar'});
      await sql`update public.ig_publish_settings set enabled=${input.enabled} where id=1`;
    }else if(input.action==='preview'){
      if(!uuid(input.productId)||!['feed','story'].includes(input.format)) return res.status(422).json({error:'Selecione produto e formato'});
      const value=validateTemplate(input);
      const [product]=await sql`select * from public.products where id=${input.productId} and active=true and stock_quantity>0`;
      if(!product) return res.status(422).json({error:'Produto indisponível'});
      if(input.previewName!==undefined&&(typeof input.previewName!=='string'||input.previewName.length>80||/[\r\n\x00-\x1f]/.test(input.previewName))) return res.status(422).json({error:'Nome da prévia inválido'});
      const previewProduct=input.previewName?.trim()?{...product,name:input.previewName.trim()}:product;
      if(value.config.mediaType==='video'){
        const videoUrl=productVideo(product);
        if(!videoUrl) return res.status(422).json({error:'Este produto não tem vídeo cadastrado'});
        allowedAsset(videoUrl,env);
        return res.status(200).json({videoUrl,caption:input.format==='feed'?captionFor(value.config.caption,previewProduct,env.APP_URL):null,productLink:productLink(previewProduct,env.APP_URL)});
      }
      const image=await render(previewProduct,value.config,input.format,{env});
      return res.status(200).json({image:'data:image/jpeg;base64,'+image.toString('base64'),caption:input.format==='feed'?captionFor(value.config.caption,previewProduct,env.APP_URL):null,productLink:productLink(previewProduct,env.APP_URL)});
    }else if(input.action==='run') return res.status(200).json(await runPublishing({sql,env}));
    else return res.status(422).json({error:'Operação inválida'});
    return res.status(200).json({ok:true});
  }catch(error){
    const status=error.status||500;
    return res.status(status).json({error:status<500?error.message:'Não foi possível concluir. Confira a migration e a configuração das integrações.'});
  }
};}
export default createMarketingHandler();
