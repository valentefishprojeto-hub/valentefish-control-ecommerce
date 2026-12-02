import test from 'node:test';
import assert from 'node:assert/strict';
import {testDatabase} from '../../_lib/instagram/test-db.js';
import handler,{salesCsv} from './sales.js';

function response(){return {code:0,headers:{},status(code){this.code=code;return this},setHeader(name,value){this.headers[name]=value},json(value){this.data=value;return this},send(value){this.data=value;return this}}}

test('CSV mantém acentos e impede fórmula em nome importado',()=>{
  const csv=salesCsv([{number:1,sold_at:'2026-12-02T12:00:00Z',customer_name:'=HYPERLINK("site")',payment_method:'pix',status:'paid',product_name:'Peixe, coral',quantity:1,unit_price_cents:85000,item_total_cents:85000,discount_cents:0,total_cents:85000}]);
  assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/\u200B=HYPERLINK/);assert.match(csv,/Peixe, coral/);assert.match(csv,/850,00/);
});

test('venda presencial baixa o catálogo, arquiva só o item zerado e mantém histórico',async t=>{
  const database=await testDatabase();t.after(()=>database.close());const {sql}=database;
  const [product]=await sql`insert into public.products(name,slug,category,price_cents,stock_quantity,active,featured) values ('Peixe da loja','peixe-da-loja','peixes',85000,1,true,true) returning *`;
  const req={method:'POST',body:{items:[{productId:product.id,quantity:1}],paymentMethod:'pix',archiveSoldOut:true}};
  const res=response();await handler(req,res,{sql});
  assert.equal(res.code,201);assert.deepEqual(res.data.sale.archivedProducts,['Peixe da loja']);
  const [after]=await sql`select stock_quantity,active,featured from public.products where id=${product.id}`;
  assert.deepEqual([after.stock_quantity,after.active,after.featured],[0,false,false]);
  assert.equal((await sql`select count(*)::int as count from public.stock_movements where product_id=${product.id}`)[0].count,1);
  const list=response();await handler({method:'GET',query:{}},list,{sql});
  assert.equal(list.data.sales[0].items[0].productName,'Peixe da loja');
  const exportResult=response();await handler({method:'GET',query:{export:'csv'}},exportResult,{sql});
  assert.match(exportResult.headers['Content-Type'],/text\/csv/);assert.match(exportResult.data,/Peixe da loja/);
  const jsonResult=response();await handler({method:'GET',query:{export:'json'}},jsonResult,{sql});
  assert.equal(jsonResult.data.sales[0].product_name,'Peixe da loja');
});

test('quantidade duplicada ou acima do estoque não cria venda',async t=>{
  const database=await testDatabase();t.after(()=>database.close());const {sql}=database;
  const [product]=await sql`insert into public.products(name,slug,category,price_cents,stock_quantity) values ('Coral teste','coral-venda-teste','corais',10000,1) returning id`;
  const invalid=response();await handler({method:'POST',body:{items:[{productId:product.id,quantity:1},{productId:product.id,quantity:1}]}},invalid,{sql});
  assert.equal(invalid.code,422);
  const insufficient=response();await handler({method:'POST',body:{items:[{productId:product.id,quantity:2}]}},insufficient,{sql});
  assert.equal(insufficient.code,409);
  assert.equal((await sql`select count(*)::int as count from public.sales`)[0].count,0);
});
