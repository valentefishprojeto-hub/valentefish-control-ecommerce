import test from 'node:test';
import assert from 'node:assert/strict';
import {featuredShowcase,newArrivalsShowcase} from './featured-shelf.js';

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

test('novidades mostram um produto de cada família, alternando categorias',()=>{
  const items=[
    {name:'Peixe-palhaço Laranja',familySlug:'palhaco',categorySlug:'peixes',createdAt:'2026-12-10'},
    {name:'Peixe-palhaço Preto',familySlug:'palhaco',categorySlug:'peixes',createdAt:'2026-12-09'},
    {name:'Cirurgião Azul',familySlug:'cirurgiao',categorySlug:'peixes',createdAt:'2026-12-08'},
    {name:'Zoanthus',familySlug:'zoanthus',categorySlug:'corais',coralType:'zoanthid',createdAt:'2026-12-07'},
    {name:'Ração',familySlug:'racao',categorySlug:'racoes',createdAt:'2026-12-01'},
    {name:'Sem estoque',familySlug:'x',categorySlug:'equip',createdAt:'2026-12-11',stock:0}
  ].map(item=>({stock:1,...item}));
  assert.deepEqual(newArrivalsShowcase(items,4).map(item=>item.name),['Peixe-palhaço Laranja','Zoanthus','Ração','Cirurgião Azul']);
});

test('destaques completam com outras categorias quando há poucos escolhidos',()=>{
  const items=[
    {name:'Palhaço',familySlug:'palhaco',categorySlug:'peixes',featured:true},
    {name:'Palhaço Preto',familySlug:'palhaco',categorySlug:'peixes',featured:true},
    {name:'Cirurgião',familySlug:'cirurgiao',categorySlug:'peixes'},
    {name:'Zoanthus',familySlug:'zoanthus',categorySlug:'corais'},
    {name:'Ração',familySlug:'racao',categorySlug:'racoes'}
  ].map(item=>({stock:1,...item}));
  const names=featuredShowcase(items,3).map(item=>item.name);
  assert.equal(names[0],'Palhaço');
  assert.ok(!names.includes('Palhaço Preto'));
  assert.deepEqual(names.slice(1).sort(),['Ração','Zoanthus']);
});
