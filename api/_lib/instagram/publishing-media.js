import sharp from 'sharp';
import {createClient} from '@supabase/supabase-js';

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
export async function renderPublication(product,config,format,options={}){
  const {renderArrivalPublication}=await import('./arrival-media.js');
  return renderArrivalPublication(product,config,format,options);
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
