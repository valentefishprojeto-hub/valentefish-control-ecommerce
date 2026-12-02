import {defaults} from './instagram-publishing.js';

export const arrivalPresets={
  novidade:{
    label:'Novidade na loja',
    config:{...defaults,title:'Novidade na loja',footer:'Conheça no site • @valentefish',
      caption:'Tem novidade na Valente Fish! {nome} chegou à nossa loja online. Veja fotos, detalhes e disponibilidade: {link}\n\n#ValenteFish #AquarismoMarinho'}
  },
  destaque:{
    label:'Conheça este destaque',
    config:{...defaults,layout:'bold',background:'#12313c',accent:'#ffb76b',title:'Conheça de perto',footer:'Veja na loja online • @valentefish',
      caption:'Um novo destaque para quem ama aquarismo marinho: {nome}. Confira as informações na loja: {link}\n\n#ValenteFish #AquarismoMarinho'}
  },
  colecao:{
    label:'Chegou à coleção',
    config:{...defaults,layout:'editorial',background:'#f4efe6',foreground:'#173e45',accent:'#bd684b',title:'Chegou à coleção',footer:'Descubra no site • @valentefish',
      caption:'A coleção da Valente Fish ganhou uma novidade: {nome}. Conheça a peça e confira a disponibilidade no site: {link}\n\n#ValenteFish #AquarismoMarinho'}
  }
};
