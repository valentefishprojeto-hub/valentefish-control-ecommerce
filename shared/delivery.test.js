import assert from 'node:assert/strict';
import test from 'node:test';
import {deliveryNotice,normalizeDelivery,regionOfState} from './delivery.js';

test('estado vira região', ()=>{
  assert.equal(regionOfState('rj'),'Sudeste');
  assert.equal(regionOfState('AM'),'Norte');
  assert.equal(regionOfState('BA'),'Nordeste');
  assert.equal(regionOfState('XX'),'');
});

test('aviso de entrega: Norte sob consulta, demais regiões atendidas', ()=>{
  assert.match(deliveryNotice('PA'),/somente sob consulta/);
  assert.match(deliveryNotice('RS'),/região Sul/);
  assert.match(deliveryNotice(''),/WhatsApp/);
});

test('retirada na loja dispensa endereço', ()=>{
  const result=normalizeDelivery({method:'retirada'});
  assert.equal(result.service,'Retirada na loja');
  assert.equal(result.address.pickup,true);
});

test('envio exige CEP e marca consulta', ()=>{
  assert.throws(()=>normalizeDelivery({method:'envio',postalCode:'123'}),/CEP/);
  const result=normalizeDelivery({method:'envio',postalCode:'21000-000',city:'Rio',state:'rj'});
  assert.equal(result.address.postalCode,'21000000');
  assert.equal(result.address.region,'Sudeste');
  assert.equal(result.address.needsConsultation,true);
});

test('sem escolha de entrega é recusado', ()=>{
  assert.throws(()=>normalizeDelivery({}),/Escolha/);
});
