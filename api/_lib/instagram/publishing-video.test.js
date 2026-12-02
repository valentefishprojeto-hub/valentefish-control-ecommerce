import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import {fetchVideo,productVideo,silentVideo} from './publishing-video.js';

test('vídeo usa somente mídia cadastrada e URL da loja',async()=>{
  assert.equal(productVideo({media:[{kind:'image',url:'foto.jpg'},{kind:'video',url:'video.mp4'}]}),'video.mp4');
  await assert.rejects(()=>fetchVideo('https://outra-loja.test/video.mp4',{env:{APP_URL:'https://loja.test'}}),/hospedadas na loja/);
  await assert.rejects(()=>fetchVideo('/video.mp4',{env:{APP_URL:'https://loja.test'},fetch:async()=>new Response('',{headers:{'content-type':'video/mp4','content-length':String(51*1024*1024)}})}),/50 MB/);
});

test('MP4 enviado tem áudio silencioso, nunca o áudio original',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'ig-video-test-'));t.after(()=>rm(folder,{recursive:true,force:true}));
  const input=join(folder,'com-som.mp4');
  const create=spawnSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=240x320:rate=24',
    '-f','lavfi','-i','sine=frequency=1000:sample_rate=48000','-t','3.2','-c:v','libx264','-preset','ultrafast','-c:a','aac',input],{timeout:30000});
  assert.equal(create.status,0,create.stderr?.toString());
  const source=await readFile(input);
  const logo=await readFile(new URL('../../../public/valente-fish-logo.png',import.meta.url));
  const output=await silentVideo({name:'Peixe-palhaço',price_cents:85000,media:[{kind:'video',url:'/produto.mp4'}]},
    {env:{APP_URL:'https://loja.test'},fetch:async url=>url.endsWith('.png')?new Response(logo,{headers:{'content-type':'image/png'}}):new Response(source,{headers:{'content-type':'video/mp4'}}),
      config:{title:'Novidade da loja',footer:'Conheça no site',showPrice:true,accent:'#75d8ca',logoUrl:'/valente-fish-logo.png'}});
  assert.ok(output.length>1000);
  const result=join(folder,'sem-som.mp4');await writeFile(result,output);
  const decode=spawnSync(ffmpegPath,['-hide_banner','-loglevel','error','-i',result,'-map','0:a:0','-ac','1','-f','s16le','-acodec','pcm_s16le','-'],{timeout:30000,maxBuffer:5*1024*1024});
  assert.equal(decode.status,0,decode.stderr?.toString());
  let peak=0;for(let i=0;i+1<decode.stdout.length;i+=2) peak=Math.max(peak,Math.abs(decode.stdout.readInt16LE(i)));
  assert.ok(peak<100,`Áudio não está silencioso: pico ${peak}`);
});
