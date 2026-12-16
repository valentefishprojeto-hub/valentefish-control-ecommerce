import React from 'react';
import {STORE_AREA} from '../shared/delivery.js';

const WHATSAPP='https://api.whatsapp.com/send/?phone=5521987128089';
const wa=<a href={WHATSAPP} target="_blank" rel="noreferrer">WhatsApp</a>;

const terms=[
  ['aceite','Aceite dos termos',<>
    <p>Ao navegar, criar uma conta ou finalizar um pedido na Valente Fish Coral Farm, você declara que leu e concorda com estes termos, com a <a href="/privacidade">política de privacidade</a>, com as regras de <a href="/entrega">entrega e retirada</a> e com a política de <a href="/trocas">trocas e devoluções</a>.</p>
  </>],
  ['produtos','Produtos e animais vivos',<>
    <p>Vendemos corais, peixes, invertebrados e itens para aquarismo marinho. Corais e animais são seres vivos e podem apresentar pequenas diferenças de cor, tamanho e formato em relação às fotos e aos vídeos, que são ilustrativos.</p>
    <p>Muitas peças são únicas. Quando o anúncio mostra a peça que será enviada, ela é a mesma que você recebe.</p>
    <p>A compra de animais exige que o comprador tenha estrutura adequada (aquário estabilizado, parâmetros e aclimatação corretos). A responsabilidade pela manutenção após o recebimento é do comprador, e nossa equipe orienta pelo {wa} sempre que necessário.</p>
  </>],
  ['conta','Cadastro e conta',<>
    <p>Para comprar você informa nome, e-mail, telefone e endereço verdadeiros e atualizados. Você é responsável por manter a senha em sigilo e por tudo o que for feito na sua conta. Podemos recusar ou cancelar pedidos com dados incorretos ou indícios de fraude.</p>
  </>],
  ['precos','Preços, disponibilidade e pagamento',<>
    <p>Os preços são em reais (R$) e podem mudar sem aviso, mas o valor exibido no fechamento do pedido é o que vale para aquela compra. Por vendermos peças únicas e em estoque limitado, a disponibilidade só é garantida depois da confirmação do pagamento. Se uma peça deixar de estar disponível, avisamos você e devolvemos o valor pago integralmente.</p>
    <p>O pagamento é processado pelo Mercado Pago, por Pix, cartão ou outros meios disponíveis no checkout. Não armazenamos dados de cartão. O pedido só é confirmado depois da aprovação do pagamento.</p>
  </>],
  ['entrega','Entrega e retirada',<>
    <p>Você pode retirar o pedido na loja ({STORE_AREA}) ou solicitar envio. O envio depende de consulta de disponibilidade, valor de frete e prazo, confirmados pela nossa equipe antes do despache. Os detalhes estão na página de <a href="/entrega">entrega e retirada</a>.</p>
  </>],
  ['trocas','Trocas, devoluções e arrependimento',<>
    <p>As regras estão na página de <a href="/trocas">trocas e devoluções</a>, que faz parte destes termos.</p>
  </>],
  ['uso','Uso do site',<>
    <p>É proibido usar o site para fins ilegais, tentar acessar áreas restritas, interferir no funcionamento da loja ou copiar o conteúdo para uso comercial. Textos, fotos, vídeos, marca e identidade visual pertencem à Valente Fish Coral Farm ou a seus licenciantes e não podem ser reproduzidos sem autorização.</p>
  </>],
  ['responsabilidade','Limite de responsabilidade',<>
    <p>Fazemos o possível para manter o site disponível e as informações corretas, mas podem ocorrer instabilidades ou erros pontuais de preço e estoque. Nesses casos, entramos em contato para corrigir ou cancelar o pedido com reembolso integral. Nada nestes termos limita direitos garantidos pelo Código de Defesa do Consumidor.</p>
  </>],
  ['alteracoes','Alterações e foro',<>
    <p>Podemos atualizar estes termos a qualquer momento. A versão vigente é a publicada nesta página na data da compra. Fica eleito o foro do domicílio do consumidor para resolver eventuais conflitos, conforme a lei.</p>
  </>],
  ['contato','Contato',<>
    <p>Dúvidas sobre estes termos? Fale com a gente pelo {wa}.</p>
  </>]
];

const returns=[
  ['arrependimento','Direito de arrependimento (7 dias)',<>
    <p>Em compras feitas pelo site, você pode desistir do pedido em até 7 dias corridos a partir do recebimento (ou da retirada na loja), conforme o art. 49 do Código de Defesa do Consumidor. Pedimos que o produto esteja nas mesmas condições em que foi entregue. No caso de animais vivos, a devolução só é possível se o animal estiver vivo e em boas condições, sem sinais de manejo inadequado. Para pedir, fale com a gente pelo <a href={WHATSAPP} target="_blank" rel="noreferrer">WhatsApp</a> dentro do prazo.</p>
    <p>Aprovado o pedido, devolvemos o valor pago pelo mesmo meio de pagamento. O custo do frete de devolução é combinado com a nossa equipe antes do envio.</p>
  </>],
  ['animais','Animais com problema na chegada',<>
    <p>Se o animal chegar morto ou com problema evidente, avise em até 24 horas após o recebimento (ou da retirada), enviando fotos e um vídeo mostrando o animal e a embalagem. Com a confirmação da nossa equipe, oferecemos a troca por outra peça equivalente, crédito na loja ou reembolso, conforme a disponibilidade.</p>
    <p>Não cobrimos problemas causados depois do recebimento, como falhas de aclimatação, parâmetros de água inadequados, convivência com outros animais, equipamentos ou manejo incorreto.</p>
  </>],
  ['produtos','Produtos não vivos',<>
    <p>Itens como sais, substratos e acessórios podem ser devolvidos em até 7 dias, sem uso, lacrados e na embalagem original. Produtos com defeito ou diferentes do pedido são trocados ou reembolsados.</p>
  </>],
  ['entregue','Pedido errado, danificado ou não entregue',<>
    <p>Se o pedido vier errado, danificado ou não chegar no prazo combinado, fale com a gente pelo {wa}. Reenviamos, trocamos ou devolvemos o valor pago, conforme o caso.</p>
  </>],
  ['reembolso','Reembolso',<>
    <p>O reembolso é feito pelo mesmo meio de pagamento utilizado, em até 10 dias úteis após a aprovação da devolução. O prazo para o valor aparecer na fatura ou na conta depende do banco ou do emissor do cartão. Pedidos cancelados antes do despache são reembolsados integralmente.</p>
  </>],
  ['contato','Como solicitar',<>
    <p>Chame a equipe pelo {wa} informando o número do pedido, o motivo e, quando houver problema, fotos e vídeo. Respondemos em horário comercial.</p>
  </>]
];

function LegalPage({eyebrow,title,sections}){
  return <main className="privacy-page">
    <article>
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <nav aria-label="Seções">{sections.map(([id,name])=><a key={id} href={`#${id}`}>{name}</a>)}</nav>
      {sections.map(([id,name,body])=><section key={id} id={id}><h2>{name}</h2>{body}</section>)}
    </article>
  </main>;
}

export const TermsPage=()=><LegalPage eyebrow="TERMOS" title="Termos de uso" sections={terms}/>;
export const ReturnsPage=()=><LegalPage eyebrow="TROCAS" title="Trocas e devoluções" sections={returns}/>;
