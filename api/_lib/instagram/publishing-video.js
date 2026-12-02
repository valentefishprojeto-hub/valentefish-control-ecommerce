import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';
import {createClient} from '@supabase/supabase-js';
import {priceBRL} from '../../../shared/instagram-publishing.js';
import {allowedAsset} from './publishing-media.js';
import {postText} from './post-text.js';

const highlightBackground=new URL('../../../public/store/instagram-highlight-template.png',import.meta.url);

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

async function videoOverlay(product,config){
  const name=String(product.name||'').slice(0,38);
  const cutout=Buffer.from('<svg width="1080" height="1920"><rect x="110" y="460" width="860" height="830" fill="white"/></svg>');
  const backdrop=await sharp(await readFile(highlightBackground)).resize(1080,1920,{fit:'cover'}).ensureAlpha()
    .composite([{input:cutout,blend:'dest-out'}]).png().toBuffer();
  const layers=[];
  layers.push({input:await postText(name,{size:49,color:'#ffffff',maxWidth:900}),left:90,top:1330});
  if(config?.showPrice) layers.push({input:await postText(priceBRL(product.price_cents),{size:43,color:'#9de7de',maxWidth:900}),left:90,top:1410});
  return sharp(backdrop).composite(layers).png().toBuffer();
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
    if(config) await writeFile(overlay,await videoOverlay(product,config));
    // A faixa AAC contém apenas silêncio; o áudio original nunca entra na saída.
    const args=['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000'];
    if(config) args.push('-loop','1','-i',overlay);
    const fit='scale=860:830:force_original_aspect_ratio=decrease,pad=860:830:(ow-iw)/2:(oh-ih)/2:color=0x020b20,pad=1080:1920:110:460:color=0x020b20,setsar=1';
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
