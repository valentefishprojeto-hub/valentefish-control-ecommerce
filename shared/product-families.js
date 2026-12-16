// Família é só o agrupamento da busca. Cada peça continua com o próprio anúncio, descrição e preço.
// "Coral Plate" e "Plate coral" abrem a mesma página, com todas as peças em estoque.

const TRADE=[
  {name:'Zoanthus',slug:'zoanthus',aliases:['zoanthus','zoanthos','zoa','zoas']},
  {name:'Acanthophyllia de manto',slug:'acanthophyllia-de-manto',aliases:['acanthophyllia','acantophilya','acantofilia','acanthofilia','acanthophylia','acanthophyllia de manto','acantophilya de manto']},
  {name:'Plate',slug:'plate',aliases:['plate','coral plate','plate coral','fungia']},
  {name:'Mushroom',slug:'mushroom',aliases:['mushroom','discosoma','rhodactis']}
];

const GENERIC=new Set(['coral','corais','frag','frags','colonia','peixe','peixes','de','da','do','dos','das','com','para','pra','por','em','um','uma','the','and','rx']);
const COLORS=new Set(['rosa','verde','azul','amarelo','amarela','laranja','roxo','roxa','vermelho','vermelha','pink','green','blue','red','orange','yellow','purple','gold','golden','dourado','dourada','branco','branca','preto','preta','rainbow','neon','ultra','mint','lilas','violeta','marrom','brown','black','white','silver','prata','magenta','ciano','turquesa','bege','creme']);

// Grafias digitadas errado que viram o nome correto (ex.: "Rjodactis" → "Rhodactis").
const CORRECTIONS={rjodactis:'Rhodactis',rodactis:'Rhodactis',rhodatis:'Rhodactis'};

export function foldFamily(value){
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}

export function familySlug(value){
  return foldFamily(value).replace(/\s+/g,'-').replace(/(^-|-$)/g,'').slice(0,80)||'familia';
}

function tokensOf(value){
  return foldFamily(value).split(' ').filter(Boolean);
}

export function distinctiveTokens(value){
  return [...new Set(tokensOf(value).filter(token=>token.length>=3&&!GENERIC.has(token)&&!COLORS.has(token)&&!/^\d/.test(token)))];
}

function labelFrom(name,token){
  const words=String(name||'').split(/[\s/]+/).flatMap(word=>word.split('-'));
  const found=words.find(word=>foldFamily(word)===token);
  if(!found) return token.charAt(0).toUpperCase()+token.slice(1);
  return found.charAt(0).toUpperCase()+found.slice(1);
}

function findKnown(text){
  const tokens=new Set(tokensOf(text));
  let best=null;
  for(const family of TRADE){
    for(const alias of family.aliases){
      const aliasTokens=tokensOf(alias);
      if(!aliasTokens.length||!aliasTokens.every(token=>tokens.has(token))) continue;
      if(!best||aliasTokens.length>best.length) best={family,length:aliasTokens.length};
    }
  }
  return best?.family||null;
}

function guessFamily(name){
  const tokens=tokensOf(name).filter(token=>token.length>=3&&!GENERIC.has(token)&&!COLORS.has(token)&&!/^\d/.test(token));
  const token=tokens[0]||tokensOf(name).find(item=>item.length>=3)||'peca';
  return labelFrom(name,token);
}

function cleanList(value){
  const list=Array.isArray(value)?value:String(value||'').split(/[,/|]/);
  return [...new Set(list.map(item=>String(item).trim().replace(/\s+/g,' ')).filter(item=>item.length>=2&&item.length<=80))].slice(0,12);
}

export function resolveFamily(row={}){
  const metadata=row.metadata||{};
  const typed=String(metadata.family||row.family||'').trim().replace(/\s+/g,' ').slice(0,80);
  const corrected=CORRECTIONS[foldFamily(typed)];
  const explicit=corrected||typed;
  const extra=cleanList(metadata.search_names||row.searchNames||row.familyAliases);
  const known=corrected?null:findKnown(explicit||row.name||'');
  const name=known?.name||explicit||guessFamily(row.name||'');
  const slug=known?.slug||familySlug(name);
  const aliases=[...new Set([name,...(known?.aliases||[]),...extra])];
  return {name,slug,explicit:Boolean(explicit),extra,aliases};
}

export function applyFamilyMetadata(metadata,input={}){
  if(input.family===undefined&&input.searchNames===undefined) return metadata;
  const next={...metadata};
  const family=String(input.family??'').trim().replace(/\s+/g,' ').slice(0,80);
  if(family) next.family=family;
  else delete next.family;
  const aliases=cleanList(input.searchNames);
  if(aliases.length) next.search_names=aliases;
  else delete next.search_names;
  return next;
}

export function groupByFamily(products,{inStockOnly=false,newestFirst=false}={}){
  const groups=new Map();
  for(const product of products||[]){
    const stock=Number(product.stock??product.stockQuantity??product.stock_quantity??0);
    if(inStockOnly&&(product.active===false||stock<=0)) continue;
    const family=product.familySlug&&product.familyName
      ?{name:product.familyName,slug:product.familySlug,aliases:product.searchNames||[product.familyName]}
      :resolveFamily(product);
    if(!groups.has(family.slug)) groups.set(family.slug,{name:family.name,slug:family.slug,aliases:[...family.aliases],pieces:[]});
    const group=groups.get(family.slug);
    for(const alias of family.aliases||[]) if(!group.aliases.includes(alias)) group.aliases.push(alias);
    group.pieces.push(product);
  }
  const created=product=>{const date=Date.parse(product.createdAt||product.created_at||'');return Number.isFinite(date)?date:0;};
  for(const group of groups.values()) group.pieces.sort((a,b)=>(newestFirst?created(b)-created(a):0)||String(a.name).localeCompare(String(b.name),'pt'));
  return [...groups.values()].sort((a,b)=>(newestFirst?created(b.pieces[0])-created(a.pieces[0]):0)||a.name.localeCompare(b.name,'pt'));
}

function sameTokens(left,right){
  return left.length>0&&left.length===right.length&&left.every(token=>right.includes(token));
}

function pieceMatches(product,tokens){
  const hay=foldFamily(`${product.name||''} ${product.description||''}`);
  return tokens.every(token=>hay.includes(token));
}

// mode "family": a busca é o nome da família e a página mostra todas as peças.
// mode "piece": a busca caiu em anúncios soltos; a listagem fica nessas peças, ainda sob a família.
export function matchFamilies(families,query){
  const tokens=distinctiveTokens(query);
  if(!tokens.length) return {families:[],mode:'none'};
  const strong=[];
  const loose=[];
  for(const family of families||[]){
    const phrases=[family.name,...(family.aliases||[])];
    const aliasHit=phrases.some(phrase=>sameTokens(distinctiveTokens(phrase),tokens));
    if(aliasHit) strong.push(family);
    else{
      const pieces=family.pieces.filter(product=>pieceMatches(product,tokens));
      if(pieces.length) loose.push({...family,pieces});
    }
  }
  if(strong.length) return {families:strong,mode:'family'};
  return {families:loose,mode:'piece'};
}
