import test from 'node:test';
import assert from 'node:assert/strict';
import {testDatabase} from './test-db.js';
import {quoteShipping} from './shipping.js';

test('anêmona recebe aviso de transporte de animal vivo',async t=>{
  const previousUrl=process.env.APP_URL;
  process.env.APP_URL='https://loja.test';
  t.after(()=>{if(previousUrl===undefined) delete process.env.APP_URL; else process.env.APP_URL=previousUrl;});
  const database=await testDatabase();
  t.after(()=>database.close());
  const {sql}=database;
  await sql`insert into public.products(name,slug,category,price_cents,stock_quantity)
    values ('Anêmona teste','anemona-teste','anemonas',10000,1)`;
  const quote=await quoteShipping({cep:'20000-000',itens:[{slug:'anemona-teste',quantidade:1}]},{sql,env:{}});
  assert.match(quote.aviso,/embalagem e transporte específicos/i);
  assert.match(quote.mensagem,/checkout/i);
});
