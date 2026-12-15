import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveMediaType,mediaProblem,MAX_MEDIA_BYTES} from './media-types.js';

test('usa a extensão quando o tipo vem vazio ou fora do padrão',()=>{
  assert.equal(resolveMediaType('video.MOV',''),'video/quicktime');
  assert.equal(resolveMediaType('v.m4v','video/x-m4v'),'video/mp4');
  assert.equal(resolveMediaType('clip.3gp','video/3gpp'),'video/3gpp');
  assert.equal(resolveMediaType('foto.JPG','image/jpg'),'image/jpeg');
  assert.equal(resolveMediaType('a.mkv','video/x-matroska'),'');
});

test('vídeo grande passa quando o app vai reduzi-lo',()=>{
  assert.equal(mediaProblem({name:'a.mp4',type:'video/mp4',size:MAX_MEDIA_BYTES*2},{allowLargeVideo:true}),'');
  assert.match(mediaProblem({name:'a.jpg',type:'image/jpeg',size:MAX_MEDIA_BYTES*2},{allowLargeVideo:true}),/limite é 250 MB/);
});

test('mediaProblem recusa formato desconhecido e arquivo grande',()=>{
  assert.match(mediaProblem({name:'a.avi',type:'video/x-msvideo',size:10}),/não é aceito/);
  assert.match(mediaProblem({name:'a.mp4',type:'video/mp4',size:MAX_MEDIA_BYTES+1}),/limite é 250 MB/);
  assert.equal(mediaProblem({name:'a.mp4',type:'video/mp4',size:1000}),'');
});
