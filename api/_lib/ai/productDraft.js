import OpenAI from 'openai';
import {db} from '../db.js';

// Gera um rascunho de produto a partir das fotos, seguindo o estilo do catálogo atual.
// Duas etapas: (1) identifica o animal, pesquisa ofertas parecidas e escreve o cadastro
// com o nome comercial; (2) uma análise independente confere se a foto bate com a espécie.
// Só preenche o formulário do admin: quem publica é a pessoa, depois de revisar.
export const DEFAULT_MODEL='gpt-4.1-mini';
const MAX_IMAGES=5;
const CATALOG_SAMPLE=40;
const CATALOG_NAMES=300;

// Persona padrão; poderá ser sobrescrita fora do código (env AI_PRODUCT_PERSONA).
const PERSONA=`Você cadastra produtos na Valente Fish, loja de aquarismo marinho no Rio de Janeiro (peixes, corais, invertebrados, rações, filtragem, tratamentos e equipamentos).
Escreva em português do Brasil, no mesmo tom e formato das descrições do catálogo que você recebe.
Para animais, inclua nome popular e científico, tamanho adulto, temperamento, compatibilidade com recifes e cuidados básicos (alimentação, iluminação e fluxo para corais).
Para equipamentos e insumos, descreva para que serve, como usar e o que vem na embalagem, só com o que dá para ver nas fotos, nas observações ou em fontes confiáveis do fabricante.
Nunca invente preço, estoque, garantia ou especificação técnica. Se não tiver certeza da espécie ou do modelo, diga isso em "observacoes" e use um nome genérico.`;

// Método de identificação: fixo no código porque é o que garante a checagem, não o tom.
const METHOD=`Como identificar (siga na ordem, antes de escrever):
1. Descreva o que a foto mostra de fato: formato do corpo, boca (bico, lábios, focinho), nadadeiras, padrão e cores, tamanho aparente. Para corais: forma da colônia, pólipos e, sobretudo, a ponta do tentáculo. Para equipamentos: marca, modelo e textos visíveis na embalagem.
1b. Em coral, grave "ponta_do_tentaculo" antes de pesquisar. A forma da ponta decide o grupo; oferta nenhuma troca essa decisão:
- esferica: tentáculo longo com uma bola na ponta. É Torch (Euphyllia glabrescens). Ponta amarela com base laranja continua sendo Torch.
- martelo: ponta em T ou martelo. É Hammer (Euphyllia ancora).
- ancora: ponta achatada em âncora, sem bola. Na loja o título é Hammer (Euphyllia ancora), não "Coral Âncora".
- ramificada: vários botões curtos no mesmo ramo. É Frog (Euphyllia divisa).
- polipo_unico: um só pólipo carnudo. É Elegance (Catalaphyllia jardinei).
- nao_se_aplica: peixe, outro invertebrado, equipamento ou coral sem esse tipo de tentáculo.
Lojas misturam Euphyllia ancora, paraancora e glabrescens. Anúncio de âncora não transforma ponta redonda em âncora. O grupo (Torch, Hammer, Frog ou Elegance) importa mais do que acertar a cor do nome comercial.
2. Liste de 2 a 3 candidatos plausíveis (família, gênero, espécie ou modelo).
3. Pesquise cada candidato na web (FishBase, Reef Life Survey, WoRMS, LiveAquaria, site do fabricante) e compare os traços diagnósticos documentados com o que você descreveu no passo 1.
4. Escolha o candidato cujos traços batem com a foto. Se nenhum bater bem, desça para o nível que você consegue afirmar (ex.: "peixe-papagaio (Scaridae)") e use confiança baixa.
5. Use nos fatos da descrição (tamanho, temperamento, cuidados) só o que as fontes confirmam, e liste as URLs consultadas em "fontes".
6. Pesquise ofertas parecidas à venda, principalmente para peixes, corais e invertebrados. Busque lojas de aquarismo do Brasil, Mercado Livre e catálogos como LiveAquaria. Em coral, pesquise só o grupo já decidido pela ponta (Torch, Hammer, Frog ou Elegance). Abra de 3 a 6 anúncios reais desse grupo e registre em "ofertas" o título, a loja e a URL. Ignore anúncio de outro grupo. Una os títulos só para a cor ou o complemento do nome; a oferta não muda Torch para Hammer, Frog ou Elegance. Não copie preço, estoque nem texto de anúncio.
7. O campo "nome" é o nome popular em português, como o cliente procura na loja (ex.: "Peixe-palhaço Ocellaris", "Coral Cérebro Verde", "Tang Amarelo", "Coral Ricordea"), nunca só o nome científico. "nome_comercial" repete esse mesmo nome de vitrine. O nome científico vai em "identificacao" e na primeira frase da descrição, entre parênteses. Errado: título "Ricordea Florida" para a espécie Ricordea florida. Se as lojas do Brasil usarem um nome e as de fora outro, use o do Brasil e cite o outro em "observacoes". Para nomes falados no RJ, priorize os que a equipe marcou na memória como regionais. Se não houver nome regional confirmado, sugira em "observacoes" um nome possível para revisão, com fonte; não o afirme como uso regional estabelecido.
8. Confira a lista de produtos já cadastrados. Cor diferente não prova que é a mesma espécie, sobretudo para corais. Reaproveite o nome-base e fatos de um animal da memória somente quando os traços diagnósticos da foto e o nome científico confirmado forem compatíveis. Se a memória só confirmar gênero ou família, não eleve a identificação a espécie. Liste em "relacionados" apenas produtos cujo vínculo seja sustentado; se houver dúvida, deixe a relação em "observacoes" para revisão. Para variações confirmadas da mesma espécie, preserve o nome-base aprovado e troque apenas o descritor de cor/variação.
9. Se houver um nome indicado nas dicas como "Nome: ..." ou "Nome do anúncio: ...", use exatamente esse nome no campo "nome" e em "nome_comercial". O nome indicado é um rótulo da loja, não prova da identificação científica; se houver divergência com a foto, avise em "observacoes". A descrição ainda cita o nome científico.`;

const CATEGORY={type:'string',description:'Slug da categoria mais adequada'};
const DRAFT_SCHEMA={
  type:'object',
  additionalProperties:false,
  required:['caracteristicas_observadas','ponta_do_tentaculo','candidatos_descartados','identificacao','nome','nome_comercial','categoria','descricao','ofertas','selo','confianca','observacoes','fontes'],
  properties:{
    caracteristicas_observadas:{type:'string',description:'O que a foto mostra (passo 1)'},
    ponta_do_tentaculo:{type:'string',enum:['esferica','martelo','ancora','ramificada','polipo_unico','nao_se_aplica'],description:'Forma da ponta do tentáculo. esferica=Torch, martelo ou ancora=Hammer, ramificada=Frog, polipo_unico=Elegance, nao_se_aplica=não é um desses corais.'},
    candidatos_descartados:{type:'string',description:'Outros candidatos e por que foram descartados'},
    identificacao:{type:'string',description:'Nome científico (animais) ou marca/modelo (produtos) escolhido, ou o nível taxonômico seguro'},
    nome:{type:'string',description:'Título do anúncio: nome comercial/coloquial em português, como as lojas anunciam. Nunca apenas o nome científico.'},
    nome_comercial:{type:'string',description:'O mesmo nome de vitrine do campo nome, escolhido pela junção das ofertas parecidas.'},
    categoria:CATEGORY,
    descricao:{type:'string',description:'Descrição da página. A primeira frase traz o nome comercial e o científico entre parênteses, reunindo só cuidados em que fontes e ofertas concordam.'},
    ofertas:{type:'array',description:'Anúncios reais parecidos encontrados na web. Vazio se não houver oferta confiável.',items:{type:'object',additionalProperties:false,required:['titulo','loja','url'],properties:{titulo:{type:'string'},loja:{type:'string'},url:{type:'string'}}}},
    selo:{type:'string',description:'Selo curto (ex.: "Quarentenado", "Novidade") ou vazio'},
    confianca:{type:'string',enum:['alta','media','baixa'],description:'Confiança na identificação'},
    observacoes:{type:'string',description:'Avisos para quem vai revisar (dúvidas, o que conferir); vazio se nada'},
    fontes:{type:'array',items:{type:'string'},description:'URLs consultadas'},
    relacionados:{type:'array',items:{type:'string'},description:'Nomes exatos de produtos já cadastrados que são o mesmo animal/produto (outra cor, variação ou tamanho); vazio se nenhum'}
  }
};
DRAFT_SCHEMA.required.push('relacionados');
const CHECK_SCHEMA={
  type:'object',
  additionalProperties:false,
  required:['compativel','divergencias','alternativa'],
  properties:{
    compativel:{type:'boolean',description:'A foto é compatível com a identificação proposta?'},
    divergencias:{type:'string',description:'Traços da foto que não batem com a identificação; vazio se nenhum'},
    alternativa:{type:'string',description:'Identificação mais provável, se divergente; vazio se compatível'}
  }
};

export function draftSchema(categorySlugs){
  return {...DRAFT_SCHEMA,properties:{...DRAFT_SCHEMA.properties,categoria:{...CATEGORY,enum:categorySlugs}}};
}

export async function loadCatalog(sql=db()){
  const categories=await sql`select id,slug,name,description from public.categories where active=true order by sort_order,name`;
  const products=await sql`
    select p.name,p.description,p.badge,coalesce(c.slug,p.category) as categoria
    from public.products p left join public.categories c on c.id=p.category_id
    where p.active=true and length(p.description)>0
    order by p.updated_at desc limit ${CATALOG_SAMPLE}`;
  // Todos os nomes (inclusive ocultos), com o começo da descrição, para reconhecer o mesmo animal em outra cor.
  const names=await sql`
    select p.name,coalesce(c.slug,p.category) as categoria,left(p.description,140) as resumo
    from public.products p left join public.categories c on c.id=p.category_id
    order by p.name limit ${CATALOG_NAMES}`;
  const memory=await sql`select p.name as product_name,p.category,m.scientific_name,m.popular_names,m.rj_names,m.confirmed_notes
    from public.animal_memory m join public.products p on p.id=m.product_id
    order by m.updated_at desc limit 300`;
  return {categories,products,names,memory};
}

function catalogText({categories,products,names=[],memory=[]}){
  const cats=categories.map(c=>`- ${c.slug}: ${c.name}${c.description?` — ${c.description}`:''}`).join('\n');
  const items=products.map(p=>`### ${p.name} [${p.categoria}]${p.badge?` (selo: ${p.badge})`:''}\n${String(p.description).slice(0,600)}`).join('\n\n');
  const list=names.map(p=>`- ${p.name} [${p.categoria}]${p.resumo?` — ${String(p.resumo).replace(/\s+/g,' ').trim()}`:''}`).join('\n');
  const approved=memory.map(m=>`- ${m.product_name} [${m.category}]: ${m.scientific_name}; nomes populares: ${(m.popular_names||[]).join(', ')||'(nenhum)'}${m.rj_names?.length?`; nomes usados no RJ confirmados pela equipe: ${m.rj_names.join(', ')}`:''}${m.confirmed_notes?`; notas confirmadas: ${String(m.confirmed_notes).slice(0,400)}`:''}`).join('\n');
  return `Categorias disponíveis:\n${cats}\n\nMemória de animais aprovada pela equipe (nomes e identificação confirmados; compare sempre os traços da foto):\n${approved||'(ainda vazia)'}\n\nProdutos já cadastrados (use para manter os nomes consistentes):\n${list||'(nenhum)'}\n\nExemplos do catálogo atual (siga o estilo):\n\n${items||'(catálogo ainda sem descrições)'}`;
}

const imageParts=images=>images.map(url=>({type:'input_image',image_url:url,detail:'high'}));
const model=env=>env.AI_PRODUCT_MODEL||DEFAULT_MODEL;

function adNameFromNotes(notes){
  let name='';
  for(const line of String(notes).split(/\r?\n/)){
    const match=line.match(/^\s*(?:o\s+)?nome(?:\s+do\s+(?:an[uú]ncio|produto))?\s*(?:[:=]|é)\s*(.+?)\s*$/i);
    if(match) name=match[1].trim();
  }
  return name;
}

export function buildRequest({images,notes,catalog,env=process.env}){
  return {
    model:model(env),
    max_output_tokens:16000,
    instructions:`${env.AI_PRODUCT_PERSONA||PERSONA}\n\n${METHOD}\n\n${catalogText(catalog)}`,
    tools:[{type:'web_search'}],
    input:[{role:'user',content:[
      ...imageParts(images),
      {type:'input_text',text:`Identifique o animal ou produto das fotos, pesquise ofertas parecidas à venda e preencha o título e a descrição com o nome comercial/coloquial em português. O nome científico fica na identificação e também na descrição.${notes?`\nObservações de quem está cadastrando: ${notes}`:''}`}
    ]}],
    text:{format:{type:'json_schema',name:'produto',strict:true,schema:draftSchema(catalog.categories.map(c=>c.slug))}}
  };
}

// Segunda opinião sem o raciocínio da primeira: só a foto e a identificação proposta.
export function buildCheckRequest({images,draft,env=process.env}){
  return {
    model:model(env),
    max_output_tokens:4000,
    instructions:'Você é um revisor de identificação de animais marinhos e produtos de aquarismo. Compare traço a traço o que a foto mostra com as características conhecidas da identificação proposta (formato do corpo, boca, nadadeiras, padrão de cores, forma da colônia, marca/modelo). Em Euphyllia, a ponta do tentáculo decide: bola na ponta de tentáculo longo é Torch (Euphyllia glabrescens); ponta em T, martelo ou âncora é Hammer (Euphyllia ancora); botões curtos ramificados são Frog (Euphyllia divisa); um pólipo carnudo só é Elegance (Catalaphyllia jardinei). Ponta redonda não é âncora nem paraancora. Seja cético: marque incompatível se houver qualquer traço diagnóstico que não bate.',
    input:[{role:'user',content:[
      ...imageParts(images),
      {type:'input_text',text:`Identificação proposta: ${draft.identificacao||draft.nome}\nNome na loja: ${draft.nome}\nA foto é compatível?`}
    ]}],
    text:{format:{type:'json_schema',name:'conferencia',strict:true,schema:CHECK_SCHEMA}}
  };
}

const fail=(message,status)=>Object.assign(new Error(message),{status});

function parse(response){
  const parts=(response.output||[]).flatMap(item=>item.content||[]);
  if(parts.some(part=>part.type==='refusal')) throw fail('A IA não conseguiu processar essas fotos. Tente outras imagens.',422);
  if(response.status==='incomplete') throw fail('A resposta da IA ficou incompleta. Tente de novo.',502);
  try{return JSON.parse(response.output_text??parts.filter(p=>p.type==='output_text').map(p=>p.text).join(''));}
  catch{throw fail('A IA devolveu um formato inesperado. Tente de novo.',502);}
}

// URLs que a busca realmente retornou (citações), somadas às que o modelo listou.
function citedUrls(response){
  return (response.output||[]).flatMap(item=>item.content||[]).flatMap(part=>part.annotations||[])
    .filter(a=>a.type==='url_citation'&&a.url).map(a=>a.url);
}

// Saída do modelo vira link no admin: só URLs http(s) que realmente fazem parse, com o domínio já calculado.
export function safeSources(list){
  const seen=new Map();
  for(const value of list){
    try{
      const url=new URL(String(value));
      if((url.protocol==='https:'||url.protocol==='http:')&&url.hostname&&!seen.has(url.href)) seen.set(url.href,{url:url.href,host:url.hostname.replace(/^www\./,'')});
    }catch{}
  }
  return [...seen.values()].slice(0,8);
}

const foldName=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

// "Ricordea Florida" é o científico com maiúsculas, não um nome de vitrine.
export function isScientificLabel(name,scientific){
  const left=foldName(name);
  const right=foldName(scientific);
  if(!left||!right) return false;
  if(left===right) return true;
  const binomial=right.split(' ').slice(0,2).join(' ');
  return binomial.split(' ').filter(Boolean).length>=2&&left===binomial;
}

export const CORAL_TIPS={
  esferica:{group:'Torch',scientific:'Euphyllia glabrescens'},
  martelo:{group:'Hammer',scientific:'Euphyllia ancora'},
  ancora:{group:'Hammer',scientific:'Euphyllia ancora'},
  ramificada:{group:'Frog',scientific:'Euphyllia divisa'},
  polipo_unico:{group:'Elegance',scientific:'Catalaphyllia jardinei'}
};
const TIP_CONFLICT={
  Torch:/ancora|paraancora|hammer|divisa|frogspawn|\bfrog\b|elegance|jardinei|catalaphyllia|âncora/i,
  Hammer:/glabrescens|\btorch\b|divisa|frogspawn|\bfrog\b|elegance|jardinei|catalaphyllia/i,
  Frog:/glabrescens|\btorch\b|ancora|paraancora|hammer|elegance|jardinei|catalaphyllia|âncora/i,
  Elegance:/euphyllia|glabrescens|\btorch\b|ancora|hammer|divisa|frogspawn|\bfrog\b|âncora/i
};
const TIP_REPLACE={
  Torch:[
    [/euphyllia\s+paraancora/gi,'Euphyllia glabrescens'],
    [/euphyllia\s+ancora/gi,'Euphyllia glabrescens'],
    [/euphyllia\s+divisa/gi,'Euphyllia glabrescens'],
    [/catalaphyllia\s+jardinei/gi,'Euphyllia glabrescens'],
    [/coral\s+âncora/gi,'Coral Torch'],
    [/coral\s+ancora/gi,'Coral Torch'],
    [/coral\s+hammer/gi,'Coral Torch'],
    [/coral\s+frog/gi,'Coral Torch'],
    [/coral\s+elegance/gi,'Coral Torch']
  ],
  Hammer:[
    [/euphyllia\s+paraancora/gi,'Euphyllia ancora'],
    [/euphyllia\s+glabrescens/gi,'Euphyllia ancora'],
    [/euphyllia\s+divisa/gi,'Euphyllia ancora'],
    [/catalaphyllia\s+jardinei/gi,'Euphyllia ancora'],
    [/coral\s+torch/gi,'Coral Hammer'],
    [/coral\s+frog/gi,'Coral Hammer'],
    [/coral\s+elegance/gi,'Coral Hammer'],
    [/coral\s+âncora/gi,'Coral Hammer'],
    [/coral\s+ancora/gi,'Coral Hammer']
  ],
  Frog:[
    [/euphyllia\s+glabrescens/gi,'Euphyllia divisa'],
    [/euphyllia\s+paraancora/gi,'Euphyllia divisa'],
    [/euphyllia\s+ancora/gi,'Euphyllia divisa'],
    [/catalaphyllia\s+jardinei/gi,'Euphyllia divisa'],
    [/coral\s+torch/gi,'Coral Frog'],
    [/coral\s+hammer/gi,'Coral Frog'],
    [/coral\s+âncora/gi,'Coral Frog'],
    [/coral\s+ancora/gi,'Coral Frog'],
    [/coral\s+elegance/gi,'Coral Frog']
  ],
  Elegance:[
    [/euphyllia\s+glabrescens/gi,'Catalaphyllia jardinei'],
    [/euphyllia\s+paraancora/gi,'Catalaphyllia jardinei'],
    [/euphyllia\s+ancora/gi,'Catalaphyllia jardinei'],
    [/euphyllia\s+divisa/gi,'Catalaphyllia jardinei'],
    [/coral\s+torch/gi,'Coral Elegance'],
    [/coral\s+hammer/gi,'Coral Elegance'],
    [/coral\s+âncora/gi,'Coral Elegance'],
    [/coral\s+ancora/gi,'Coral Elegance'],
    [/coral\s+frog/gi,'Coral Elegance']
  ]
};
const COLOR_LABEL={amarelo:'Amarelo',amarela:'Amarelo',verde:'Verde',rosa:'Rosa',roxo:'Roxo',roxa:'Roxo',azul:'Azul',laranja:'Laranja',dourado:'Dourado',dourada:'Dourado',gold:'Gold',neon:'Neon',marrom:'Marrom',vermelho:'Vermelho',vermelha:'Vermelho'};

function colorLabel(text){
  const match=foldName(text).match(/\b(amarelo|amarela|verde|rosa|roxo|roxa|azul|laranja|dourado|dourada|gold|neon|marrom|vermelho|vermelha)\b/);
  return match?COLOR_LABEL[match[1]]:'';
}

function rewriteCoralText(text,group){
  let out=String(text||'');
  for(const [pattern,value] of TIP_REPLACE[group]||[]) out=out.replace(pattern,value);
  return out.replace(/[ ]{2,}/g,' ').trim();
}

function groupTitle(group,color,names){
  const known=(names||[]).map(item=>typeof item==='string'?item:item?.name).filter(Boolean);
  if(color){
    const exact=known.find(name=>foldName(name).includes(foldName(group))&&foldName(name).includes(foldName(color)));
    if(exact) return exact;
  }
  return ['Coral',group,color].filter(Boolean).join(' ');
}

// A ponta do tentáculo manda no grupo. Anúncio de outra Euphyllia não troca o título.
export function applyTipDiagnosis(draft,names=[]){
  const rule=CORAL_TIPS[draft?.ponta_do_tentaculo];
  if(!rule||draft?.categoria!=='corais') return {draft,adjusted:false};
  const group=rule.group;
  const titleBlob=`${draft.nome||''} ${draft.nome_comercial||''}`;
  const hasGroup=foldName(titleBlob).includes(foldName(group));
  const titleConflicts=TIP_CONFLICT[group].test(titleBlob);
  const idConflicts=TIP_CONFLICT[group].test(String(draft.identificacao||''));
  const sameId=foldName(draft.identificacao)===foldName(rule.scientific);
  if(hasGroup&&!titleConflicts&&sameId) return {draft,adjusted:false};
  const color=colorLabel(titleBlob);
  const nome=hasGroup&&!titleConflicts?String(draft.nome||'').trim():groupTitle(group,color,names);
  const descricao=rewriteCoralText(draft.descricao,group);
  const note=`A ponta do tentáculo define ${group} (${rule.scientific}).${titleConflicts||idConflicts?' Nome de outro grupo foi descartado.':''}`;
  return {draft:{...draft,nome,nome_comercial:nome,identificacao:rule.scientific,descricao,observacoes:[note,draft.observacoes].filter(Boolean).join(' ')},adjusted:true};
}

export function withoutScientificName(title,scientific){
  const name=String(title||'').trim();
  const sci=String(scientific||'').trim();
  if(!name||!sci) return name;
  const escaped=sci.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return name.replace(new RegExp(`\\(\\s*${escaped}\\s*\\)`,'ig'),' ').replace(/[ ]{2,}/g,' ').trim();
}

export function offerMatchesGroup(group,title){
  if(!group||!TIP_CONFLICT[group]) return true;
  return !TIP_CONFLICT[group].test(String(title||''));
}

export function tradeTitle(draft){
  const scientific=String(draft.identificacao||'').trim();
  const commercial=String(draft.nome_comercial||'').trim();
  const popular=String(draft.nome||'').trim();
  if(commercial&&!isScientificLabel(commercial,scientific)) return commercial;
  if(popular&&!isScientificLabel(popular,scientific)) return popular;
  return commercial||popular;
}

export function composeDescription(description,title,scientific){
  const text=String(description||'').trim();
  const trade=String(title||'').trim();
  const sci=String(scientific||'').trim();
  const has=value=>Boolean(value)&&foldName(text).includes(foldName(value));
  const parts=[];
  if(trade&&!has(trade)) parts.push(trade);
  if(sci&&!isScientificLabel(trade,sci)&&!has(sci)) parts.push(`(${sci})`);
  if(!parts.length) return text;
  const lead=parts.join(' ');
  return text?`${lead}. ${text}`:lead;
}

export function safeOffers(list){
  const seen=new Set();
  const offers=[];
  for(const item of Array.isArray(list)?list:[]){
    const title=String(item?.titulo||item?.title||'').replace(/\s+/g,' ').trim().slice(0,180);
    const store=String(item?.loja||item?.store||'').replace(/\s+/g,' ').trim().slice(0,80);
    let url='';
    try{
      const parsed=new URL(String(item?.url||''));
      if((parsed.protocol==='https:'||parsed.protocol==='http:')&&parsed.hostname) url=parsed.href;
    }catch{url='';}
    if(!title||!url||seen.has(url)) continue;
    seen.add(url);
    offers.push({title,store,url});
    if(offers.length===6) break;
  }
  return offers;
}

export async function draftProduct({images,notes='',sql,env=process.env,client,catalog}={}){
  const userNotes=String(notes).slice(0,1000);
  const requestedName=adNameFromNotes(userNotes);
  const urls=(Array.isArray(images)?images:[]).map(value=>{
    if(typeof value!=='string') return null;
    if(/^https:\/\//i.test(value)) return value;
    if(!/^\/(?![\\/])/.test(value)||!env.APP_URL) return null;
    try{
      const base=new URL(env.APP_URL);
      const url=new URL(value,base);
      return base.protocol==='https:'&&url.origin===base.origin?url.href:null;
    }catch{return null;}
  }).filter(Boolean).slice(0,MAX_IMAGES);
  if(!urls.length) throw fail('Envie pelo menos uma foto do produto',422);
  if(!client&&!env.OPENAI_API_KEY) throw fail('IA não configurada: falta OPENAI_API_KEY na Vercel',503);
  const data=catalog||await loadCatalog(sql);
  if(!data.categories.length) throw fail('Cadastre ao menos uma categoria antes',422);
  // Duas chamadas em sequência dentro do limite de 120 s da função: sem retentativa automática.
  const openai=client||new OpenAI({apiKey:env.OPENAI_API_KEY,timeout:55000,maxRetries:0});

  const response=await openai.responses.create(buildRequest({images:urls,notes:userNotes,catalog:data,env}));
  const parsed=parse(response);
  const diagnosed=applyTipDiagnosis(parsed,data.names);
  const draft=diagnosed.draft;
  const sources=safeSources([...(draft.fontes||[]),...citedUrls(response)]);

  let check=null;
  try{check=parse(await openai.responses.create(buildCheckRequest({images:urls,draft,env})));}
  catch{check=null;} // a conferência é complementar: se falhar, o rascunho segue marcado para revisão

  const category=data.categories.find(c=>c.slug===draft.categoria)||null;
  const scientific=String(draft.identificacao||'').trim().toLowerCase();
  const approvedSpecies=(data.memory||[]).filter(m=>String(m.scientific_name).trim().toLowerCase()===scientific);
  let confidence=draft.confianca;
  // A confirmação da memória é calculada do banco, nunca aceita da resposta do modelo.
  const modelNotes=String(draft.observacoes||'').trim().split(/(?<=[.!?])\s+/)
    .filter(sentence=>!/\bmem[oó]ria\b/i.test(sentence)).join(' ');
  const notesOut=[modelNotes];
  if(check&&!check.compativel){
    confidence='baixa';
    notesOut.unshift(`A conferência independente encontrou divergências: ${check.divergencias}${check.alternativa?` Pode ser: ${check.alternativa}.`:''}`);
  }else if(!check){
    notesOut.unshift('Não foi possível fazer a conferência independente; revise a identificação.');
    if(confidence==='alta') confidence='media';
  }
  if(['peixes','corais','invertebrados'].includes(category?.slug)&&!approvedSpecies.length){
    if(confidence==='alta') confidence='media';
    notesOut.unshift('Identificação sem confirmação na memória da loja; revise espécie e nome antes de salvar.');
  }

  // Só nomes que existem mesmo no banco (a IA não pode inventar "relacionados").
  const known=new Map((data.names||[]).map(p=>[p.name.toLowerCase(),p.name]));
  const approvedRelated=new Set(approvedSpecies.map(m=>m.product_name.toLowerCase()));
  const related=[...new Set((draft.relacionados||[]).map(n=>known.get(String(n).trim().toLowerCase())).filter(n=>n&&approvedRelated.has(n.toLowerCase())))];
  const unconfirmed=(draft.relacionados||[]).filter(n=>known.has(String(n).trim().toLowerCase())&&!approvedRelated.has(String(n).trim().toLowerCase()));
  const generated=withoutScientificName(tradeTitle(draft),draft.identificacao)||tradeTitle(draft);
  const name=requestedName||generated;
  const group=draft.categoria==='corais'?CORAL_TIPS[draft.ponta_do_tentaculo]?.group:null;
  const listedOffers=safeOffers(draft.ofertas);
  const offers=listedOffers.filter(offer=>offerMatchesGroup(group,offer.title));
  if(group&&listedOffers.length>offers.length) notesOut.push('Ofertas de outro grupo foram ignoradas porque a ponta do tentáculo não bate.');
  const description=composeDescription(draft.descricao,name,draft.identificacao);
  if(!requestedName&&isScientificLabel(name,draft.identificacao))
    notesOut.push('O título ficou igual ao nome científico. Use as ofertas parecidas para trocar pelo nome comercial antes de salvar.');
  return {
    name,
    categoryId:category?.id||null,
    categorySlug:category?.slug||null,
    description,
    badge:String(draft.selo||'').trim(),
    identification:String(draft.identificacao||'').trim(),
    observed:String(draft.caracteristicas_observadas||'').trim(),
    confidence,
    verified:check?check.compativel:null,
    notes:[...notesOut,...(unconfirmed.length?[`Relação com ${unconfirmed.slice(0,5).join(', ')} ainda não confirmada pela memória da loja.`]:[])].filter(Boolean).join(' '),
    sources,
    offers,
    related,
    model:response.model
  };
}
