import test from 'node:test';
import assert from 'node:assert/strict';
import {searchProducts} from './catalog-search.js';

const catalog=[
  {name:'Acropora Azul',familyName:'Acropora',category:'Corais',categorySlug:'corais',coralType:'sps',stock:2,hashtags:['recife','sps']},
  {name:'Zoanthus Orange',familyName:'Zoanthus',searchNames:['Zoa laranja'],category:'Corais',categorySlug:'corais',coralType:'zoanthid',stock:1},
  {name:'Ração Marinha',category:'Rações',categorySlug:'racoes',stock:0}
];
test('busca tipo, nome popular, tag e acentos; ignora itens esgotados',()=>{
  assert.deepEqual(searchProducts(catalog,'SPS').map(item=>item.name),['Acropora Azul']);
  assert.deepEqual(searchProducts(catalog,'coral sps acropora').map(item=>item.name),['Acropora Azul']);
  assert.deepEqual(searchProducts(catalog,'zoa laranja').map(item=>item.name),['Zoanthus Orange']);
  assert.deepEqual(searchProducts(catalog,'#recife').map(item=>item.name),['Acropora Azul']);
  assert.deepEqual(searchProducts(catalog,'racao'),[]);
});
