import test from 'node:test';
import assert from 'node:assert/strict';
import {featuredShowcase} from './featured-shelf.js';

test('vitrine alterna categorias e tipos de corais sem promover itens não selecionados',()=>{
  const items=[
    {name:'Acropora 1',categorySlug:'corais',coralType:'sps',featuredRank:1},
    {name:'Acropora 2',categorySlug:'corais',coralType:'sps',featuredRank:2},
    {name:'Zoanthus',categorySlug:'corais',coralType:'zoanthid',featuredRank:3},
    {name:'Peixe-palhaço',categorySlug:'peixes',featuredRank:4},
    {name:'Ração',categorySlug:'racoes',featuredRank:5}
  ].map(item=>({...item,featured:true,stock:1}));
  items.push({name:'Não selecionado',categorySlug:'peixes',featured:false,stock:1});
  assert.deepEqual(featuredShowcase(items,5).map(item=>item.name),['Acropora 1','Peixe-palhaço','Ração','Zoanthus','Acropora 2']);
});
