import {db} from '../../_lib/db.js';
import {FEATURED_LIMIT,mapProduct,parseMoney,uniqueSlug} from '../../_lib/erp.js';
import {body,fail,method} from '../../_lib/http.js';
import {exemplarMouths,productUnits} from '../../../shared/product-units.js';
import {applyFamilyMetadata} from '../../../shared/product-families.js';
import {coralTypes,parseHashtags,suggestCoralType} from '../../../shared/coral-types.js';

// SKU é opcional: vazio vira null, senão a coluna unique recusa o segundo produto sem SKU.
const optionalSku=value=>String(value??'').trim()||null;

function saleMetadata(input,current){
  const unit=input.saleUnit||current?.metadata?.sale_unit||'peca';
  if(!Object.hasOwn(productUnits,unit)) return {error:'Selecione uma unidade de venda válida'};
  const metadata={...(current?.metadata||{}),sale_unit:unit};
  if(unit==='boca'){
    const mouths=exemplarMouths(input.exemplarMouths);
    if(!mouths) return {error:'Informe as bocas do exemplar'};
    metadata.exemplar_mouths=mouths;
  }else delete metadata.exemplar_mouths;
  return {metadata:applyFamilyMetadata(metadata,input)};
}

function productMetadata(input,current,category){
  const sale=saleMetadata(input,current);
  if(sale.error) return sale;
  const metadata=sale.metadata;
  metadata.hashtags=parseHashtags(input.hashtags??metadata.hashtags??[]);
  if(category.slug==='corais'){
    const suggestion=suggestCoralType(input.name,input.family);
    const type=input.coralType||metadata.coral_type||suggestion?.type||'other';
    if(!Object.hasOwn(coralTypes,type)) return {error:'Selecione um tipo de coral válido'};
    metadata.coral_type=type;
    metadata.coral_subtype=String(input.coralSubtype??metadata.coral_subtype??suggestion?.subtype??'').trim().slice(0,60);
  }else{
    delete metadata.coral_type;
    delete metadata.coral_subtype;
  }
  return {metadata};
}

async function loadCategory(sql,idOrSlug){
  if(!idOrSlug) return null;
  const value=String(idOrSlug);
  const [category]=/^[0-9a-f-]{36}$/i.test(value)
    ?await sql`select * from public.categories where id=${value}`
    :await sql`select * from public.categories where slug=${value}`;
  return category||null;
}

export default async function handler(req,res){
  if(!method(req,res,['GET','POST','PATCH','DELETE'])) return;
  try{
    const sql=db();
    if(req.method==='GET'){
      const products=await sql`
        select p.*, c.name as category_name, c.slug as category_slug
        from public.products p
        left join public.categories c on c.id=p.category_id
        order by p.active desc, p.name
      `;
      return res.status(200).json({products:products.map(mapProduct),featuredLimit:FEATURED_LIMIT});
    }

    const input=body(req);
    let category=null;
    if(req.method==='POST'||req.method==='PATCH'){
      category=await loadCategory(sql,input.categoryId||input.category);
      if(!category) return res.status(422).json({error:'Selecione uma categoria'});
      if(!input.name) return res.status(422).json({error:'Informe o nome do produto'});
    }

    if(req.method==='POST'){
      const used=new Set((await sql`select slug from public.products`).map(row=>row.slug));
      const slug=uniqueSlug(input.slug||input.name,used);
      const featured=Boolean(input.featured);
      if(featured){
        const [{count}]=await sql`select count(*)::int as count from public.products where featured=true and active=true`;
        if(count>=FEATURED_LIMIT) return res.status(409).json({error:`A vitrine já tem ${FEATURED_LIMIT} destaques`});
      }
      const sale=productMetadata(input,null,category);
      if(sale.error) return res.status(422).json({error:sale.error});
      const media=Array.isArray(input.media)?input.media.filter(item=>item?.url):[];
      const imageUrl=media.find(item=>item.kind!=='video')?.url||media[0]?.url||input.imageUrl||input.image_url||null;
      const [row]=await sql`
        insert into public.products (
          sku, slug, name, description, category, category_id, price_cents, image_url, media, badge,
          stock_quantity, featured, featured_rank, active, metadata
        ) values (
          ${optionalSku(input.sku)},
          ${slug},
          ${String(input.name).trim()},
          ${input.description||''},
          ${category.slug},
          ${category.id},
          ${parseMoney(input.price??input.priceCents)},
          ${imageUrl},
          ${sql.json(media)},
          ${input.badge||null},
          ${Math.max(0,Number(input.stockQuantity??input.stock??0))},
          ${featured},
          ${Number(input.featuredRank||0)},
          ${input.active!==false},
          ${sql.json(sale.metadata)}
        )
        returning id
      `;
      const [product]=await sql`select p.*, c.name as category_name, c.slug as category_slug from public.products p left join public.categories c on c.id=p.category_id where p.id=${row.id}`;
      return res.status(201).json({product:mapProduct(product)});
    }

    const id=input.id||req.query?.id;
    if(!id) return res.status(422).json({error:'Produto não informado'});

    if(req.method==='DELETE'){
      // Apaga de vez. Pedidos e vendas guardam nome/preço e ficam com product_id nulo;
      // carrinhos e movimentos de estoque do produto saem junto (on delete cascade).
      // Para só tirar da loja, use "Visível no e-commerce" na edição.
      const [removed]=await sql`delete from public.products where id=${id} returning id`;
      if(!removed) return res.status(404).json({error:'Produto não encontrado'});
      return res.status(200).json({ok:true});
    }

    const current=(await sql`select * from public.products where id=${id}`)[0];
    if(!current) return res.status(404).json({error:'Produto não encontrado'});
    if(!category) category=await loadCategory(sql,current.category_id);
    const used=new Set((await sql`select slug from public.products where id<>${id}`).map(row=>row.slug));
    const slug=uniqueSlug(input.slug||input.name||current.slug,used);
    const featured=input.featured??current.featured;
    if(featured && !current.featured){
      const [{count}]=await sql`select count(*)::int as count from public.products where featured=true and active=true and id<>${id}`;
      if(count>=FEATURED_LIMIT) return res.status(409).json({error:`A vitrine já tem ${FEATURED_LIMIT} destaques`});
    }
    const sale=productMetadata(input,current,category);
    if(sale.error) return res.status(422).json({error:sale.error});
    const media=Array.isArray(input.media)?input.media.filter(item=>item?.url):current.media;
    const imageUrl=Array.isArray(input.media)
      ?(media.find(item=>item.kind!=='video')?.url||media[0]?.url||null)
      :(input.imageUrl??input.image_url??current.image_url);
    await sql`
      update public.products
      set sku=${input.sku===undefined?current.sku:optionalSku(input.sku)},
          slug=${slug},
          name=${String(input.name||current.name).trim()},
          description=${input.description??current.description},
          category=${category.slug},
          category_id=${category.id},
          price_cents=${input.price!=null||input.priceCents!=null?parseMoney(input.price??input.priceCents):current.price_cents},
          image_url=${imageUrl},
          media=${sql.json(media||[])},
          badge=${input.badge??current.badge},
          stock_quantity=${input.stockQuantity!=null||input.stock!=null?Math.max(0,Number(input.stockQuantity??input.stock)):current.stock_quantity},
          featured=${Boolean(featured)},
          featured_rank=${input.featuredRank??current.featured_rank},
          active=${input.active??current.active},
          metadata=${sql.json(sale.metadata)}
      where id=${id}
    `;
    const [product]=await sql`select p.*, c.name as category_name, c.slug as category_slug from public.products p left join public.categories c on c.id=p.category_id where p.id=${id}`;
    return res.status(200).json({product:mapProduct(product)});
  }catch(error){
    fail(res,error);
  }
}
