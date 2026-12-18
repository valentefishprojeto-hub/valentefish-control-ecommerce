function roundRobin(groups){
  const result=[];
  while(groups.some(group=>group.length)) for(const group of groups) if(group.length) result.push(group.shift());
  return result;
}

const inStock=item=>item.active!==false&&Number(item.stock??item.stockQuantity??0)>0;
const familyKey=item=>item.familySlug||String(item.name||'').trim().toLowerCase();
const categoryKey=item=>item.categorySlug||item.category||'outros';

// Um produto por família (variações de cor contam como o mesmo animal),
// alternando categorias e, dentro de corais, os tipos de coral.
function variety(items){
  const seen=new Set();
  const unique=items.filter(item=>{const key=familyKey(item);if(seen.has(key))return false;seen.add(key);return true;});
  const categories=new Map();
  for(const item of unique){
    const key=categoryKey(item);
    if(!categories.has(key)) categories.set(key,[]);
    categories.get(key).push(item);
  }
  const ordered=[...categories.entries()].map(([key,group])=>{
    if(key!=='corais') return group;
    const types=new Map();
    for(const item of group){const type=item.coralType||'other';if(!types.has(type))types.set(type,[]);types.get(type).push(item);}
    return roundRobin([...types.values()]);
  });
  return roundRobin(ordered);
}

const byNewest=(a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)||String(a.name).localeCompare(String(b.name),'pt-BR');

export function featuredShowcase(products,limit=6,{exclude=[]}={}){
  const available=(products||[]).filter(inStock);
  const selected=available.filter(item=>item.featured)
    .sort((a,b)=>(Number(a.featuredRank)||0)-(Number(b.featuredRank)||0)||String(a.name).localeCompare(String(b.name),'pt-BR'));
  const picked=variety(selected).slice(0,limit);
  if(picked.length>=limit) return picked;
  // Poucos destaques escolhidos: completa com outros produtos, priorizando
  // categorias e famílias que ainda não aparecem na vitrine.
  const usedFamilies=new Set(picked.map(familyKey));
  const usedCategories=new Set(picked.map(categoryKey));
  const excluded=new Set(exclude.map(familyKey));
  const rest=available.filter(item=>!item.featured&&!usedFamilies.has(familyKey(item))).sort(byNewest);
  const fresh=rest.filter(item=>!excluded.has(familyKey(item)));
  const fill=variety([...fresh.filter(item=>!usedCategories.has(categoryKey(item))),...fresh,...rest]);
  return [...picked,...fill].slice(0,limit);
}

export function newArrivalsShowcase(products,limit=6){
  return variety((products||[]).filter(inStock).sort(byNewest)).slice(0,limit);
}
