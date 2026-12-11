import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRequest,buildCheckRequest,draftProduct,safeSources,DEFAULT_MODEL} from './productDraft.js';
import {testDatabase} from '../instagram/test-db.js';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const catalog={
  categories:[{id:'c1',slug:'peixes',name:'Peixes',description:''},{id:'c2',slug:'corais',name:'Corais',description:'Corais de recife'}],
  products:[{name:'Peixe-palhaço Ocellaris',description:'Clássico do aquário marinho...',badge:'Quarentenado',categoria:'peixes'}],
  names:[{name:'Coral Dendronephthya Rosa',categoria:'corais',resumo:'Dendronephthya sp., coral mole...'},{name:'Peixe-palhaço Ocellaris',categoria:'peixes',resumo:'Amphiprion ocellaris'}],
  memory:[{product_name:'Coral Dendronephthya Rosa',category:'corais',scientific_name:'Dendronephthya sp.',popular_names:['coral árvore'],rj_names:['dendro rosa'],confirmed_notes:'coral mole'}]
};
const reply=(json,extra={})=>({model:DEFAULT_MODEL,status:'completed',output_text:JSON.stringify(json),output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json),annotations:extra.annotations||[]}]}],...extra});
const draftJson=(over={})=>({caracteristicas_observadas:'corpo oval amarelo',candidatos_descartados:'Centropyge: boca diferente',identificacao:'Zebrasoma flavescens',
  nome:'Tang Amarelo',categoria:'peixes',descricao:'Zebrasoma flavescens...',selo:'Quarentenado',confianca:'alta',observacoes:'',fontes:['https://www.fishbase.se/summary/6015'],relacionados:[],...over});
const ok={compativel:true,divergencias:'',alternativa:''};
// Responde na ordem: 1ª chamada = rascunho, 2ª = conferência
const fakeClient=(...responses)=>{const calls=[];return {calls,responses:{create:async params=>{calls.push(params);const r=responses[calls.length-1];if(r instanceof Error) throw r;return typeof r==='function'?r(params):r;}}};};

test('categorias novas chegam ao formulário pela identificação da foto, mesmo com persona personalizada',async()=>{
  const categories=[...catalog.categories,...['sais','substratos','anemonas'].map(slug=>({id:`id-${slug}`,slug,name:slug}))];
  for(const [categoria,nome,identificacao] of [
    ['sais','Sal Red Sea Coral Pro 7 kg','Red Sea Coral Pro Salt'],
    ['substratos','Areia de aragonita','Aragonita para aquário'],
    ['anemonas','Anêmona Bubble Tip','Entacmaea quadricolor']
  ]){
    const client=fakeClient(reply(draftJson({categoria,nome,nome_comercial:nome,identificacao,ponta_do_tentaculo:'nao_se_aplica'})),reply(ok));
    const draft=await draftProduct({images:['https://loja.test/produto.jpg'],client,catalog:{...catalog,categories},env:{AI_PRODUCT_PERSONA:'Persona personalizada'}});
    assert.equal(draft.categoryId,`id-${categoria}`);
    assert.equal(draft.categorySlug,categoria);
    assert.ok(client.calls[0].text.format.schema.properties.categoria.enum.includes(categoria));
    assert.match(client.calls[0].instructions,/Classificação obrigatória/);
    assert.match(client.calls[0].instructions,/Stone Fix/);
    assert.match(client.calls[0].instructions,/Ricordea e Mushrooms continuam em corais/);
    assert.match(client.calls[1].input[0].content.at(-1).text,new RegExp(`Categoria proposta: ${categoria}`));
    if(categoria==='anemonas') assert.equal(draft.confidence,'media');
  }
});

test('categoria divergente na conferência pede revisão com confiança baixa',async()=>{
  const client=fakeClient(reply(draftJson()),reply({compativel:false,divergencias:'É sal marinho; a categoria correta é sais.',alternativa:'Sal marinho'}));
  const draft=await draftProduct({images:['https://loja.test/produto.jpg'],client,catalog});
  assert.equal(draft.confidence,'baixa');
  assert.match(draft.notes,/categoria correta é sais/);
});

test('rascunho: pesquisa na web, manda fotos + catálogo e confere numa segunda análise',async()=>{
  const client=fakeClient(reply(draftJson(),{annotations:[{type:'url_citation',url:'https://reeflifesurvey.com/x'}]}),reply(ok));
  const draft=await draftProduct({images:['https://x.supabase.co/a.jpg','http://inseguro/b.jpg','https://x.supabase.co/c.jpg'],notes:'chegou hoje',client,catalog});
  assert.deepEqual({name:draft.name,categoryId:draft.categoryId,confidence:draft.confidence,verified:draft.verified,identification:draft.identification},
    {name:'Tang Amarelo',categoryId:'c1',confidence:'media',verified:true,identification:'Zebrasoma flavescens'});
  assert.deepEqual(draft.sources,[{url:'https://www.fishbase.se/summary/6015',host:'fishbase.se'},{url:'https://reeflifesurvey.com/x',host:'reeflifesurvey.com'}],'fontes do modelo + citações da busca');
  const [first,second]=client.calls;
  assert.deepEqual(first.tools,[{type:'web_search'}]);
  assert.deepEqual(first.input[0].content.filter(b=>b.type==='input_image').map(b=>b.image_url),['https://x.supabase.co/a.jpg','https://x.supabase.co/c.jpg'],'só URLs https');
  assert.match(first.input[0].content.at(-1).text,/chegou hoje/);
  assert.match(first.instructions,/Peixe-palhaço Ocellaris/,'usa o catálogo como exemplo de estilo');
  assert.match(first.instructions,/Pesquise cada candidato/);
  assert.match(first.instructions,/ofertas parecidas/);
  assert.match(first.instructions,/"nome" é o nome popular em português/);
  assert.match(first.input[0].content.at(-1).text,/nome comercial/);
  assert.deepEqual(first.text.format.schema.properties.categoria.enum,['peixes','corais']);
  assert.ok(first.text.format.schema.required.includes('nome_comercial'));
  assert.ok(first.text.format.schema.required.includes('ofertas'));
  assert.ok(first.text.format.schema.required.includes('ponta_do_tentaculo'));
  assert.match(first.instructions,/esferica: tentáculo longo com uma bola na ponta/);
  assert.match(second.instructions,/Ponta redonda não é âncora/);
  assert.match(second.input[0].content.at(-1).text,/Zebrasoma flavescens/,'conferência recebe só a identificação');
  assert.equal(second.tools,undefined);
});

test('nome escrito nas dicas prevalece sobre o nome sugerido pela IA',async()=>{
  for(const line of ['Nome: Cirurgião Amarelo RJ','Nome do anúncio: Cirurgião Amarelo RJ','O nome é Cirurgião Amarelo RJ']){
    const client=fakeClient(reply(draftJson({nome:'Tang Amarelo'})),reply(ok));
    const draft=await draftProduct({images:['https://loja.test/fish.png'],notes:`${line}\nTamanho M`,client,catalog});
    assert.equal(draft.name,'Cirurgião Amarelo RJ');
    assert.match(client.calls[0].instructions,/nome indicado nas dicas/);
    assert.match(client.calls[0].input[0].content.at(-1).text,/Cirurgião Amarelo RJ/);
  }
});

test('título e descrição usam o nome comercial das ofertas, não só o científico',async()=>{
  const client=fakeClient(reply(draftJson({
    identificacao:'Ricordea florida',nome:'Ricordea Florida',nome_comercial:'Coral Ricordea',categoria:'corais',
    descricao:'Coral mole de pólipos grandes, com pontas amarelas.',
    ofertas:[
      {titulo:'Coral Ricordea Florida',loja:'AquaRio',url:'https://aquario.example/ricordea'},
      {titulo:'Ricordea',loja:'ML',url:'javascript:alert(1)'},
      {titulo:'',loja:'Sem título',url:'https://aquario.example/vazio'}
    ]
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.name,'Coral Ricordea');
  assert.equal(draft.description,'Coral Ricordea (Ricordea florida). Coral mole de pólipos grandes, com pontas amarelas.');
  assert.deepEqual(draft.offers,[{title:'Coral Ricordea Florida',store:'AquaRio',url:'https://aquario.example/ricordea'}]);
});

test('descrição que já traz nome comercial e científico não é reescrita',async()=>{
  const descricao='Coral Ricordea (Ricordea florida) é um coral mole de pólipos grandes.';
  const client=fakeClient(reply(draftJson({
    identificacao:'Ricordea florida',nome:'Ricordea Florida',nome_comercial:'Coral Ricordea',categoria:'corais',descricao
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.description,descricao);
});

test('sem nome comercial distinto, o título científico pede revisão',async()=>{
  const client=fakeClient(reply(draftJson({
    identificacao:'Ricordea florida',nome:'Ricordea Florida',nome_comercial:'Ricordea Florida',categoria:'corais',
    descricao:'Ricordea florida é um coral mole.'
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.name,'Ricordea Florida');
  assert.equal(draft.description,'Ricordea florida é um coral mole.');
  assert.match(draft.notes,/nome comercial/);
});

test('ponta esférica de coral não vira âncora por causa de anúncio',async()=>{
  const names=[{name:'Coral Torch Amarelo',categoria:'corais',resumo:'Euphyllia glabrescens'}];
  const client=fakeClient(reply(draftJson({
    categoria:'corais',identificacao:'Euphyllia paraancora',nome:'Coral Âncora Amarelo',nome_comercial:'Coral Âncora Amarelo',
    ponta_do_tentaculo:'esferica',descricao:'Coral Âncora (Euphyllia paraancora) tem tentáculos longos com ponta redonda.',
    ofertas:[{titulo:'Coral Euphyllia Ancora',loja:'AquarioMar',url:'https://loja.example/ancora'}]
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog:{...catalog,names}});
  assert.equal(draft.name,'Coral Torch Amarelo');
  assert.equal(draft.identification,'Euphyllia glabrescens');
  assert.match(draft.description,/Coral Torch Amarelo/);
  assert.match(draft.description,/Euphyllia glabrescens/);
  assert.doesNotMatch(draft.description,/paraancora|âncora|\bancora\b/i);
  assert.deepEqual(draft.offers,[]);
  assert.match(draft.notes,/Nome de outro grupo foi descartado/);
  assert.match(draft.notes,/Ofertas de outro grupo foram ignoradas/);
  assert.match(client.calls[1].input[0].content.at(-1).text,/Euphyllia glabrescens/);
});

test('torch já certo e peixe com ponta marcada não são reescritos',async()=>{
  const torch=fakeClient(reply(draftJson({
    categoria:'corais',identificacao:'Euphyllia glabrescens',nome:'Coral Torch Amarelo',nome_comercial:'Coral Torch Amarelo',ponta_do_tentaculo:'esferica'
  })),reply(ok));
  assert.equal((await draftProduct({images:['https://a/b.jpg'],client:torch,catalog})).name,'Coral Torch Amarelo');
  const fish=fakeClient(reply(draftJson({ponta_do_tentaculo:'esferica',nome:'Tang Amarelo',nome_comercial:'Tang Amarelo'})),reply(ok));
  assert.equal((await draftProduct({images:['https://a/b.jpg'],client:fish,catalog})).name,'Tang Amarelo');
});

test('nome indicado nas dicas prevalece mesmo quando a ponta muda o grupo',async()=>{
  const client=fakeClient(reply(draftJson({
    categoria:'corais',identificacao:'Euphyllia paraancora',nome:'Coral Âncora',nome_comercial:'Coral Âncora',ponta_do_tentaculo:'esferica'
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],notes:'Nome: Coral Torch Gold',client,catalog});
  assert.equal(draft.name,'Coral Torch Gold');
  assert.equal(draft.identification,'Euphyllia glabrescens');
});

test('zoanthus informado na dica não vira Elegance pela ponta do tentáculo',async()=>{
  const client=fakeClient(reply(draftJson({
    categoria:'corais',identificacao:'Catalaphyllia jardinei',nome:'Coral Elegance',nome_comercial:'Coral Elegance',
    ponta_do_tentaculo:'polipo_unico',caracteristicas_observadas:'colônia de zoantídeos com boca amarela',
    descricao:'Coral Elegance (Catalaphyllia jardinei) com vários pólipos.',
    ofertas:[{titulo:'Zoanthus Orange Mandarim',loja:'Aquarium Reef',url:'https://loja.example/zoanthus'}]
  })),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],notes:'Zoanthus Orange mandarim',client,catalog});
  assert.equal(draft.name,'Zoanthus Orange mandarim');
  assert.equal(draft.identification,'Zoanthus');
  assert.doesNotMatch(draft.description,/elegance|catalaphyllia|jardinei/i);
  assert.equal(draft.offers[0].title,'Zoanthus Orange Mandarim');
  assert.doesNotMatch(draft.notes,/define Elegance/);
});

test('conferência divergente desfaz a troca de grupo pela ponta',async()=>{
  const client=fakeClient(reply(draftJson({
    categoria:'corais',identificacao:'Euphyllia paraancora',nome:'Coral Âncora',nome_comercial:'Coral Âncora',ponta_do_tentaculo:'esferica'
  })),reply({compativel:false,divergencias:'a ponta não é uma bola.',alternativa:'Hammer'}));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.name,'Coral Âncora');
  assert.equal(draft.identification,'Euphyllia paraancora');
  assert.equal(draft.confidence,'baixa');
});

test('nome científico nas dicas não substitui o nome do anúncio',async()=>{
  const client=fakeClient(reply(draftJson()),reply(ok));
  const draft=await draftProduct({images:['https://loja.test/fish.png'],notes:'Nome científico: Zebrasoma flavescens',client,catalog});
  assert.equal(draft.name,'Tang Amarelo');
});

test('rascunho: reconhece o mesmo animal em outra cor e só aceita produtos que existem no banco',async()=>{
  const client=fakeClient(reply(draftJson({nome:'Coral Dendronephthya Amarelo',identificacao:'Dendronephthya sp.',categoria:'corais',relacionados:['coral dendronephthya rosa','Produto Inventado']})),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.name,'Coral Dendronephthya Amarelo');
  assert.deepEqual(draft.related,['Coral Dendronephthya Rosa']);
  const instr=client.calls[0].instructions;
  assert.match(instr,/Produtos já cadastrados[\s\S]*Coral Dendronephthya Rosa \[corais\] — Dendronephthya sp/);
  assert.match(instr,/preserve o nome-base aprovado/);
  assert.match(instr,/nomes usados no RJ confirmados pela equipe: dendro rosa/);
  assert.ok(client.calls[0].text.format.schema.required.includes('relacionados'));
});
test('cor semelhante não associa espécies diferentes sem memória aprovada',async()=>{
  const client=fakeClient(reply(draftJson({nome:'Coral Amarelo',identificacao:'Dendronephthya hemprichi',categoria:'corais',relacionados:['Coral Dendronephthya Rosa']})),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.deepEqual(draft.related,[]);
  assert.match(draft.notes,/ainda não confirmada/);
});

test('espécie animal sem confirmação na memória não recebe confiança alta',async()=>{
  const client=fakeClient(reply(draftJson({identificacao:'Zebrasoma xanthurum',nome:'Tang-bico Amarelo'})),reply(ok));
  const draft=await draftProduct({images:['https://loja.test/fish.png'],client,catalog});
  assert.equal(draft.confidence,'media');
  assert.match(draft.notes,/Identificação sem confirmação na memória da loja/);
});

test('nota da IA não pode inventar confirmação da memória da loja',async()=>{
  const client=fakeClient(reply(draftJson({observacoes:'Nome popular confirmado pela memória da loja como nome do RJ. Verifique a foto.'})),reply(ok));
  const draft=await draftProduct({images:['https://loja.test/fish.png'],client,catalog});
  assert.doesNotMatch(draft.notes,/confirmado pela memória da loja/);
  assert.match(draft.notes,/Verifique a foto/);
});
test('fotos reais do catálogo entram na análise e na conferência em ordem',async()=>{
  const files=['product-fish-yellow.png','product-fish-clown.png'];
  for(const file of files){
    const bytes=await readFile(new URL(`../../../public/store/${file}`,import.meta.url));
    assert.equal((await sharp(bytes).metadata()).format,'png');
  }
  const images=files.map(file=>`https://loja.test/store/${file}`);
  const client=fakeClient(reply(draftJson()),reply(ok));
  await draftProduct({images,client,catalog});
  for(const request of client.calls) assert.deepEqual(request.input[0].content.filter(x=>x.type==='input_image').map(x=>x.image_url),images);
});

test('foto do catálogo com caminho relativo chega à IA como URL HTTPS da loja',async()=>{
  const client=fakeClient(reply(draftJson()),reply(ok));
  await draftProduct({images:['/store/product-fish-yellow.png','//site-externo.test/foto.png'],client,catalog,env:{APP_URL:'https://loja.test'}});
  for(const request of client.calls) assert.deepEqual(request.input[0].content.filter(x=>x.type==='input_image').map(x=>x.image_url),
    ['https://loja.test/store/product-fish-yellow.png']);
});

test('rascunho: conferência divergente derruba a confiança e explica o que conferir',async()=>{
  const client=fakeClient(reply(draftJson({identificacao:'Cantherhines macrocerus',nome:'Peixe-porco Maculado'})),
    reply({compativel:false,divergencias:'boca em bico e corpo verde-turquesa não batem com peixe-porco.',alternativa:'peixe-papagaio (Scaridae)'}));
  const draft=await draftProduct({images:['https://a/b.jpg'],client,catalog});
  assert.equal(draft.confidence,'baixa');
  assert.equal(draft.verified,false);
  assert.match(draft.notes,/divergências: boca em bico.*Pode ser: peixe-papagaio/);
});

test('rascunho: se a conferência falhar, segue com aviso e sem confiança alta',async()=>{
  const draft=await draftProduct({images:['https://a/b.jpg'],client:fakeClient(reply(draftJson()),new Error('timeout')),catalog});
  assert.equal(draft.confidence,'media');
  assert.equal(draft.verified,null);
  assert.match(draft.notes,/Não foi possível fazer a conferência/);
});

test('rascunho: fontes inválidas ou perigosas não viram link',()=>{
  assert.deepEqual(safeSources(['javascript:alert(1)','https://','nada','data:text/html,x','https://ok.org/a','https://ok.org/a']),[{url:'https://ok.org/a',host:'ok.org'}]);
});

test('rascunho: modelo e persona vêm de variáveis próprias',()=>{
  const env={AI_PRODUCT_MODEL:'gpt-5',AI_PRODUCT_PERSONA:'Persona da loja'};
  const req=buildRequest({images:['https://a/b.jpg'],catalog,env});
  assert.equal(req.model,'gpt-5');
  assert.match(req.instructions,/^Persona da loja/);
  assert.match(req.instructions,/Como identificar/,'método de checagem continua mesmo com persona própria');
  assert.equal(buildCheckRequest({images:['https://a/b.jpg'],draft:draftJson(),env}).model,'gpt-5');
});

test('rascunho: erros claros para foto ausente, chave ausente, recusa, corte e JSON quebrado',async()=>{
  await assert.rejects(draftProduct({images:[],client:fakeClient(),catalog}),/pelo menos uma foto/);
  await assert.rejects(draftProduct({images:['https://a/b.jpg'],env:{},catalog}),/OPENAI_API_KEY/);
  await assert.rejects(draftProduct({images:['https://a/b.jpg'],client:fakeClient({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'não'}]}]}),catalog}),/não conseguiu processar/);
  await assert.rejects(draftProduct({images:['https://a/b.jpg'],client:fakeClient({status:'incomplete',output:[]}),catalog}),/incompleta/);
  await assert.rejects(draftProduct({images:['https://a/b.jpg'],client:fakeClient({status:'completed',output_text:'{quebrado',output:[]}),catalog}),/formato inesperado/);
});

test('rascunho: lê categorias e exemplos do banco real',async t=>{
  const database=await testDatabase();t.after(()=>database.close());const {sql}=database;
  const client=fakeClient(params=>reply(draftJson({categoria:params.text.format.schema.properties.categoria.enum[0],observacoes:'conferir espécie'})),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],sql,client});
  assert.ok(draft.categoryId,'categoria do banco');
  assert.match(draft.notes,/Identificação sem confirmação na memória da loja.*conferir espécie/);
});
test('memória aprovada persiste nomes populares e entra no contexto da foto',async t=>{
  const database=await testDatabase();t.after(()=>database.close());const {sql}=database;
  const [product]=await sql`select id from public.products where category='peixes' limit 1`;
  await sql`insert into public.animal_memory(product_id,scientific_name,popular_names,confirmed_notes)
    values (${product.id},'Zebrasoma flavescens',${['tang amarelo','cirurgião amarelo']},'Nome confirmado pela equipe')`;
  const client=fakeClient(reply(draftJson()),reply(ok));
  const draft=await draftProduct({images:['https://a/b.jpg'],sql,client});
  assert.equal(draft.confidence,'alta');
  assert.match(client.calls[0].instructions,/tang amarelo, cirurgião amarelo/);
  assert.match(client.calls[0].instructions,/Nome confirmado pela equipe/);
});
