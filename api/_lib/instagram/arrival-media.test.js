import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {arrivalPresets,arrivalPresetForCategory} from '../../../shared/instagram-arrivals.js';
import {renderArrivalPublication} from './arrival-media.js';

test('modelo sugerido acompanha a categoria do produto',()=>{
  assert.equal(arrivalPresetForCategory('peixes'),'animal');
  assert.equal(arrivalPresetForCategory('corais'),'coral');
  assert.equal(arrivalPresetForCategory('racoes'),'geral');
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
  assert.ok(requested.includes('/store/instagram-coral-reef.jpg'));
  assert.ok(requested.includes('/store/instagram-coral-anemone.jpg'));
  assert.notDeepEqual(images[0],images[2]);
  assert.notDeepEqual(images[2],images[4]);
});
