# Plano: e-mails, parcelamento, divulgação no Instagram e áudio do YouTube

Data: 2026-12-16. Estado: planejamento (só a correção do YouTube foi aplicada).

## 0. Áudio dos vídeos do YouTube — causa achada e corrigida
- Causa: `src/styles.css` tinha `pointer-events:none` no iframe do player (`.ocean-journal .journal-clip iframe`). Depois do clique o vídeo abria, mas o toque/clique não chegava ao player: sem botão de play/som, e no iPhone o autoplay com som fica pausado.
- Correção: `pointer-events:auto` nesse seletor (1 propriedade). O player agora recebe toque, mostra controles e o usuário liga o som.
- A validar: em celular real (iPhone e Android) tocar num vídeo e ligar o som. Não validado em aparelho real.

## 1. E-mails de pedido e venda
**Decisão pendente:** endereço completo do "juniorvalente" (destinatário da equipe) e remetente (ex.: pedidos@dominio). Sem domínio próprio, o envio cai em spam.

**Arquitetura**
- Provedor: Resend (API simples, plano gratuito de 3.000 e-mails/mês). Variáveis: `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TEAM_TO`.
- `api/_lib/email/` com `send.js` (chamada à API, falha não derruba o pedido) e `templates.js` (HTML simples com a marca).
- Tabela `notification_log (order_id, kind, sent_at, unique(order_id, kind))` garante que o webhook, que o Mercado Pago pode repetir, não envie duas vezes.
- Disparo dentro de `api/_routes/webhooks/mercado-pago.js`, quando o pagamento vira `approved`.

**E-mails**
1. Equipe: "Nova venda #N": itens, total, cliente, WhatsApp, retirada ou envio com endereço e CEP.
2. Cliente: "Pagamento confirmado": resumo e próximos passos (retirada ou consulta de envio).
3. Cliente: pedido pronto para retirada / enviado (botão no admin do pedido).
4. Equipe: pagamento recusado ou pendente há mais de 24 h, e estoque baixo.

**Testes:** unitário dos templates, idempotência (webhook repetido envia 1 vez), falha do provedor não bloqueia a venda.

## 2. Parcelamento no Mercado Pago
O Checkout Pro já exibe parcelas conforme a conta; falta definir a regra e mostrar na loja.
- **Decisão do dono:** parcelar até quantas vezes (ex.: 6x, 10x, 12x) e quem paga os juros (loja, "sem juros", ou cliente). Isso se configura no painel do Mercado Pago em "Custos e parcelamento", pois muda a taxa que a loja recebe.
- Código: no `checkout.js`, enviar `payment_methods:{installments:N,default_installments:1}` na preferência. O webhook já grava `installments` do pagamento.
- Loja: mostrar "ou Nx de R$ X" nos cards, na página do produto e no carrinho, com uma função em `shared/` (testável) que calcula a parcela.
- Teste: compra em sandbox com cartão de teste em 3 parcelas e conferir o valor no pedido.

## 3. Divulgação automática no Instagram (no lugar do WhatsApp)
Já existe a base: `api/_lib/instagram/publishing.js` (`planJobs`, `runPublishing`, `fingerprint`), publicação de produto com feed/story/vídeo (`product-publication.js`), cron diário `/api/instagram/maintenance` às 9h e chave liga/desliga (migração `instagram_bot_switch`). O trabalho é auditar e estender, sem criar do zero.
1. Auditar: confirmar o que o cron publica hoje (produto novo? vídeo?) e se a chave está ligada. Token do Instagram expira, então é preciso renovar (pendente do Meta/App Review, já anotado).
2. Regras de divulgação a definir com o cliente: o que dispara (produto novo, volta ao estoque, promoção), horários, limite por dia (sugestão: 1 feed + 1 story), e não repetir o mesmo produto em menos de N dias.
3. Fila e aprovação: painel mostra a fila dos próximos posts, com "aprovar / pular / publicar agora", usando os modelos de arte já existentes (`arrivalPresets`).
4. Legenda com link do produto (`productLink`) e rastreio UTM, para medir vendas vindas do Instagram no dashboard.
5. Testes: dedupe por `fingerprint`, limite diário, falha da Graph API reprocessa sem duplicar.

## Ordem sugerida
1. Áudio YouTube (feito, validar em celular).
2. Parcelamento (rápido; depende da decisão de juros).
3. E-mails (depende do endereço do destinatário e do domínio).
4. Instagram automático (auditoria primeiro, depois regras e fila).

## Perguntas para o dono
- E-mail completo do juniorvalente e qual remetente usar? Já existe domínio?
- Parcelar em até quantas vezes, e com ou sem juros para o cliente?
- O Instagram deve publicar sozinho ou só depois de aprovação no painel? Quantos posts por dia?
