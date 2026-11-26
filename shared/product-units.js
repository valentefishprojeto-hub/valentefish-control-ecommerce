export const productUnits={
  peca:{name:'Peça',price:'por peça',plural:'peças',stock:'peça',stockPlural:'peças'},
  boca:{name:'Boca',option:'Bocas',price:'por boca',plural:'bocas',stock:'exemplar',stockPlural:'exemplares',specimen:'Bocas do exemplar'},
  colonia:{name:'Colônia',price:'por colônia',plural:'colônias',stock:'colônia',stockPlural:'colônias'}
};

export const saleUnit=value=>Object.hasOwn(productUnits,value)?value:'peca';
export const priceUnit=value=>productUnits[saleUnit(value)].price;
export const stockUnit=(value,quantity)=>{
  const unit=productUnits[saleUnit(value)];
  return quantity===1?unit.stock:unit.stockPlural;
};

// Bocas descrevem o indivíduo. O estoque conta quantos indivíduos existem.
export function exemplarMouths(value){
  if(value==null||value==='') return null;
  const count=Number(value);
  return Number.isInteger(count)&&count>=1&&count<=999?count:null;
}

export function specimenLabel(count){
  const mouths=exemplarMouths(count);
  if(!mouths) return '';
  return mouths===1?'1 boca do exemplar':`${mouths} bocas do exemplar`;
}

// Produto antigo de bocas guardava o tamanho no estoque. Na edição, esse número vira as bocas e o estoque passa a ser 1 indivíduo.
export function bocaStockFields({saleUnit:unit='peca',exemplarMouths:mouths,stockQuantity=0}={}){
  const stored=exemplarMouths(mouths);
  const stock=Math.max(0,Number(stockQuantity)||0);
  if(saleUnit(unit)!=='boca') return {exemplarMouths:stored??'',stockQuantity:stock};
  if(!stored){
    const legacy=stock;
    return {exemplarMouths:legacy>0?legacy:'',stockQuantity:1};
  }
  return {exemplarMouths:stored,stockQuantity:stock};
}
