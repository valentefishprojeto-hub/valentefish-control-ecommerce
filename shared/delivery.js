// Opções de entrega da loja: retirada na loja ou envio com consulta de disponibilidade.
export const PICKUP_LABEL='Retirada na loja';
export const SHIPPING_LABEL='Envio sob consulta de disponibilidade';
export const STORE_AREA='Jardim Sulacap, Rio de Janeiro – RJ';

const REGIONS={
  Norte:['AC','AP','AM','PA','RO','RR','TO'],
  Nordeste:['AL','BA','CE','MA','PB','PE','PI','RN','SE'],
  'Centro-Oeste':['DF','GO','MT','MS'],
  Sudeste:['ES','MG','RJ','SP'],
  Sul:['PR','RS','SC']
};

export const SERVED_REGIONS=['Sul','Sudeste','Nordeste','Centro-Oeste'];

export function regionOfState(uf){
  const state=String(uf||'').trim().toUpperCase();
  return Object.keys(REGIONS).find(region=>REGIONS[region].includes(state))||'';
}

// Norte exige consulta específica; as demais regiões são atendidas, também após confirmação da equipe.
export function deliveryNotice(uf){
  const region=regionOfState(uf);
  if(!region) return 'A equipe confirma a disponibilidade, o valor e o prazo do envio pelo WhatsApp antes de despachar.';
  if(region==='Norte') return 'Região Norte: envio somente sob consulta. A equipe confirma se é possível entregar no seu endereço, o valor e o prazo pelo WhatsApp.';
  return `Atendemos a região ${region}. A equipe confirma a disponibilidade, o valor e o prazo do envio pelo WhatsApp antes de despachar.`;
}

// Normaliza e valida a escolha de entrega vinda do checkout.
export function normalizeDelivery(input={}){
  const method=input.method==='retirada'?'retirada':input.method==='envio'?'envio':'';
  if(!method) throw Object.assign(new Error('Escolha entre retirar na loja ou receber em casa'),{status:422});
  if(method==='retirada') return {method,service:PICKUP_LABEL,address:{method,pickup:true}};
  const postalCode=String(input.postalCode||'').replace(/\D/g,'');
  if(postalCode.length!==8) throw Object.assign(new Error('Informe o CEP para consultar o envio'),{status:422});
  const state=String(input.state||'').trim().toUpperCase().slice(0,2);
  const text=value=>String(value||'').trim().slice(0,120);
  return {
    method,
    service:SHIPPING_LABEL,
    address:{method,postalCode,street:text(input.street),number:text(input.number),district:text(input.district),city:text(input.city),state,region:regionOfState(state),needsConsultation:true}
  };
}
