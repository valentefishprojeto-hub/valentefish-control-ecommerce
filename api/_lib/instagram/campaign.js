import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {publishingGraph} from './publishing-graph.js';
import {uploadPublication} from './publishing-media.js';

const slot=new Date('2026-12-01T12:00:00.000Z');
const campaignName=format=>format==='feed'?'Apresentação do e-commerce (teste manual)':'Apresentação do e-commerce (story, teste manual)';
const campaignKey=format=>format==='feed'?'manual-ecommerce-test':'manual-ecommerce-story-test';
const validFormat=format=>{if(!['feed','story'].includes(format)) throw Object.assign(new Error('Formato inválido'),{status:422});return format;};
const fontfile=fileURLToPath(new URL('./fonts/Montserrat-Bold.ttf',import.meta.url));

export function campaignCaption(env=process.env){
  const link=new URL('/',env.APP_URL);
  link.searchParams.set('utm_source','instagram');
  link.searchParams.set('utm_medium','feed');
  return `Venha conhecer o e-commerce da Valente Fish! 🐠\n\nPeixes, corais, rações e equipamentos para o seu aquário marinho. Explore a loja online: ${link.href}\n\n#ValenteFish #AquarismoMarinho`;
}

export async function campaignImage(format='feed'){
  validFormat(format);
  const height=format==='story'?1920:1350,shift=format==='story'?260:0;
  const svg=`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="${height}" fill="#062d36"/>
    <circle cx="890" cy="275" r="270" fill="#0d424b"/>
    <circle cx="170" cy="1040" r="350" fill="#0d424b"/>
    <rect x="80" y="105" width="100" height="8" fill="#60dfc8"/>
    <rect x="80" y="${height-225}" width="920" height="2" fill="#60dfc8"/>
  </svg>`;
  const labels=[
    ['VALENTE FISH',65,205,'#ffffff'],
    ['VENHA CONHECER',42,610+shift,'#60dfc8'],
    ['NOSSO',76,710+shift,'#ffffff'],
    ['E-COMMERCE',76,805+shift,'#ffffff'],
    ['Seu aquarismo marinho começa aqui.',35,925+shift,'#ffffff'],
    ['Peixes • Corais • Rações • Equipamentos',30,height-155,'#ffffff'],
    ['@valentefish',29,height-80,'#60dfc8']
  ];
  const overlays=[];
  for(const [value,size,y,color] of labels){
    const input=await sharp({text:{text:`<span foreground="${color}">${value}</span>`,font:`Montserrat ${size}`,fontfile,rgba:true}}).png().toBuffer();
    overlays.push({input,left:80,top:y-size});
  }
  return sharp(Buffer.from(svg)).composite(overlays).jpeg({quality:90}).toBuffer();
}

export async function campaignRecord(sql,format='feed'){
  validFormat(format);
  return sql.begin(async tx=>{
    await tx`select id from public.ig_publish_settings where id=1 for update`;
    const [template]=await tx`select id from public.ig_publish_templates order by created_at limit 1`;
    if(!template) throw new Error('Cadastre um modelo antes da publicação');
    const campaign=campaignName(format);
    let [schedule]=await tx`select id from public.ig_publish_schedules where name=${campaign} limit 1`;
    if(!schedule) [schedule]=await tx`insert into public.ig_publish_schedules(name,template_id,format,days,hours,enabled)
      values (${campaign},${template.id},${format},${[2]},${['09:00']},false) returning id`;
    const [existing]=await tx`select * from public.ig_publish_jobs where schedule_id=${schedule.id} and scheduled_at=${slot} for update`;
    if(existing){
      if(existing.status!=='publishing'||existing.claim_token) return {job:existing,owned:false};
      const [claimed]=await tx`update public.ig_publish_jobs set claim_token=${randomUUID()} where id=${existing.id} returning *`;
      return {job:claimed,owned:true};
    }
    const [job]=await tx`insert into public.ig_publish_jobs(schedule_id,scheduled_at,format,template_config,schedule_fingerprint,status,claim_token)
      values (${schedule.id},${slot},${format},${tx.json({campaign})},${campaignKey(format)},'publishing',${randomUUID()}) returning *`;
    return {job,owned:true};
  });
}

export async function publishCampaign({sql,env=process.env,format='feed',provider=publishingGraph({env}),render=campaignImage,upload=uploadPublication}={}){
  validFormat(format);
  if(env.IG_PUBLISH_ENABLED!=='true'||!env.IG_ACCESS_TOKEN||!env.IG_BUSINESS_ID||!env.APP_URL) throw Object.assign(new Error('Publicação no Instagram não configurada ou desativada'),{status:409});
  const profile=await provider.profile();
  const username=String(profile.username||'').toLowerCase();
  if(username!=='valentefish'){
    const label=/^[a-z0-9_.]{1,30}$/.test(username)?`@${username}`:'outra conta';
    throw Object.assign(new Error(`A conta conectada é ${label}; o teste exige @valentefish`),{status:409});
  }
  if(String(profile.id)!==String(env.IG_BUSINESS_ID)) throw Object.assign(new Error('O ID da conta Instagram não confere com a conexão configurada'),{status:409});
  const {job,owned}=await campaignRecord(sql,format);
  if(job.status==='published') return {status:'published',mediaId:job.media_id,alreadyPublished:true};
  if(job.status==='uncertain'||job.status==='failed') return {status:job.status,error:job.error_message};
  if(job.status!=='publishing'||!owned) throw Object.assign(new Error('Publicação já está em andamento'),{status:409});
  if(job.container_id&&!job.asset_url) throw new Error('Registro de publicação incompleto');
  if(!job.container_id){
    if(job.asset_url) throw Object.assign(new Error('Publicação em preparação; atualize em alguns instantes'),{status:409});
    let asset,caption;
    try{
      const image=await render(format);
      asset=await upload(image,job.id,env);
      caption=format==='feed'?campaignCaption(env):null;
      await sql`update public.ig_publish_jobs set asset_url=${asset},caption=${caption} where id=${job.id} and container_id is null`;
    }catch{
      await sql`update public.ig_publish_jobs set status='failed',claim_token=null,error_message='Não foi possível preparar a imagem do teste' where id=${job.id}`;
      return {status:'failed',error:'Não foi possível preparar a imagem do teste'};
    }
    try{
      job.container_id=await provider.create({asset_url:asset,caption,format});
      await sql`update public.ig_publish_jobs set container_id=${job.container_id} where id=${job.id}`;
    }catch(error){
      await sql`update public.ig_publish_jobs set status='uncertain',claim_token=null,error_message='Não foi possível confirmar a criação da mídia na Meta' where id=${job.id}`;
      return {status:'uncertain',error:'Não foi possível confirmar a criação da mídia na Meta'};
    }
  }
  let state;
  try{state=await provider.status(job.container_id);}
  catch{
    await sql`update public.ig_publish_jobs set status='uncertain',claim_token=null,error_message='Não foi possível consultar o estado da mídia na Meta' where id=${job.id}`;
    return {status:'uncertain',error:'Não foi possível consultar o estado da mídia na Meta'};
  }
  if(state==='IN_PROGRESS'){
    await sql`update public.ig_publish_jobs set claim_token=null where id=${job.id}`;
    return {status:'processing'};
  }
  if(state!=='FINISHED'){
    await sql`update public.ig_publish_jobs set status='uncertain',claim_token=null,error_message=${`Estado da mídia: ${String(state).slice(0,30)}`} where id=${job.id}`;
    return {status:'uncertain',error:'Confira o Instagram antes de tentar novamente'};
  }
  try{
    const mediaId=await provider.publish(job.container_id);
    await sql`update public.ig_publish_jobs set status='published',claim_token=null,media_id=${mediaId},published_at=now() where id=${job.id}`;
    return {status:'published',mediaId};
  }catch{
    await sql`update public.ig_publish_jobs set status='uncertain',claim_token=null,error_message='Sem confirmação de entrega. Confira o Instagram antes de tentar novamente.' where id=${job.id}`;
    return {status:'uncertain',error:'Sem confirmação de entrega. Confira o Instagram antes de tentar novamente.'};
  }
}
