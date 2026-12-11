import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {arrivalPresets,arrivalPresetForCategory} from '../../../shared/instagram-arrivals.js';
import {validateTemplate} from '../../../shared/instagram-publishing.js';
import {renderArrivalPublication} from './arrival-media.js';
import {renderPublication} from './publishing-media.js';
import {framedLogo,framedPhoto} from './post-frames.js';

test('modelo sugerido acompanha a categoria do produto',()=>{
  assert.equal(arrivalPresetForCategory('peixes'),'animal');
  assert.equal(arrivalPresetForCategory('anemonas'),'animal');
  assert.equal(arrivalPresetForCategory('corais'),'coral');
  assert.equal(arrivalPresetForCategory('racoes'),'geral');
  assert.match(arrivalPresets.animal.config.caption,/Novo animal disponível/);
  assert.match(arrivalPresets.coral.config.caption,/Novo coral disponível/);
  assert.match(arrivalPresets.geral.config.caption,/Novo produto disponível/);
});

test('molduras da foto e da logo são aplicadas somente à imagem da publicação',async()=>{
  const [logo,product]=await Promise.all([
    readFile(new URL('../../../public/valente-fish-logo.png',import.meta.url)),
    readFile(new URL('../../../public/store/product-filter.jpg',import.meta.url))
  ]);
  const badge=await framedLogo(logo,{accent:'#75d8ca'});
  const badgeMeta=await sharp(badge).metadata();
  assert.equal(badgeMeta.width,166);assert.equal(badgeMeta.channels,4);
  const corner=await sharp(badge).extract({left:0,top:0,width:1,height:1}).raw().toBuffer();
  assert.equal(corner[3],0);
  const frame=await framedPhoto(product,940,660,{accent:'#75d8ca'});
  assert.equal((await sharp(frame).metadata()).width,940);
});

test('modelo visual é salvo e o renderizador da aba Publicações o utiliza',async()=>{
  const config=validateTemplate({name:'Coral da loja',config:arrivalPresets.coral.config}).config;
  assert.equal(config.arrivalTheme,'coral');
  assert.throws(()=>validateTemplate({name:'Inválido',config:{arrivalTheme:'outro'}}),/Modelo visual inválido/);
  const request=async url=>new Response(await readFile(new URL('../../../public'+new URL(url).pathname,import.meta.url)));
  const product={name:'Coral teste',slug:'coral-teste',price_cents:70000,image_url:'/store/product-coral.png'};
  const image=await renderPublication(product,config,'feed',{env:{APP_URL:'https://loja.test'},fetch:request});
  assert.equal((await sharp(image).metadata()).height,1350);
});

test('três modelos usam foto real do produto e têm proporções de Feed e Story',async()=>{
  const requested=[];
  const request=async url=>{
    const path=new URL(url).pathname;
    requested.push(path);
    return new Response(await readFile(new URL('../../../public'+path,import.meta.url)));
  };
  const product={name:'Peixe-palhaço Ocellaris',slug:'peixe-palhaco',price_cents:9900,image_url:'/store/product-fish-clown.png'};
  const images=[];
  for(const [preset,{config}] of Object.entries(arrivalPresets)){
    for(const [format,height] of [['feed',1350],['story',1920]]){
      const image=await renderArrivalPublication(product,config,format,{env:{APP_URL:'https://loja.test'},fetch:request});
      const meta=await sharp(image).metadata();
      assert.equal(meta.format,'jpeg');assert.equal(meta.width,1080);assert.equal(meta.height,height);
      images.push(image);
    }
    assert.ok(requested.includes(product.image_url),`${preset} sem foto do produto`);
  }
  assert.deepEqual([...new Set(requested)],[product.image_url]);
  assert.deepEqual(images[0],images[2]);
  assert.deepEqual(images[2],images[4]);
});

test('foto com fundo branco não gera quadrado branco na arte',async()=>{
  const request=async url=>new Response(await readFile(new URL('../../../public'+new URL(url).pathname,import.meta.url)));
  const product={name:'Filtro azul',slug:'filtro',price_cents:35000,image_url:'/store/product-filter.jpg'};
  const image=await renderArrivalPublication(product,arrivalPresets.geral.config,'feed',{env:{APP_URL:'https://loja.test'},fetch:request});
  const corner=await sharp(image).extract({left:130,top:400,width:1,height:1}).raw().toBuffer();
  assert.ok(corner[0]<100&&corner[1]<100&&corner[2]<130,'a foto ainda tem um retângulo branco');
});
