import {defaults} from './instagram-publishing.js';

export const arrivalPresets={
  animal:{
    label:'Animal • recife e bolhas',
    config:{...defaults,arrivalTheme:'animal',title:'Vida nova no recife',footer:'Conheça na loja • @valentefish',
      caption:'Um novo habitante chegou à Valente Fish: {nome}. Veja as fotos e confira a disponibilidade na loja: {link}\n\n#ValenteFish #AquarismoMarinho'}
  },
  coral:{
    label:'Coral • cenário de recife',
    config:{...defaults,arrivalTheme:'coral',title:'Um novo coral para descobrir',footer:'Explore na loja • @valentefish',
      caption:'O recife ganhou uma nova cor: {nome}. Conheça esta peça e confira a disponibilidade: {link}\n\n#ValenteFish #Corais'}
  },
  geral:{
    label:'Produto geral • visual limpo',
    config:{...defaults,arrivalTheme:'geral',background:'#173842',accent:'#75d8ca',title:'Novidade para o seu aquário',footer:'Veja na loja • @valentefish',
      caption:'Novidade para cuidar do seu aquário: {nome}. Veja os detalhes e a disponibilidade na loja: {link}\n\n#ValenteFish #AquarismoMarinho'}
  }
};

export const arrivalPresetForCategory=category=>category==='corais'?'coral':category==='peixes'?'animal':'geral';
