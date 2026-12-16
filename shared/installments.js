// Parcelamento no cartão (Mercado Pago). A regra de juros é configurada no painel
// do Mercado Pago; estes valores só definem o teto enviado no checkout e o texto da loja.
export const MAX_INSTALLMENTS=12;
export const INTEREST_FREE_INSTALLMENTS=3;
export const MIN_INSTALLMENT_CENTS=500;

const brl=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);

// Maior número de parcelas respeitando o valor mínimo de cada parcela.
export function installmentCount(totalCents,max=MAX_INSTALLMENTS){
  const total=Math.round(Number(totalCents)||0);
  if(total<MIN_INSTALLMENT_CENTS*2) return 1;
  return Math.max(1,Math.min(max,Math.floor(total/MIN_INSTALLMENT_CENTS)));
}

// Texto curto para cards, produto e carrinho. Vazio quando não há parcelamento.
export function installmentLabel(totalCents){
  const total=Math.round(Number(totalCents)||0);
  const free=installmentCount(total,INTEREST_FREE_INSTALLMENTS);
  if(free<2) return '';
  return `ou ${free}x de ${brl(Math.ceil(total/free))} sem juros`;
}

export function maxInstallmentsNote(totalCents){
  const max=installmentCount(totalCents);
  return max>=2?`Parcele em até ${max}x no cartão pelo Mercado Pago`:'';
}
