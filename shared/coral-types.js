// Grupos de navegação do aquarismo, não identificação taxonômica da espécie.
export const coralTypes={
  sps:{label:'SPS',description:'Corais pétreos de pólipos pequenos'},
  lps:{label:'LPS',description:'Corais pétreos de pólipos grandes'},
  soft:{label:'Soft',description:'Corais moles'},
  zoanthid:{label:'Zoanthus e Palythoa',description:'Zoantídeos'},
  corallimorph:{label:'Mushrooms e Ricordeas',description:'Coralimorfários'},
  other:{label:'Outros corais',description:'Tipo definido pela equipe'}
};

const genera={
  sps:['Acropora','Montipora','Pocillopora','Stylophora','Seriatopora','Porites','Cyphastrea','Psammocora','Pavona','Hydnophora'],
  lps:['Acanthophyllia','Acanthastrea','Micromussa','Euphyllia','Favia','Favites','Goniopora','Alveopora','Scolymia','Lobophyllia','Trachyphyllia','Catalaphyllia','Blastomussa','Caulastrea','Fungia','Cynarina','Dendrophyllia','Tubastraea','Chalice'],
  soft:['Sarcophyton','Sinularia','Xenia','Capnella','Nepthea','Dendronephthya','Briareum','Pachyclavularia'],
  zoanthid:['Zoanthus','Palythoa','Protopalythoa'],
  corallimorph:['Rhodactis','Ricordea','Discosoma','Mushroom']
};
const aliases={lps:['Torch','Hammer','Frogspawn','Acan','Scoly'],soft:['Kenya Tree','Green Star Polyp'],corallimorph:['Bounce Mushroom']};
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function suggestCoralType(...values){
  const text=normalize(values.filter(Boolean).join(' '));
  if(!text) return null;
  const matches=[];
  for(const [type,names] of Object.entries(genera)){
    const name=[...names,...(aliases[type]||[])].find(item=>new RegExp(`(^|[^a-z])${normalize(item).replace(/ /g,'\\s+')}([^a-z]|$)`,'i').test(text));
    if(name) matches.push({type,subtype:name});
  }
  return matches.length===1?matches[0]:null;
}

export function coralTypeFor(product){
  const explicit=product.coralType||product.metadata?.coral_type;
  return Object.hasOwn(coralTypes,explicit)?explicit:suggestCoralType(product.name,product.familyName,product.metadata?.family)?.type||'other';
}

export function parseHashtags(value){
  const words=Array.isArray(value)?value:String(value||'').split(/[\s,;]+/);
  return [...new Set(words.map(word=>normalize(word).replace(/^#+/,'').replace(/[^a-z0-9_]/g,'')).filter(Boolean))].slice(0,8);
}
