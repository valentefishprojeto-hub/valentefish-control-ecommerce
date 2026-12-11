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
const PERSONA=`Você cadastra produtos na Valente Fish, loja de aquarismo marinho no Rio de Janeiro.
A partir da foto, diga a espécie e escreva o anúncio como as lojas brasileiras escrevem: título comercial e uma descrição curta com o que é, a cor, a iluminação, a circulação e a alimentação.
O nome científico entra na identificação e uma vez na descrição. Classifique anêmonas em "anemonas", sais para aquário em "sais" e areia, aragonita ou outras bases em "substratos" quando essas categorias estiverem disponíveis. Não invente preço, estoque, garantia nem quantidade de pólipos que a foto não mostre. Se não tiver certeza, diga isso em "observacoes" e use o nome do grupo.`;

// A espécie sai da foto. O título e a descrição seguem o anúncio das lojas.
const METHOD=`Como identificar (siga na ordem, antes de escrever):
1. Olhe a foto e diga a espécie em "identificacao": nome científico do animal, ou marca e modelo se for equipamento. Descreva só o que a foto mostra.
2. Pesquise cada candidato na web e compare com a foto. Se a foto não sustentar a espécie, pare no grupo que der para afirmar e use confiança baixa.
3. Pesquise ofertas parecidas em lojas de aquarismo do Brasil. O campo "nome" é o nome popular em português que esses anúncios repetem (ex.: "Zoanthus Orange Mandarim", "Peixe-palhaço Ocellaris", "Coral Torch Amarelo"), nunca só o nome científico. "nome_comercial" repete esse título. Registre de 3 a 6 anúncios em "ofertas". Não copie preço nem estoque.
4. A descrição é comercial e curta: o que é o animal, a cor da foto, iluminação, circulação e alimentação. Cite o nome científico uma vez. Use só o que as lojas e as fontes confirmam.
5. A ponta do tentáculo só separa estes quatro corais, e nenhum outro:
- esferica: tentáculo longo com uma bola na ponta. É Torch (Euphyllia glabrescens).
- martelo ou ancora: Hammer (Euphyllia ancora).
- ramificada: Frog (Euphyllia divisa).
- polipo_unico: um único pólipo grande sozinho no plug. É Elegance (Catalaphyllia jardinei). Vários pólipos redondos são Zoanthus ou outro coral, com ponta nao_se_aplica.
6. Se a dica trouxer o nome do animal, ou houver um nome indicado nas dicas como "Nome: ...", use esse nome no título. Avise em "observacoes" se a foto não bater. Não troque Zoanthus, Palythoa, Ricordea nem outro coral por Torch, Hammer, Frog ou Elegance. No catálogo, preserve o nome-base aprovado quando for o mesmo animal em outra cor.`;

const CATEGORY_RULES=`Classificação obrigatória pela foto e pelo rótulo, usando somente as categorias disponíveis:
- sais: mistura de sal marinho para preparar água de aquário, como Red Sea Coral Pro Salt. Balde ou saco de sal não é filtragem, tratamento nem coral, mesmo se a marca trouxer "Coral" no nome.
- substratos: areia para aquário, aragonita, cascalho e substrato de fundo. Cola para rochas (como Stone Fix), massa de fixação, mídia filtrante e equipamentos não são substratos.
- anemonas: anêmonas verdadeiras, como Entacmaea quadricolor, Heteractis e Stichodactyla. Não classifique como corais. Torch, Hammer, Frog, Elegance, Zoanthus, Ricordea e Mushrooms continuam em corais; tentáculos sozinhos não provam que é uma anêmona.
Leia marca, tipo e finalidade no rótulo quando legíveis. Embalagens e equipamentos recebem descrição de uso e características, não alimentação ou iluminação de animais. Não deduza conteúdo só pela forma do balde nem invente marca, peso ou volume ilegíveis.
A categoria antiga de um exemplo ou da memória não prevalece sobre estas regras. Se foto ou rótulo forem ambíguos, use confiança baixa e explique em observacoes o que o admin deve conferir.`;

const CATEGORY={type:'string',description:'Slug da categoria mais adequada ao animal ou à finalidade do produto identificado na foto'};
const DRAFT_SCHEMA={
  type:'object',
  additionalProperties:false,
  required:['caracteristicas_observadas','ponta_do_tentaculo','candidatos_descartados','identificacao','nome','nome_comercial','categoria','descricao','ofertas','selo','confianca','observacoes','fontes'],
  properties:{
    caracteristicas_observadas:{type:'string',description:'O que a foto mostra (passo 1)'},
    ponta_do_tentaculo:{type:'string',enum:['esferica','martelo','ancora','ramificada','polipo_unico','nao_se_aplica'],description:'Forma da ponta do tentáculo. esferica=Torch, martelo ou ancora=Hammer, ramificada=Frog, polipo_unico=Elegance, nao_se_aplica=não é um desses corais.'},
    candidatos_descartados:{type:'string',description:'Outros candidatos e por que foram descartados'},
    identificacao:{type:'string',description:'Nome científico (animais) ou marca/modelo (produtos) escolhido, ou o nível taxonômico seguro'},
    nome:{type:'string',description:'Título comercial, como as lojas anunciam. Ex.: Zoanthus Orange Mandarim. Nunca apenas o nome científico.'},
    nome_comercial:{type:'string',description:'O mesmo título comercial do campo nome.'},
    categoria:CATEGORY,
    descricao:{type:'string',description:'Texto comercial curto: o que é, a cor, iluminação, circulação e alimentação. O nome científico aparece uma vez. Sem preço nem estoque.'},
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

const NOTE_HINT=/^(?:nome\s+cient[ií]fico|tamanho|origem|veio|chegou|observa|cor\b|quantidade|pre[cç]o|estoque)\b/i;

export function adNameFromNotes(notes){
  let name='';
  for(const line of String(notes).split(/\r?\n/)){
    const match=line.match(/^\s*(?:o\s+)?nome(?:\s+do\s+(?:an[uú]ncio|produto))?\s*(?:[:=]|é)\s*(.+?)\s*$/i);
    if(match) name=match[1].trim();
  }
  if(name) return name;
  const lines=String(notes).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(lines.length!==1) return '';
  const line=lines[0];
  if(line.length>80||/[.!?]/.test(line)||NOTE_HINT.test(line)||line.split(/\s+/).length>8) return '';
  if(!/[A-Za-zÀ-ÿ]{4,}/.test(line)) return '';
  return line;
}

export function buildRequest({images,notes,catalog,env=process.env}){
  return {
    model:model(env),
    max_output_tokens:16000,
    instructions:`${env.AI_PRODUCT_PERSONA||PERSONA}\n\n${METHOD}\n\n${CATEGORY_RULES}\n\n${catalogText(catalog)}`,
    tools:[{type:'web_search'}],
    input:[{role:'user',content:[
      ...imageParts(images),
      {type:'input_text',text:`Olhe a foto, diga a espécie e preencha o título e a descrição com o nome comercial das lojas. O nome científico fica na identificação e também na descrição.${notes?`\nO nome informado por quem cadastra é o animal deste anúncio.\nObservações de quem está cadastrando: ${notes}`:''}`}
    ]}],
    text:{format:{type:'json_schema',name:'produto',strict:true,schema:draftSchema(catalog.categories.map(c=>c.slug))}}
  };
}

// Segunda opinião sem o raciocínio da primeira: só a foto e a identificação proposta.
export function buildCheckRequest({images,draft,env=process.env}){
  return {
    model:model(env),
    max_output_tokens:4000,
    instructions:'Você é um revisor de identificação de animais marinhos e produtos de aquarismo. Compare traço a traço o que a foto mostra com as características conhecidas da identificação proposta (formato do corpo, boca, nadadeiras, padrão de cores, forma da colônia, marca/modelo). Em Euphyllia, a ponta do tentáculo decide: bola na ponta de tentáculo longo é Torch (Euphyllia glabrescens); ponta em T, martelo ou âncora é Hammer (Euphyllia ancora); botões curtos ramificados são Frog (Euphyllia divisa); um único pólipo grande e sozinho é Elegance (Catalaphyllia jardinei). Vários pólipos redondos são Zoanthus, Palythoa ou outro coral, não Elegance nem Torch. Ponta redonda não é âncora nem paraancora. Seja cético: marque incompatível se houver qualquer traço diagnóstico que não bate.',
    input:[{role:'user',content:[
      ...imageParts(images),
      {type:'input_text',text:`Identificação proposta: ${draft.identificacao||draft.nome}\nNome na loja: ${draft.nome}\nCategoria proposta: ${draft.categoria}\n${CATEGORY_RULES}\nA foto é compatível com a identificação e a categoria? Se a categoria estiver errada, marque incompatível e explique a categoria correta nas divergências.`}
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

const OTHER_CORAL=/\b(zoanthus|zoant[ií]deo|palythoa|discosoma|rhodactis|ricordea|mushroom|cogumelo|acanthastrea|blastomussa|micromussa|favia|favites|leptastrea|cyphastrea|montipora|acropora|duncan|caulastrea|goniopora|alveopora|lobophyllia|trachyphyllia|wellsophyllia|scolymia|homophyllia|galaxea|hydnophora|platygyra|pavona|porites|stylophora|seriatopora|pocillopora|echinophyllia|mycedium|oxypora|cynarina|tubastrea|dendrophyllia|turbinaria|briareum|xenia|sarcophyton|sinularia|nephthea|dendronephthya)\b/i;
const FORCED_SCI=/catalaphyllia\s+jardinei|euphyllia\s+(?:glabrescens|paraancora|ancora|divisa)|coral\s+(?:elegance|torch|hammer|frog|âncora|ancora)/i;

function taxonLabel(match){
  const word=String(match||'');
  return word?word.charAt(0).toUpperCase()+word.slice(1).toLowerCase():'';
}

function stripForcedGroup(text,label){
  return String(text||'')
    .replace(/catalaphyllia\s+jardinei/gi,label)
    .replace(/euphyllia\s+paraancora/gi,label)
    .replace(/euphyllia\s+glabrescens/gi,label)
    .replace(/euphyllia\s+ancora/gi,label)
    .replace(/euphyllia\s+divisa/gi,label)
    .replace(/coral\s+elegance/gi,label)
    .replace(/coral\s+torch/gi,label)
    .replace(/coral\s+hammer/gi,label)
    .replace(/coral\s+frog/gi,label)
    .replace(/coral\s+âncora/gi,label)
    .replace(/coral\s+ancora/gi,label);
}

// A ponta do tentáculo só separa Torch, Hammer, Frog e Elegance. Outro coral fica com o próprio nome.
export function applyTipDiagnosis(draft,names=[],notes=''){
  const evidence=`${notes} ${draft?.nome||''} ${draft?.nome_comercial||''} ${draft?.identificacao||''} ${draft?.caracteristicas_observadas||''} ${draft?.descricao||''}`;
  const other=evidence.match(OTHER_CORAL);
  if(other){
    const label=taxonLabel(other[1]);
    if(!FORCED_SCI.test(`${draft?.identificacao||''} ${draft?.nome||''} ${draft?.nome_comercial||''}`)) return {draft,adjusted:false,group:null};
    const nome=OTHER_CORAL.test(`${draft.nome||''} ${draft.nome_comercial||''}`)?String(draft.nome||draft.nome_comercial).trim():label;
    return {draft:{...draft,nome,nome_comercial:nome,identificacao:label,descricao:stripForcedGroup(draft.descricao,label),observacoes:[`A foto indica ${label}, não o grupo da ponta do tentáculo.`,draft.observacoes].filter(Boolean).join(' ')},adjusted:'other',group:null};
  }
  const rule=CORAL_TIPS[draft?.ponta_do_tentaculo];
  if(!rule||draft?.categoria!=='corais') return {draft,adjusted:false,group:null};
  const group=rule.group;
  const titleBlob=`${draft.nome||''} ${draft.nome_comercial||''}`;
  const hasGroup=foldName(titleBlob).includes(foldName(group));
  const titleConflicts=TIP_CONFLICT[group].test(titleBlob);
  const idConflicts=TIP_CONFLICT[group].test(String(draft.identificacao||''));
  const sameId=foldName(draft.identificacao)===foldName(rule.scientific);
  if(hasGroup&&!titleConflicts&&sameId) return {draft,adjusted:false,group};
  const color=colorLabel(titleBlob);
  const nome=hasGroup&&!titleConflicts?String(draft.nome||'').trim():groupTitle(group,color,names);
  const descricao=rewriteCoralText(draft.descricao,group);
  const note=`A ponta do tentáculo define ${group} (${rule.scientific}).${titleConflicts||idConflicts?' Nome de outro grupo foi descartado.':''}`;
  return {draft:{...draft,nome,nome_comercial:nome,identificacao:rule.scientific,descricao,observacoes:[note,draft.observacoes].filter(Boolean).join(' ')},adjusted:'tip',group};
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
  const diagnosed=applyTipDiagnosis(parsed,data.names,userNotes);
  let draft=diagnosed.draft;
  const sources=safeSources([...(parsed.fontes||[]),...citedUrls(response)]);

  let check=null;
  try{check=parse(await openai.responses.create(buildCheckRequest({images:urls,draft,env})));}
  catch{check=null;} // a conferência é complementar: se falhar, o rascunho segue marcado para revisão
  if(diagnosed.adjusted==='tip'&&check&&check.compativel===false) draft=parsed;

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
  if(['peixes','corais','anemonas','invertebrados'].includes(category?.slug)&&!approvedSpecies.length){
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
  const group=draft===parsed&&diagnosed.adjusted==='tip'?null:diagnosed.group;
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
