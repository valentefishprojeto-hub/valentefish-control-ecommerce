import test from 'node:test';
import assert from 'node:assert/strict';
import {groupByFamily,matchFamilies,resolveFamily} from './product-families.js';

const piece=(name,stock,description='')=>({name,description,stock,active:true,slug:name});

test('busca da família abre todas as peças em estoque, com os dois nomes do Plate',()=>{
  const products=[
    piece('Zoanthus Rasta',1,'Colônia roxa'),
    piece('Zoanthus Sunny D',2,'Pólipos amarelos'),
    piece('Zoanthus vendido',0,'Não deve aparecer'),
    piece('Acantophilya de manto verde',1,'Manto verde, peça única'),
    piece('Coral Plate rosa',1,'Plate rosa'),
    piece('Plate coral laranja',1,'Plate laranja'),
    piece('Fungia',1,'Plate clássico'),
    piece('Coral Hammer Green',3,'Hammer verde')
  ].map(item=>({...item,...resolveFamily(item),familyName:resolveFamily(item).name,familySlug:resolveFamily(item).slug,searchNames:resolveFamily(item).aliases}));
  const families=groupByFamily(products,{inStockOnly:true});
  const names=families.map(family=>family.name);
  assert.deepEqual(names,['Acanthophyllia de manto','Hammer','Plate','Zoanthus']);
  assert.equal(families.find(family=>family.slug==='zoanthus').pieces.length,2);
  assert.equal(families.find(family=>family.slug==='plate').pieces.length,3);

  for(const query of ['Plate','plate','Coral Plate','Plate coral','Coral Plate / Plate coral','fungia']){
    const found=matchFamilies(families,query);
    assert.equal(found.mode,'family',query);
    assert.equal(found.families.length,1,query);
    assert.equal(found.families[0].slug,'plate',query);
    assert.equal(found.families[0].pieces.length,3,query);
  }
  assert.equal(matchFamilies(families,'Zoanthus').families[0].pieces.length,2);
  assert.equal(matchFamilies(families,'acantophilya de manto').families[0].name,'Acanthophyllia de manto');
  assert.equal(matchFamilies(families,'Zoanthus').families[0].pieces.some(item=>item.stock===0),false);
});

test('família explícita e apelidos ficam na busca sem fundir o preço das peças',()=>{
  const custom=resolveFamily({name:'Donut verde',metadata:{family:'Donut',search_names:['coral donut','donut coral']}});
  assert.equal(custom.name,'Donut');
  assert.equal(custom.explicit,true);
  const families=groupByFamily([
    {name:'Donut verde',description:'Peça A',stock:1,price:10,familyName:custom.name,familySlug:custom.slug,searchNames:custom.aliases},
    {name:'Donut roxo',description:'Peça B',stock:1,price:20,familyName:custom.name,familySlug:custom.slug,searchNames:custom.aliases}
  ],{inStockOnly:true});
  const found=matchFamilies(families,'donut coral');
  assert.equal(found.families[0].pieces.length,2);
  assert.deepEqual(found.families[0].pieces.map(item=>item.price).sort((a,b)=>a-b),[10,20]);
});

test('busca de uma peça não esconde a descrição das outras famílias',()=>{
  const families=groupByFamily([
    piece('Torch amarelo',1,'Tentáculo com bola'),
    piece('Hammer verde',1,'Ponta em âncora')
  ].map(item=>{const family=resolveFamily(item);return {...item,familyName:family.name,familySlug:family.slug,searchNames:family.aliases}}),{inStockOnly:true});
  const found=matchFamilies(families,'âncora');
  assert.equal(found.mode,'piece');
  assert.equal(found.families.length,1);
  assert.equal(found.families[0].pieces[0].name,'Hammer verde');
});

test('grafia errada da família é corrigida', async ()=>{
  const {resolveFamily}=await import('./product-families.js');
  const family=resolveFamily({name:'Mushroom Purple Grande',metadata:{family:'Rjodactis'}});
  assert.equal(family.name,'Rhodactis');
  assert.equal(family.slug,'rhodactis');
});
