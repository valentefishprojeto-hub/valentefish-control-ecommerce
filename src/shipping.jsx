import React from 'react';
import {SERVED_REGIONS,STORE_AREA} from '../shared/delivery.js';

const WHATSAPP='https://api.whatsapp.com/send/?phone=5521987128089';

const sections=[
  ['retirada','Retirada na loja',<>
    <p>Você pode retirar o pedido na loja, em {STORE_AREA}, sem custo de frete. Depois da confirmação do pagamento, enviamos o endereço completo e combinamos o horário pelo <a href={WHATSAPP} target="_blank" rel="noreferrer">WhatsApp</a>.</p>
  </>],
  ['envio','Envio para sua casa',<>
    <p>O envio depende de consulta de disponibilidade, porque trabalhamos com animais vivos e cada região exige cuidados e prazos diferentes. Atendemos:</p>
    <ul>
      {SERVED_REGIONS.map(region=><li key={region}>Região {region}</li>)}
      <li><b>Região Norte:</b> envios somente sob consulta.</li>
    </ul>
    <p>Ao escolher "Receber em casa" no checkout, você informa o endereço e paga somente os produtos. Nossa equipe confirma pelo WhatsApp se conseguimos entregar, o valor do frete e o prazo antes de despachar.</p>
  </>],
  ['como-funciona','Como funciona a consulta',<>
    <ol>
      <li>Você fecha o pedido e escolhe a entrega em casa.</li>
      <li>A equipe confere a disponibilidade para o seu CEP e fala com você pelo WhatsApp.</li>
      <li>Combinamos o valor do frete, o prazo e a melhor data de despacho.</li>
      <li>Se o envio não for possível para o seu endereço, oferecemos a retirada na loja ou o cancelamento do pedido.</li>
    </ol>
  </>],
  ['contato','Dúvidas',<>
    <p>Fale com a gente pelo <a href={WHATSAPP} target="_blank" rel="noreferrer">WhatsApp</a> antes de comprar para confirmar o envio para a sua região.</p>
  </>]
];

export function ShippingPage(){
  return <main className="privacy-page">
    <article>
      <span className="eyebrow">ENTREGA</span>
      <h1>Entrega e retirada</h1>
      <nav aria-label="Seções">{sections.map(([id,title])=><a key={id} href={`#${id}`}>{title}</a>)}</nav>
      {sections.map(([id,title,body])=><section key={id} id={id}><h2>{title}</h2>{body}</section>)}
    </article>
  </main>;
}
