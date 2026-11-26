import test from 'node:test';
import assert from 'node:assert/strict';
import {testDatabase} from './test-db.js';
import {createTools} from './tools.js';
import {catalogReply,keywords} from './catalogReply.js';

test('modo sem IA responde preço com link a partir do catálogo',async t=>{
  process.env.APP_URL='https://loja.test';
  const database=await testDatabase();t.after(()=>database.close());const {sql}=database;
  const [conversation]=await sql`insert into ig_conversations(igsid) values ('sem-ia') returning *`;
  const tools=createTools({sql,conversation,env:{}});

  assert.deepEqual(keywords('Oi, quanto custa o Yellow Tang?'),['yellow','tang']);

  const hit=await catalogReply('Oi, quanto custa o yellow tang?',tools);
  assert.match(hit.text,/Yellow Tang/i);
  assert.match(hit.text,/R\$ 849,00/);
  assert.match(hit.text,/https:\/\/loja\.test\/produto\/yellow-tang\?utm_source=instagram/);

  const miss=await catalogReply('vocês têm tubarão baleia?',tools);
  assert.match(miss.text,/Não encontrei/);
  assert.match(miss.text,/https:\/\/loja\.test\/\?utm_source=instagram/);
  assert.match(miss.text,/orcamento/);

  await sql`insert into public.products (sku,slug,name,description,category,price_cents,stock_quantity) values
    ('VF-P1','plate-rosa','Coral Plate rosa','Peça rosa com boca larga','corais',15000,1),
    ('VF-P2','plate-laranja','Fungia laranja','Peça laranja aberta','corais',18000,1),
    ('VF-P3','plate-vendido','Plate coral azul','Peça esgotada','corais',19000,0)`;
  const plates=await catalogReply('Coral Plate / Plate coral',tools);
  assert.match(plates.text,/Encontrei a família Plate/);
  assert.match(plates.text,/Coral Plate rosa/);
  assert.match(plates.text,/Peça rosa com boca larga/);
  assert.match(plates.text,/R\$ 150,00/);
  assert.match(plates.text,/Fungia laranja/);
  assert.match(plates.text,/R\$ 180,00/);
  assert.match(plates.text,/\/f\/plate\?utm_source=instagram/);
  assert.equal(plates.text.includes('Peça esgotada'),false);
  assert.equal(plates.text.includes('190'),false);
});
