import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase} from './test-db.js';
import {previewProductPublication,publishProductPublication} from './product-publication.js';
import {captionFor,templateText} from '../../../shared/instagram-publishing.js';

const env={IG_PUBLISH_ENABLED:'true',IG_ACCESS_TOKEN:'test',IG_BUSINESS_ID:'123',APP_URL:'https://loja.test'};
async function fixture(t){
  const database=await testDatabase();t.after(()=>database.close());
  const {sql}=database;
  const [product]=await sql`insert into products(name,slug,category,price_cents,image_url,stock_quantity)
    values ('Coral novo','coral-novo','corais',8900,'https://loja.test/coral.jpg',2) returning *`;
  return {sql,product};
}
const render=async()=>Buffer.from('jpeg');
const upload=async()=> 'https://loja.test/publicacao.jpg';

test('legenda personalizada sempre inclui o link do produto uma única vez',async t=>{
  const {product}=await fixture(t);
  const link='https://loja.test/produto/coral-novo?utm_source=instagram&utm_medium=organic_social';
  assert.equal(captionFor('Novo coral: {nome}',product,env.APP_URL),`Novo coral: Coral novo\n\nProduto na loja:\n${link}`);
  assert.equal(captionFor('Conheça: {link}',product,env.APP_URL),`Conheça:\n\n${link}`);
  assert.equal(templateText('Novo coral disponível',product,env.APP_URL),'Novo coral disponível');
});

test('prévia de novidade usa dados atuais e não envia nada ao Instagram',async t=>{
  const {sql,product}=await fixture(t);
  const feed=await previewProductPublication({sql,env,productId:product.id,format:'feed',preset:'novidade',render});
  assert.match(feed.image,/^data:image\/jpeg;base64,/);
  assert.match(feed.caption,/Coral novo/);
  assert.match(feed.caption,/Novo animal disponível/);
  assert.match(feed.caption,/utm_source=instagram/);
  assert.match(feed.productLink,/\/produto\/coral-novo\?utm_source=instagram/);
  assert.equal(feed.fingerprint.length,64);
  const story=await previewProductPublication({sql,env,productId:product.id,format:'story',preset:'colecao',render});
  assert.equal(story.caption,null);
  assert.match(story.productLink,/\/produto\/coral-novo/);
  await sql`update products set stock_quantity=0 where id=${product.id}`;
  await assert.rejects(()=>previewProductPublication({sql,env,productId:product.id,format:'feed',preset:'novidade',render}),/estoque/);
});

test('publicação manual só envia uma vez, mesmo com pedido repetido',async t=>{
  const {sql,product}=await fixture(t);
  const preview=await previewProductPublication({sql,env,productId:product.id,format:'feed',preset:'novidade',render});
  let created=0,published=0;
  const provider={profile:async()=>({username:'valentefish'}),create:async input=>{created++;assert.match(input.caption,/Coral novo/);assert.match(input.caption,/https:\/\/loja\.test\/produto\/coral-novo\?utm_source=instagram/);return 'container';},
    status:async()=> 'FINISHED',publish:async()=>{published++;return 'media-id';}};
  const input={sql,env,productId:product.id,format:'feed',preset:'novidade',requestId:randomUUID(),expectedFingerprint:preview.fingerprint,
    provider,render,upload};
  const first=await publishProductPublication(input);
  const repeat=await publishProductPublication(input);
  assert.equal(first.status,'published');assert.equal(repeat.alreadyPublished,true);
  assert.equal(created,1);assert.equal(published,1);
  assert.equal((await sql`select count(*)::int as total from ig_publish_jobs where product_id=${product.id}`)[0].total,1);
});

test('mudança de preço e conta errada impedem o envio; processamento retoma sem criar outra mídia',async t=>{
  const {sql,product}=await fixture(t);
  const preview=await previewProductPublication({sql,env,productId:product.id,format:'story',preset:'destaque',render});
  const input={sql,env,productId:product.id,format:'story',preset:'destaque',requestId:randomUUID(),expectedFingerprint:preview.fingerprint,render,upload};
  await assert.rejects(()=>publishProductPublication({...input,provider:{profile:async()=>({username:'outraconta'})}}),/valentefish/);
  await sql`update products set price_cents=9000 where id=${product.id}`;
  await assert.rejects(()=>publishProductPublication(input),/nova prévia/);
  const updated=await previewProductPublication({sql,env,productId:product.id,format:'story',preset:'destaque',render});
  let created=0,checked=0,published=0;
  const provider={profile:async()=>({username:'valentefish'}),create:async data=>{created++;assert.equal(data.caption,null);return 'story-container';},
    status:async()=>++checked===1?'IN_PROGRESS':'FINISHED',publish:async()=>{published++;return 'story-media';}};
  const ready={...input,expectedFingerprint:updated.fingerprint,provider};
  assert.equal((await publishProductPublication(ready)).status,'processing');
  assert.equal((await publishProductPublication(ready)).status,'published');
  assert.equal(created,1);assert.equal(published,1);
});

test('falha sem confirmação da Meta não provoca reenvio automático',async t=>{
  const {sql,product}=await fixture(t);
  const preview=await previewProductPublication({sql,env,productId:product.id,format:'feed',preset:'novidade',render});
  let attempts=0;
  const provider={profile:async()=>({username:'valentefish'}),create:async()=> 'container',status:async()=> 'FINISHED',
    publish:async()=>{attempts++;throw new Error('sem resposta');}};
  const input={sql,env,productId:product.id,format:'feed',preset:'novidade',requestId:randomUUID(),expectedFingerprint:preview.fingerprint,
    provider,render,upload};
  assert.equal((await publishProductPublication(input)).status,'uncertain');
  assert.equal((await publishProductPublication(input)).status,'uncertain');
  assert.equal(attempts,1);
});

test('recusa HTTP da Meta aparece no histórico como falha confirmada',async t=>{
  const {sql,product}=await fixture(t);
  const preview=await previewProductPublication({sql,env,productId:product.id,format:'feed',preset:'coral',render});
  const provider={profile:async()=>({username:'valentefish'}),create:async()=>{throw new Error('Instagram recusou a operação (HTTP 400)')}};
  const result=await publishProductPublication({sql,env,productId:product.id,format:'feed',preset:'coral',requestId:randomUUID(),
    expectedFingerprint:preview.fingerprint,provider,render,upload});
  assert.equal(result.status,'failed');
  assert.match(result.error,/HTTP 400/);
  assert.match((await sql`select error_message from ig_publish_jobs where product_id=${product.id}`)[0].error_message,/HTTP 400/);
});

test('vídeo do produto é enviado uma vez como Story silencioso',async t=>{
  const {sql,product}=await fixture(t);
  await sql`update products set media=${sql.json([{kind:'video',url:'https://loja.test/coral.mp4'}])} where id=${product.id}`;
  const preview=await previewProductPublication({sql,env,productId:product.id,format:'story',preset:'coral',mediaType:'video',render:async()=>{throw new Error('Não deve renderizar imagem')}});
  assert.equal(preview.videoUrl,'https://loja.test/coral.mp4');assert.equal(preview.image,null);
  let transcodes=0,created=0,published=0;
  const options={sql,env,productId:product.id,format:'story',preset:'coral',mediaType:'video',requestId:randomUUID(),expectedFingerprint:preview.fingerprint,
    transcode:async()=>{transcodes++;return Buffer.from('mp4 silencioso')},uploadVideo:async()=> 'https://loja.test/sem-som.mp4',
    provider:{profile:async()=>({username:'valentefish'}),create:async input=>{created++;assert.equal(input.mediaType,'video');assert.equal(input.caption,null);return 'container'},
      status:async()=> 'FINISHED',publish:async()=>{published++;return 'media'}}};
  assert.equal((await publishProductPublication(options)).status,'published');
  assert.equal((await publishProductPublication(options)).alreadyPublished,true);
  assert.equal(transcodes,1);assert.equal(created,1);assert.equal(published,1);
});
