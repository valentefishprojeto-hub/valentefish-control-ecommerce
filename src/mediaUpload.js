import {MAX_MEDIA_BYTES,resolveMediaType} from '../shared/media-types.js';

export const QUALITY_OPTIONS=[
  ['original','Automática (melhor qualidade que couber)'],
  ['1080','Alta · 1080p'],
  ['720','Média · 720p'],
  ['480','Baixa · 480p']
];
const BITRATE={1080:6_000_000,720:3_000_000,480:1_200_000};
const ORIGINAL_CAP=8_000_000;
const MIN_BITRATE=700_000;
const AUDIO_BITRATE=128_000;
const SAFETY=0.75;

export function formatMb(bytes){return `${(bytes/1048576).toFixed(bytes<10485760?1:0)} MB`}
export function formatClock(seconds){
  const total=Math.max(0,Math.round(seconds));
  return `${Math.floor(total/60)}:${String(total%60).padStart(2,'0')}`;
}

// Calcula o que fazer com o vídeo: regravar em outra qualidade e/ou cortar para caber no limite.
export function planVideo({duration,width,height,size,quality='original',maxBytes=MAX_MEDIA_BYTES,trimmed=false}){
  const shortSide=Math.min(width,height)||1;
  const sourceBitrate=duration>0?size*8/duration:0;
  const budgetBits=maxBytes*SAFETY*8;
  const plan={reencode:false,cutTo:null,bitrate:0,scale:1,targetShort:shortSide,reason:''};
  if(quality==='original'){
    if(size<=maxBytes&&!trimmed) return plan;
    if(size<=maxBytes){
      plan.reencode=true;
      plan.targetShort=Math.min(shortSide,1080);
      plan.scale=plan.targetShort/shortSide;
      plan.bitrate=Math.min(ORIGINAL_CAP,sourceBitrate||ORIGINAL_CAP);
      plan.reason='trim';
      return plan;
    }
    const needed=budgetBits/duration-AUDIO_BITRATE;
    plan.reencode=true;
    plan.targetShort=Math.min(shortSide,1080);
    plan.scale=plan.targetShort/shortSide;
    plan.bitrate=Math.min(ORIGINAL_CAP,sourceBitrate||ORIGINAL_CAP,Math.max(needed,MIN_BITRATE));
    if(needed<MIN_BITRATE){plan.bitrate=MIN_BITRATE;plan.cutTo=Math.floor(budgetBits/(MIN_BITRATE+AUDIO_BITRATE))}
    plan.reason='size';
    return plan;
  }
  const target=Number(quality);
  const wanted=BITRATE[target];
  const alreadySmaller=shortSide<=target&&sourceBitrate<=wanted*1.2&&size<=maxBytes;
  if(alreadySmaller&&!trimmed) return plan;
  plan.reencode=true;
  plan.targetShort=Math.min(shortSide,target);
  plan.scale=plan.targetShort/shortSide;
  plan.bitrate=Math.min(wanted,sourceBitrate>0?Math.max(sourceBitrate,MIN_BITRATE):wanted);
  const maxDuration=Math.floor(budgetBits/(plan.bitrate+AUDIO_BITRATE));
  if(duration>maxDuration) plan.cutTo=maxDuration;
  plan.reason='quality';
  return plan;
}

export function recorderMimeType(){
  if(typeof MediaRecorder==='undefined') return '';
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=h264,opus','video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm']
    .find(type=>MediaRecorder.isTypeSupported(type))||'';
}

// Nenhuma etapa pode ficar esperando para sempre (o Safari do iPhone deixa promessas pendentes).
export function withTimeout(promise,ms,message){
  let timer;
  return Promise.race([
    promise,
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms)})
  ]).finally(()=>clearTimeout(timer));
}

export function readVideo(file){
  const url=URL.createObjectURL(file);
  const loaded=new Promise((resolve,reject)=>{
    const video=document.createElement('video');
    video.preload='metadata';
    video.playsInline=true;
    video.setAttribute('playsinline','');
    video.src=url;
    video.onloadedmetadata=()=>resolve({video,url});
    video.onerror=()=>reject(new Error(`Não foi possível ler "${file.name}" neste aparelho. Grave ou converta o vídeo em MP4 (H.264).`));
  });
  return withTimeout(loaded,25000,`O aparelho demorou demais para abrir "${file.name}". Tente um vídeo menor ou em MP4 (H.264).`)
    .catch(error=>{URL.revokeObjectURL(url);throw error});
}

export async function readVideoMeta(file){
  const {video,url}=await readVideo(file);
  const meta={duration:Number.isFinite(video.duration)?video.duration:0,width:video.videoWidth,height:video.videoHeight};
  URL.revokeObjectURL(url);
  return meta;
}

// Estimativa do tamanho final de um trecho (para avisar antes de processar).
export function estimateSegment({meta,size,start,end,quality='original',maxBytes=MAX_MEDIA_BYTES}){
  const seconds=Math.max(0,end-start);
  const share=meta.duration>0?seconds/meta.duration:1;
  const prorated=size*share;
  const plan=planVideo({duration:seconds,width:meta.width,height:meta.height,size:prorated,quality,maxBytes,trimmed:seconds<meta.duration-0.2});
  const bytes=plan.reencode&&plan.bitrate?(plan.bitrate+AUDIO_BITRATE)*seconds/8:prorated;
  return {bytes:Math.round(bytes),seconds,plan};
}

// Maior trecho (a partir do começo) que cabe no limite com a qualidade escolhida.
export function fitRange({meta,size,quality='original',maxBytes=MAX_MEDIA_BYTES}){
  const plan=planVideo({duration:meta.duration,width:meta.width,height:meta.height,size,quality,maxBytes});
  const end=plan.cutTo?Math.min(meta.duration,plan.cutTo):meta.duration;
  return {start:0,end:Math.max(1,Math.floor(end*10)/10)};
}

// Regrava o vídeo em tempo real (o navegador reproduz e grava), na resolução e bitrate pedidos.
async function recordOnce(file,{mimeType,width,height,bitrate,start,limit,onProgress}){
  const {video,url}=await readVideo(file);
  try{
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const context=canvas.getContext('2d',{alpha:false});
    const stream=canvas.captureStream(30);
    let audioContext=null;
    let silent=false;
    try{
      audioContext=new (window.AudioContext||window.webkitAudioContext)();
      // No iPhone o áudio só liga com toque do usuário e resume() pode nunca responder.
      // Ligar o vídeo a um áudio parado congela a reprodução, então só roteia se estiver ativo.
      if(audioContext.state!=='running') await Promise.race([audioContext.resume().catch(()=>{}),new Promise(resolve=>setTimeout(resolve,600))]);
      if(audioContext.state!=='running') throw new Error('audio suspenso');
      const destination=audioContext.createMediaStreamDestination();
      audioContext.createMediaElementSource(video).connect(destination);
      destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
    }catch{
      silent=true;
      video.muted=true;
      audioContext?.close().catch(()=>{});
      audioContext=null;
    }
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:bitrate,audioBitsPerSecond:AUDIO_BITRATE});
    const chunks=[];
    recorder.ondataavailable=event=>{if(event.data.size) chunks.push(event.data)};
    const finished=new Promise((resolve,reject)=>{
      recorder.onstop=resolve;
      recorder.onerror=event=>reject(event.error||new Error('Falha ao reduzir o vídeo'));
    });
    if(start>0){
      await withTimeout(new Promise(resolve=>{video.onseeked=resolve;video.currentTime=start}),15000,'O aparelho não conseguiu posicionar o vídeo no início do trecho. Tente começar do início ou use um vídeo menor.');
    }
    const startPlayback=()=>withTimeout(video.play(),10000,'O aparelho não conseguiu iniciar o vídeo para ajustá-lo. Toque em "Gerar prévia" de novo ou use um vídeo menor.');
    try{await startPlayback()}catch(error){
      if(/aparelho/.test(error.message)) throw error;
      video.muted=true;
      silent=true;
      await startPlayback();
    }
    recorder.start(1000);
    await new Promise((resolve,reject)=>{
      let lastTime=-1;
      let lastMove=Date.now();
      const watchdog=setInterval(()=>{
        if(Date.now()-lastMove>20000){clearInterval(watchdog);video.pause();reject(new Error('O ajuste do vídeo travou. Mantenha a tela acesa e aberta, ou escolha uma qualidade menor.'))}
      },2000);
      const tick=()=>{
        context.drawImage(video,0,0,width,height);
        if(video.currentTime!==lastTime){lastTime=video.currentTime;lastMove=Date.now()}
        onProgress(Math.min(99,Math.max(0,Math.round((video.currentTime-start)/(limit-start)*100))));
        if(video.ended||video.currentTime>=limit){clearInterval(watchdog);return resolve()}
        requestAnimationFrame(tick);
      };
      tick();
    });
    video.pause();
    recorder.stop();
    await withTimeout(finished,15000,'O aparelho não conseguiu finalizar o vídeo ajustado. Tente uma qualidade menor.');
    stream.getTracks().forEach(track=>track.stop());
    audioContext?.close().catch(()=>{});
    return {blob:new Blob(chunks,{type:mimeType.split(';')[0]}),silent};
  }finally{
    URL.revokeObjectURL(url);
  }
}

export async function prepareVideo(file,{quality='original',maxBytes=MAX_MEDIA_BYTES,start=0,end=null,onProgress=()=>{}}={}){
  let wake=null;
  try{wake=await navigator.wakeLock?.request('screen')}catch{}
  try{return await prepareVideoInner(file,{quality,maxBytes,start,end,onProgress})}
  finally{wake?.release().catch(()=>{})}
}

async function prepareVideoInner(file,{quality,maxBytes,start,end,onProgress}){
  const meta=await readVideo(file);
  const duration=Number.isFinite(meta.video.duration)?meta.video.duration:0;
  const sourceWidth=meta.video.videoWidth;
  const sourceHeight=meta.video.videoHeight;
  URL.revokeObjectURL(meta.url);
  const from=Math.max(0,Math.min(start,Math.max(0,duration-1)));
  const to=Math.min(duration,end==null?duration:Math.max(end,from+1));
  const segment=to-from;
  const trimmed=from>0.05||to<duration-0.05;
  const plan=planVideo({duration:segment,width:sourceWidth,height:sourceHeight,size:file.size*(segment/(duration||1)),quality,maxBytes,trimmed});
  if(!plan.reencode) return {file,note:''};
  const mimeType=recorderMimeType();
  if(typeof MediaRecorder==='undefined'||!HTMLCanvasElement.prototype.captureStream||!mimeType){
    if(file.size<=maxBytes) return {file,note:'Este navegador não consegue reduzir a qualidade; o vídeo foi enviado no original.'};
    throw new Error(`"${file.name}" passa de ${formatMb(maxBytes)} e este navegador não consegue reduzi-lo. Use o Chrome ou grave um vídeo mais curto.`);
  }
  const width=Math.max(2,Math.round(sourceWidth*plan.scale/2)*2);
  const height=Math.max(2,Math.round(sourceHeight*plan.scale/2)*2);
  let bitrate=plan.bitrate;
  let limit=from+Math.min(segment,plan.cutTo||segment);
  let result=null;
  // O gravador do navegador pode passar um pouco do bitrate pedido; se estourar o limite, regrava mais leve.
  for(let attempt=0;attempt<2;attempt++){
    result=await recordOnce(file,{mimeType,width,height,bitrate,start:from,limit,onProgress:percent=>onProgress(Math.round((attempt*100+percent)/2))});
    if(result.blob.size<=maxBytes) break;
    const ratio=maxBytes*0.8/result.blob.size;
    bitrate=Math.max(MIN_BITRATE,bitrate*ratio);
    if(bitrate<=MIN_BITRATE) limit=from+Math.max(1,Math.floor((limit-from)*ratio));
  }
  const {blob,silent}=result;
  if(blob.size>maxBytes) throw new Error(`Mesmo reduzido, "${file.name}" passou de ${formatMb(maxBytes)}. Grave um vídeo mais curto.`);
  const extension=blob.type==='video/mp4'?'mp4':'webm';
  const base=file.name.replace(/\.[^.]+$/,'')||'video';
  const notes=[`Vídeo ajustado: ${formatMb(file.size)} → ${formatMb(blob.size)} (${Math.min(Math.round(sourceHeight*plan.scale),Math.round(sourceWidth*plan.scale))}p).`];
  if(trimmed||limit<to) notes.push(`Trecho de ${formatClock(from)} a ${formatClock(limit)} (original ${formatClock(duration)}).`);
  if(silent) notes.push('O navegador bloqueou o áudio: vídeo enviado sem som.');
  onProgress(100);
  return {file:new File([blob],`${base}.${extension}`,{type:blob.type}),note:notes.join(' ')};
}

// Envio direto ao armazenamento com progresso real (fetch não informa bytes enviados).
export function uploadWithProgress(signedUrl,file,{apiKey,onProgress=()=>{}}={}){
  return new Promise((resolve,reject)=>{
    const type=resolveMediaType(file.name,file.type)||file.type;
    const form=new FormData();
    form.append('cacheControl','3600');
    form.append('',new File([file],file.name,{type}));
    const xhr=new XMLHttpRequest();
    xhr.open('PUT',signedUrl);
    if(apiKey){xhr.setRequestHeader('apikey',apiKey);xhr.setRequestHeader('Authorization',`Bearer ${apiKey}`)}
    xhr.setRequestHeader('x-upsert','false');
    xhr.upload.onprogress=event=>{if(event.lengthComputable) onProgress(Math.round(event.loaded/event.total*100))};
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300){onProgress(100);return resolve()}
      let message='';
      try{message=JSON.parse(xhr.responseText).message||''}catch{}
      reject(new Error(/exceed|too large|size/i.test(message)||xhr.status===413?`"${file.name}" passou do limite de tamanho do armazenamento. Aumente o limite no Supabase ou envie um vídeo menor.`:message||`Falha ao enviar (${xhr.status})`));
    };
    xhr.onerror=()=>reject(new Error('Sem conexão durante o envio. Tente novamente.'));
    xhr.ontimeout=()=>reject(new Error('O envio demorou demais. Tente novamente.'));
    xhr.send(form);
  });
}
