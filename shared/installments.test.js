import test from 'node:test';
import assert from 'node:assert/strict';
import {installmentCount,installmentLabel,maxInstallmentsNote} from './installments.js';

test('respeita o valor mínimo da parcela', ()=>{
  assert.equal(installmentCount(900),1);
  assert.equal(installmentCount(1000),2);
  assert.equal(installmentCount(1500),3);
  assert.equal(installmentCount(100000),12);
});
test('rótulo sem juros usa até 3x e arredonda para cima', ()=>{
  assert.equal(installmentLabel(30000).replace(/\s/g,' '),'ou 3x de R$ 100,00 sem juros');
  assert.equal(installmentLabel(1000).replace(/\s/g,' '),'ou 2x de R$ 5,00 sem juros');
  assert.equal(installmentLabel(900),'');
  assert.equal(installmentLabel(NaN),'');
});
test('nota de até Nx só aparece quando há parcelamento', ()=>{
  assert.equal(maxInstallmentsNote(100000),'Parcele em até 12x no cartão pelo Mercado Pago');
  assert.equal(maxInstallmentsNote(500),'');
});
