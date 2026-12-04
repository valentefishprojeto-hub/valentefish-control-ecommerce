import {foldFamily,groupByFamily} from './product-families.js';
import {coralTypes} from './coral-types.js';

const typeAliases={sps:['sps'],lps:['lps'],soft:['soft','coral mole','corais moles'],zoanthid:['zoanthus','zoa','zoas','palythoa','zoantideos'],corallimorph:['mushroom','mushrooms','ricordea','rhodactis','discosoma'],other:['outros corais']};
const words=value=>foldFamily(value).split(' ').filter(Boolean);
const hasPhrase=(text,phrase)=>` ${text} `.includes(` ${phrase} `);

export function searchProducts(products,query){
  const term=foldFamily(query).replace(/^#+/,'');
  if(!term) return [];
  const type=Object.entries(typeAliases).find(([,aliases])=>aliases.some(alias=>hasPhrase(term,alias)))?.[0];
  const remaining=typeAliases[type]?.reduce((text,alias)=>text.replace(new RegExp(`(^| )${alias}( |$)`,'g'),' '),` ${term} `).trim()||term;
  const tokens=words(remaining).filter(token=>!['coral','corais','de','da','do','dos','das','peixe','peixes','produto','produtos'].includes(token));
  return (products||[]).filter(product=>product.active!==false&&Number(product.stock??product.stockQuantity??0)>0).map(product=>{
    if(type&&product.coralType!==type) return null;
    const name=foldFamily(product.name);
    const family=foldFamily(product.familyName);
    const aliases=(product.searchNames||[]).map(foldFamily);
    const tags=(product.hashtags||[]).map(foldFamily);
    const category=foldFamily(`${product.category||''} ${product.categorySlug||''} ${coralTypes[product.coralType]?.label||''} ${product.coralSubtype||''}`);
    const description=foldFamily(product.description);
    const matches=token=>[name,family,...aliases,...tags,category,description].some(field=>field.includes(token));
    if(tokens.length&&!tokens.every(matches)) return null;
    if(!tokens.length&&!type&&!hasPhrase(category,term)) return null;
    const score=name===term?100:aliases.includes(term)||family===term?90:name.startsWith(term)?70:aliases.some(alias=>alias.includes(term))?60:tags.some(tag=>tag.includes(term))?45:category.includes(term)?30:description.includes(term)?10:20;
    return {product,score};
  }).filter(Boolean).sort((a,b)=>b.score-a.score||a.product.name.localeCompare(b.product.name,'pt-BR')).map(item=>item.product);
}

export function searchCatalogFamilies(products,query){
  return groupByFamily(searchProducts(products,query));
}
