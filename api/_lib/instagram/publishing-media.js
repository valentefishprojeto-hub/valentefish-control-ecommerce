import sharp from 'sharp';
import {createClient} from '@supabase/supabase-js';
import {formats,templateText,priceBRL} from '../../../shared/instagram-publishing.js';
import {framedPhoto,framedLogo} from './post-frames.js';
import {postText} from './post-text.js';

export function allowedAsset(value,env=process.env){
  if(!value) throw new Error('Imagem não cadastrada');
  const url=new URL(value,env.APP_URL);
  const allowed=[env.APP_URL,env.SUPABASE_URL,env.VITE_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_URL].filter(Boolean).map(x=>new URL(x).origin);
  if(url.protocol!=='https:'||url.username||url.password||!allowed.includes(url.origin)) throw new Error('Use imagens hospedadas na loja ou no Supabase da loja');
  return url.href;
}
export async function fetchImage(value,{env=process.env,fetch:request=fetch}={}){
  const response=await request(allowedAsset(value,env),{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('Não foi possível carregar a imagem');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>8*1024*1024) throw new Error('Imagem acima de 8 MB');chunks.push(chunk);}
  const data=Buffer.concat(chunks);const metadata=await sharp(data,{limitInputPixels:25000000}).metadata();
  if(!['jpeg','png','webp','avif'].includes(metadata.format)) throw new Error('Use uma foto JPG, PNG, WEBP ou AVIF');
  return data;
}
export function productPhoto(product){
  const media=Array.isArray(product.media)?product.media:[];
  return media.find(item=>item?.url&&item.kind!=='video')?.url||(media.some(item=>item?.kind==='video'&&item.url===product.image_url)?null:product.image_url);
}
function lines(value,width=28,max=3){
  const words=String(value).split(/\s+/);const rows=[''];
  for(const word of words){const i=rows.length-1;if(rows[i].length+word.length>width&&rows[i]) rows.push(word);else rows[i]+=(rows[i]?' ':'')+word;}
  return rows.slice(0,max).map((x,i)=>i===max-1&&rows.length>max?x.slice(0,-1)+'…':x);
}
export async function renderPublication(product,config,format,{env=process.env,fetch:request=fetch}={}){
  if(config.arrivalTheme){
    const {renderArrivalPublication}=await import('./arrival-media.js');
    return renderArrivalPublication(product,config,format,{env,fetch:request});
  }
  const {width,height}=formats[format]||{};if(!width) throw new Error('Formato inválido');
  const image=await fetchImage(productPhoto(product),{env,fetch:request});
  const margin=72,photoHeight=format==='story'?960:640,photoWidth=936;
  const photoTop=config.photoPosition==='bottom'?height-photoHeight-120:230;
  const textTop=config.photoPosition==='bottom'?250:photoTop+photoHeight+65;
  const title=templateText(config.title,product,env.APP_URL);
  const footer=templateText(config.footer,product,env.APP_URL);
  const overlays=[];
  const photo=await framedPhoto(image,photoWidth,photoHeight,{accent:config.accent});
  overlays.push({input:photo,left:margin,top:photoTop});
  const titleRows=lines(title,35,2),nameRows=lines(product.name,27,2);
  const nameTop=textTop+titleRows.length*40+24;
  const priceY=nameTop+nameRows.length*64+48;
  const bold=config.layout==='bold';
  const svg=`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="${margin}" y="${photoTop-12}" width="${photoWidth}" height="8" fill="${config.accent}"/>
    </svg>`;
  overlays.push({input:Buffer.from(svg),left:0,top:0});
  const addText=async(value,top,size,color,left=72,maxWidth=936)=>overlays.push({input:await postText(value,{size,color,maxWidth}),left,top});
  for(const [i,line] of titleRows.entries()) await addText(line,textTop-33+i*40,30,config.accent);
  for(const [i,line] of nameRows.entries()) await addText(line,nameTop-52+i*64,bold?56:50,config.foreground);
  if(config.showPrice) await addText(priceBRL(product.price_cents),priceY-52,52,config.accent);
  await addText(footer.slice(0,72),height-79,23,config.foreground);
  await addText('@valentefish',116,25,config.foreground,760,248);
  if(config.logoUrl){
    const logo=await fetchImage(config.logoUrl,{env,fetch:request});
    overlays.push({input:await framedLogo(logo,{size:166,accent:config.accent}),left:72,top:35});
  }
  return sharp({create:{width,height,channels:3,background:config.background}}).composite(overlays).jpeg({quality:90,chromaSubsampling:'4:4:4'}).toBuffer();
}
export async function uploadPublication(buffer,id,env=process.env){
  const url=env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL;
  const key=env.SUPABASE_SERVICE_ROLE_KEY||env.SUPABASE_SECRET_KEY;
  if(!url||!key) throw new Error('Armazenamento não configurado');
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const path=`posts/${id}.jpg`;
  const {error}=await client.storage.from('instagram-publishing').upload(path,buffer,{contentType:'image/jpeg',upsert:true,cacheControl:'3600'});
  if(error) throw new Error('Não foi possível armazenar a peça');
  return client.storage.from('instagram-publishing').getPublicUrl(path).data.publicUrl;
}
