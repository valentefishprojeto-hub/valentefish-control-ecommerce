import {api,formatPrice} from './commerce.js';
import {exemplarMouths,saleUnit} from '../shared/product-units.js';
import {resolveFamily} from '../shared/product-families.js';
import {coralTypeFor,parseHashtags} from '../shared/coral-types.js';

export const FEATURED_LIMIT=40;

export const fallbackCategories=[
  {slug:'peixes',name:'Peixes',description:'Animais selecionados e quarentenados.'},
  {slug:'corais',name:'Corais',description:'Corais escolhidos por coloração e saúde.'},
  {slug:'racoes',name:'Rações',description:'Nutrição para a rotina do aquário.'},
  {slug:'filtragem',name:'Filtragem',description:'Equipamentos para qualidade da água.'},
  {slug:'tratamentos',name:'Tratamentos',description:'Soluções para manutenção do aquário.'},
  {slug:'anemonas',name:'Anêmonas',description:'Anêmonas para aquários marinhos.'},
  {slug:'sais',name:'Sais',description:'Sais para preparar a água do aquário marinho.'},
  {slug:'substratos',name:'Substratos',description:'Bases e substratos para o aquário.'}
];

export function mapStoreProduct(row){
  const cents=row.priceCents??row.price_cents;
  const family=resolveFamily({
    name:row.name,
    metadata:{
      ...(row.metadata||{}),
      ...(row.familyExplicit?{family:row.familyName}:{}),
      ...(row.familyAliases?{search_names:row.familyAliases}:{})
    }
  });
  return {
    id:row.id,
    slug:row.slug,
    name:row.name,
    category:row.categoryName||row.category_name||row.category,
    categorySlug:row.categorySlug||row.category_slug||row.category,
    price:cents!=null?formatPrice(cents/100):row.price,
    priceCents:cents,
    image:row.imageUrl||row.image_url||row.image,
    media:Array.isArray(row.media)?row.media:row.imageUrl||row.image?[{url:row.imageUrl||row.image,kind:'image',name:'capa'}]:[],
    tag:row.badge||row.tag||'',
    featured:Boolean(row.featured),
    featuredRank:row.featuredRank??row.featured_rank??0,
    createdAt:row.createdAt??row.created_at??null,
    coralType:(row.categorySlug||row.category_slug||row.category)==='corais'?coralTypeFor(row):null,
    coralSubtype:row.coralSubtype||row.metadata?.coral_subtype||'',
    hashtags:parseHashtags(row.hashtags||row.metadata?.hashtags||[]),
    description:row.description||'',
    stock:row.stockQuantity??row.stock_quantity??0,
    saleUnit:saleUnit(row.saleUnit??row.sale_unit??row.metadata?.sale_unit),
    exemplarMouths:exemplarMouths(row.exemplarMouths??row.exemplar_mouths??row.metadata?.exemplar_mouths),
    familyName:family.name,
    familySlug:family.slug,
    familyExplicit:family.explicit,
    familyAliases:family.extra,
    searchNames:family.aliases
  };
}

export async function loadCatalog(){
  const data=await api('/api/catalog');
  return {
    products:(data.products||[]).map(mapStoreProduct),
    categories:data.categories||[]
  };
}

export function categoryPath(slug){
  return `/c/${slug}`;
}

export function familyPath(slug){
  return `/f/${slug}`;
}

export function moneyInput(cents){
  return ((Number(cents)||0)/100).toFixed(2).replace('.',',');
}
