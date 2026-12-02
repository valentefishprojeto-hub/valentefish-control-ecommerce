import {db} from '../../_lib/db.js';
import {parseMoney} from '../../_lib/erp.js';
import {body,fail,method} from '../../_lib/http.js';

const csvCell=value=>`"${String(value??'').replace(/^[=+@\-\t\r]/,'\u200B$&').replaceAll('"','""')}"`;
export function salesCsv(rows){
  const header=['Número','Data','Cliente','Pagamento','Status','Produto','Quantidade','Preço unitário (R$)','Total do item (R$)','Desconto da venda (R$)','Total da venda (R$)'];
  const money=value=>(Number(value||0)/100).toFixed(2).replace('.',',');
  return '\uFEFF'+[header,...rows.map(row=>[row.number,new Date(row.sold_at).toISOString(),row.customer_name,row.payment_method,row.status,row.product_name,row.quantity,money(row.unit_price_cents),money(row.item_total_cents),money(row.discount_cents),money(row.total_cents)])].map(line=>line.map(csvCell).join(';')).join('\r\n');
}

export default async function handler(req,res,{sql=db()}={}){
  if(!method(req,res,['GET','POST'])) return;
  try{
    if(req.method==='GET'){
      if(['csv','json'].includes(req.query?.export)){
        const rows=await sql`select s.number,s.sold_at,s.customer_name,s.payment_method,s.status,s.discount_cents,s.total_cents,
          i.product_name,i.quantity,i.unit_price_cents,i.total_cents as item_total_cents
          from public.sales s left join public.sale_items i on i.sale_id=s.id order by s.sold_at desc,i.created_at`;
        if(req.query.export==='json'){
          res.setHeader('Cache-Control','private, no-store');
          return res.status(200).json({sales:rows});
        }
        res.setHeader('Content-Type','text/csv; charset=utf-8');
        res.setHeader('Content-Disposition','attachment; filename="vendas-valente-fish.csv"');
        res.setHeader('Cache-Control','private, no-store');
        return res.status(200).send(salesCsv(rows));
      }
      const sales=await sql`
        select s.*, coalesce(json_agg(json_build_object(
          'id',i.id,'productId',i.product_id,'productName',i.product_name,'quantity',i.quantity,'unitPriceCents',i.unit_price_cents,'totalCents',i.total_cents
        ) order by i.created_at) filter (where i.id is not null), '[]'::json) as items
        from public.sales s
        left join public.sale_items i on i.sale_id=s.id
        group by s.id
        order by s.sold_at desc
        limit 80
      `;
      return res.status(200).json({sales});
    }

    const input=body(req);
    const items=Array.isArray(input.items)?input.items:[];
    if(!items.length||items.some(item=>!item.productId||!Number.isSafeInteger(Number(item.quantity))||Number(item.quantity)<1)) return res.status(422).json({error:'Selecione produtos e quantidades válidas'});
    if(new Set(items.map(item=>item.productId)).size!==items.length) return res.status(422).json({error:'Junte quantidades do mesmo produto em uma linha'});
    const archiveSoldOut=input.archiveSoldOut!==false;
    const paymentMethod=['dinheiro','pix','cartao','transferencia','outros'].includes(input.paymentMethod)?input.paymentMethod:'pix';

    const sale=await sql.begin(async tx=>{
      let customer=null;
      if(input.customerId){
        [customer]=await tx`select * from public.store_customers where id=${input.customerId}`;
      }
      const lines=[];
      for(const item of items){
        const [product]=await tx`select * from public.products where id=${item.productId} for update`;
        if(!product||!product.active) throw Object.assign(new Error('Produto indisponível'),{status:422});
        const quantity=Number(item.quantity);
        if(product.stock_quantity<quantity) throw Object.assign(new Error(`${product.name} sem estoque suficiente`),{status:409});
        const unit=item.price!=null?parseMoney(item.price):product.price_cents;
        if(!Number.isSafeInteger(unit)||unit<0) throw Object.assign(new Error('Preço inválido'),{status:422});
        lines.push({product,quantity,unit,total:unit*quantity});
      }
      const subtotal=lines.reduce((sum,line)=>sum+line.total,0);
      const requestedDiscount=parseMoney(input.discount||0);
      if(!Number.isSafeInteger(requestedDiscount)||requestedDiscount<0||requestedDiscount>subtotal) throw Object.assign(new Error('Desconto inválido para esta venda'),{status:422});
      const discount=requestedDiscount;
      const total=subtotal-discount;
      const [created]=await tx`
        insert into public.sales (customer_id,customer_name,channel,status,payment_method,subtotal_cents,discount_cents,total_cents,notes)
        values (
          ${customer?.id||null},
          ${customer?.full_name||input.customerName||'Cliente balcão'},
          'loja',
          'paid',
          ${paymentMethod},
          ${subtotal},
          ${discount},
          ${total},
          ${input.notes||null}
        )
        returning *
      `;
      for(const line of lines){
        await tx`
          insert into public.sale_items (sale_id,product_id,product_name,unit_price_cents,quantity,total_cents)
          values (${created.id},${line.product.id},${line.product.name},${line.unit},${line.quantity},${line.total})
        `;
        const remaining=line.product.stock_quantity-line.quantity;
        await tx`update public.products set stock_quantity=${remaining}, active=${archiveSoldOut&&remaining===0?false:line.product.active}, featured=${archiveSoldOut&&remaining===0?false:line.product.featured} where id=${line.product.id}`;
        await tx`
          insert into public.stock_movements (product_id,kind,quantity,reason,sale_id)
          values (${line.product.id},'venda',${-line.quantity},${`Venda #${created.number}`},${created.id})
        `;
      }
      if(total>0){
        await tx`
          insert into public.finance_entries (kind,category,description,amount_cents,sale_id,paid_at)
          values ('receita','vendas',${`Venda #${created.number} • ${created.customer_name}`},${total},${created.id},timezone('utc', now()))
        `;
      }
      return {...created,archivedProducts:archiveSoldOut?lines.filter(line=>line.product.stock_quantity===line.quantity).map(line=>line.product.name):[]};
    });
    return res.status(201).json({sale});
  }catch(error){
    fail(res,error,error.status||500);
  }
}
