import test from 'node:test';
import assert from 'node:assert/strict';
import {planVideo} from './mediaUpload.js';

const MB=1048576;
const base={width:1080,height:1920};

test('vídeo dentro do limite no modo original não é mexido',()=>{
  assert.equal(planVideo({...base,duration:30,size:40*MB}).reencode,false);
});

test('vídeo acima do limite reduz o bitrate para caber',()=>{
  const plan=planVideo({...base,duration:300,size:400*MB});
  assert.equal(plan.reencode,true);
  assert.equal(plan.cutTo,null);
  assert.ok(plan.bitrate*300/8<=250*MB);
});

test('vídeo longo demais para a qualidade mínima é cortado',()=>{
  const plan=planVideo({...base,duration:3*3600,size:900*MB});
  assert.ok(plan.cutTo>0&&plan.cutTo<3*3600);
  assert.ok((plan.bitrate+128000)*plan.cutTo/8<=250*MB);
});

test('qualidade escolhida reduz resolução e bitrate',()=>{
  const plan=planVideo({width:3840,height:2160,duration:60,size:300*MB,quality:'720'});
  assert.equal(plan.reencode,true);
  assert.equal(plan.targetShort,720);
  assert.equal(plan.bitrate,3_000_000);
});

test('qualidade escolhida corta quando mesmo assim passaria do limite',()=>{
  const plan=planVideo({width:1920,height:1080,duration:7200,size:900*MB,quality:'1080'});
  assert.ok(plan.cutTo&&plan.cutTo<7200);
});

test('vídeo já menor que a qualidade escolhida segue como está',()=>{
  assert.equal(planVideo({width:854,height:480,duration:30,size:3*MB,quality:'720'}).reencode,false);
});
