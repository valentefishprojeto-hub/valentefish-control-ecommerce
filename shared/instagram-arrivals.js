import {defaults} from './instagram-publishing.js';

export const arrivalPresets={
  animal:{
    label:'Animal • foto do produto',
    config:{...defaults,arrivalTheme:'animal',title:'Novo animal disponível',footer:'Conheça na loja • @valentefish',
      caption:'Novo animal disponível na Valente Fish: {nome}. Veja as fotos e confira a disponibilidade: {link}\n\n#ValenteFish #AquarismoMarinho'}
  },
  coral:{
    label:'Coral • foto do produto',
    config:{...defaults,arrivalTheme:'coral',title:'Novo coral disponível',footer:'Explore na loja • @valentefish',
      caption:'Novo coral disponível na Valente Fish: {nome}. Conheça esta peça e confira a disponibilidade: {link}\n\n#ValenteFish #Corais'}
  },
  geral:{
    label:'Produto geral • visual limpo',
    config:{...defaults,arrivalTheme:'geral',background:'#173842',accent:'#75d8ca',title:'Novo produto disponível',footer:'Veja na loja • @valentefish',
      caption:'Novo produto disponível na Valente Fish: {nome}. Veja os detalhes e a disponibilidade: {link}\n\n#ValenteFish #AquarismoMarinho'}
  }
};

export const arrivalPresetForCategory=category=>category==='corais'?'coral':['peixes','anemonas'].includes(category)?'animal':'geral';
