import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';
import {createClient} from '@supabase/supabase-js';
import {captionFor,priceBRL} from '../../../shared/instagram-publishing.js';
import {framedLogo} from './post-frames.js';
import {allowedAsset,fetchImage} from './publishing-media.js';

const maxBytes=50*1024*1024;
export const productVideo=product=>Array.isArray(product.media)?product.media.find(item=>item?.kind==='video'&&item.url)?.url:null;

export async function fetchVideo(value,{env=process.env,fetch:request=fetch}={}){
  const response=await request(allowedAsset(value,env),{redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok) throw new Error('Não foi possível carregar o vídeo');
  const type=response.headers.get('content-type')||'';
  if(type&&!/^(video\/(mp4|webm|quicktime|ogg)|application\/octet-stream)/i.test(type)) throw new Error('Arquivo de vídeo inválido');
  if(Number(response.headers.get('content-length'))>maxBytes) throw new Error('Vídeo acima de 50 MB');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>maxBytes) throw new Error('Vídeo acima de 50 MB');chunks.push(chunk);}
  return Buffer.concat(chunks);
}

const xml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
async function videoOverlay(product,config,{env,fetch:request}){
  const accent=/^#[0-9a-f]{6}$/i.test(config?.accent||'')?config.accent:'#75d8ca';
  const title=captionFor(config?.title||'Valente Fish',product,env.APP_URL).slice(0,55);
  const name=String(product.name||'').slice(0,38);
  const footer=captionFor(config?.footer||'@valentefish',product,env.APP_URL).slice(0,55);
  const svg=Buffer.from(`<svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="252" fill="#062631" opacity=".96"/>
    <rect y="1610" width="1080" height="310" fill="#062631" opacity=".96"/>
    <rect x="56" y="266" width="968" height="1328" rx="26" fill="none" stroke="${accent}" stroke-width="12"/>
    <text x="70" y="120" fill="${accent}" font-family="sans-serif" font-size="33" font-weight="700">${xml(title)}</text>
    <text x="70" y="1712" fill="#ffffff" font-family="sans-serif" font-size="52" font-weight="700">${xml(name)}</text>
    ${config?.showPrice?`<text x="70" y="1784" fill="${accent}" font-family="sans-serif" font-size="43" font-weight="700">${xml(priceBRL(product.price_cents))}</text>`:''}
    <text x="70" y="1860" fill="#ffffff" font-family="sans-serif" font-size="27">${xml(footer)}</text>
  </svg>`);
  const layers=[{input:svg,left:0,top:0}];
  if(config?.logoUrl){
    const logo=await fetchImage(config.logoUrl,{env,fetch:request});
    layers.push({input:await framedLogo(logo,{size:166,accent}),left:844,top:35});
  }
  return sharp({create:{width:1080,height:1920,channels:4,background:'#00000000'}}).composite(layers).png().toBuffer();
}

function runFfmpeg(args){return new Promise((resolve,reject)=>{
  const process=spawn(ffmpegPath,args,{stdio:['ignore','ignore','pipe'],windowsHide:true});
  let error='';const timer=setTimeout(()=>{process.kill();reject(new Error('Preparação do vídeo demorou demais'))},75000);
  process.stderr.on('data',chunk=>{error=(error+chunk.toString()).slice(-1500)});
  process.on('error',failure=>{clearTimeout(timer);reject(failure)});
  process.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('Não foi possível preparar o vídeo sem som: '+error.slice(-180)))});
});}

export async function silentVideo(product,{env=process.env,fetch:request=fetch,config=null}={}){
  const source=productVideo(product);
  if(!source) throw new Error('Este produto não tem vídeo cadastrado');
  const bytes=await fetchVideo(source,{env,fetch:request});
  const folder=await mkdtemp(join(tmpdir(),'ig-video-'));
  try{
    const input=join(folder,'source'),output=join(folder,'silent.mp4');
    await writeFile(input,bytes);
    const overlay=join(folder,'overlay.png');
    if(config) await writeFile(overlay,await videoOverlay(product,config,{env,fetch:request}));
    // A faixa AAC contém apenas silêncio; o áudio original nunca entra na saída.
    const args=['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000'];
    if(config) args.push('-loop','1','-i',overlay);
    const fit='scale=940:1320:force_original_aspect_ratio=decrease,pad=940:1320:(ow-iw)/2:(oh-ih)/2:color=0x173842,pad=1080:1920:70:270:color=0x173842,setsar=1';
    args.push(...(config?['-filter_complex',`[0:v]${fit}[base];[base][2:v]overlay=0:0:shortest=1,format=yuv420p[v]`,'-map','[v]']:['-vf',fit,'-map','0:v:0']),'-map','1:a:0',
      '-r','30','-t','60','-shortest','-c:v','libx264','-preset','veryfast','-crf','25','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','64k','-ar','48000','-movflags','+faststart',output);
    await runFfmpeg(args);
    const result=await readFile(output);
    if(result.length>maxBytes) throw new Error('Vídeo final acima de 50 MB');
    return result;
  }finally{await rm(folder,{recursive:true,force:true})}
}

export async function uploadVideoPublication(buffer,id,env=process.env){
  const url=env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL;
  const key=env.SUPABASE_SERVICE_ROLE_KEY||env.SUPABASE_SECRET_KEY;
  if(!url||!key) throw new Error('Armazenamento não configurado');
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const path=`instagram-posts/${id}.mp4`;
  const {error}=await client.storage.from('product-media').upload(path,buffer,{contentType:'video/mp4',upsert:true,cacheControl:'3600'});
  if(error) throw new Error('Não foi possível armazenar o vídeo');
  return client.storage.from('product-media').getPublicUrl(path).data.publicUrl;
}
