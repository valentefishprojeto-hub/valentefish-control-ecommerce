function roundRobin(groups){
  const result=[];
  while(groups.some(group=>group.length)) for(const group of groups) if(group.length) result.push(group.shift());
  return result;
}

export function featuredShowcase(products,limit=6){
  const selected=(products||[]).filter(item=>item.featured&&item.active!==false&&Number(item.stock??item.stockQuantity??0)>0)
    .sort((a,b)=>(Number(a.featuredRank)||0)-(Number(b.featuredRank)||0)||String(a.name).localeCompare(String(b.name),'pt-BR'));
  const categories=new Map();
  for(const item of selected){
    const key=item.categorySlug||item.category||'outros';
    if(!categories.has(key)) categories.set(key,[]);
    categories.get(key).push(item);
  }
  const ordered=[...categories.entries()].map(([key,items])=>{
    if(key!=='corais') return items;
    const types=new Map();
    for(const item of items){const type=item.coralType||'other';if(!types.has(type))types.set(type,[]);types.get(type).push(item);}
    return roundRobin([...types.values()]);
  });
  return roundRobin(ordered).slice(0,limit);
}
