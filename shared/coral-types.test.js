import test from 'node:test';
import assert from 'node:assert/strict';
import {coralTypeFor,parseHashtags,suggestCoralType} from './coral-types.js';
import {mapStoreProduct} from '../src/catalog.js';
import {captionFor} from './instagram-publishing.js';

test('sugere grupos do aquarismo sem deduzir pelo nome genérico ou pela cor',()=>{
  assert.deepEqual(suggestCoralType('Acropora millepora'),{type:'sps',subtype:'Acropora'});
  assert.deepEqual(suggestCoralType('Coral Torch Master'),{type:'lps',subtype:'Torch'});
  assert.deepEqual(suggestCoralType('Dendronephthya Rosa'),{type:'soft',subtype:'Dendronephthya'});
  assert.deepEqual(suggestCoralType('Zoanthus Orange'),{type:'zoanthid',subtype:'Zoanthus'});
  assert.deepEqual(suggestCoralType('Rhodactis Uranium Bounce'),{type:'corallimorph',subtype:'Rhodactis'});
  assert.equal(suggestCoralType('Coral laranja'),null);
  assert.equal(suggestCoralType('Acropora com Zoanthus'),null);
});

test('catálogo preserva tipo, ordem de destaque e tags; legenda usa as tags do produto',()=>{
  const product=mapStoreProduct({name:'Acropora azul',slug:'acropora-azul',category:'corais',priceCents:25000,stockQuantity:1,featured:true,featuredRank:2,metadata:{coral_type:'sps',hashtags:['Acropora','Corais']}});
  assert.equal(product.coralType,'sps');
  assert.equal(product.featuredRank,2);
  assert.deepEqual(product.hashtags,['acropora','corais']);
  const caption=captionFor('{nome} {link}',{...product,price_cents:25000},'https://loja.example');
  assert.match(caption,/#acropora #corais/);
});

test('tipo definido pelo admin prevalece e hashtags são limitadas',()=>{
  assert.equal(coralTypeFor({name:'Acropora',coralType:'other'}),'other');
  assert.deepEqual(parseHashtags('#Coral #LPS, #ValenteFish #lps'),['coral','lps','valentefish']);
});
