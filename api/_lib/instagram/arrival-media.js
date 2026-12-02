import sharp from 'sharp';
import {formats,priceBRL,captionFor} from '../../../shared/instagram-publishing.js';
import {fetchImage,productPhoto} from './publishing-media.js';

const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const photo=(buffer,width,height,fit='cover',background='#ffffff')=>sharp(buffer).rotate().resize(width,height,{fit,background}).jpeg({quality:91}).toBuffer();
function nameLines(name){
  const words=String(name).split(/\s+/),lines=[''];
  for(const word of words){const last=lines.length-1;if((lines[last]+' '+word).length>27&&lines[last]) lines.push(word);else lines[last]+=(lines[last]?' ':'')+word;}
  return lines.slice(0,2);
}

// As fotos decorativas são quadros do vídeo real de recife já usado na loja.
// A foto cadastrada do produto continua em destaque e nunca é substituída.
export async function renderArrivalPublication(product,config,format,{env=process.env,fetch:request=fetch}={}){
  const dimensions=formats[format];if(!dimensions) throw new Error('Formato inválido');
  const {width,height}=dimensions,theme=config.arrivalTheme;
  if(!['animal','coral','geral'].includes(theme)) throw new Error('Modelo inválido');
  const load=value=>fetchImage(value,{env,fetch:request});
  const [main,logo,...decor]=await Promise.all([
    load(productPhoto(product)),config.logoUrl?load(config.logoUrl):null,
    ...(theme==='geral'?[]:[load('/store/instagram-coral-reef.jpg'),load('/store/instagram-coral-anemone.jpg')])
  ]);
  const isStory=format==='story';
  const mainTop=isStory?345:235,mainHeight=isStory?1000:660;
  const mainLeft=70,mainWidth=940;
  const lowerTop=mainTop+mainHeight+25;
  const overlays=[];
  if(theme==='animal'){
    const water=await load('/store/hero-bg.jpg');
    overlays.push({input:await photo(water,width,height),left:0,top:0});
    const dark=Buffer.from(`<svg width="1080" height="${height}"><rect width="1080" height="${height}" fill="#062631" opacity=".68"/></svg>`);
    overlays.push({input:dark,left:0,top:0});
    const stripTop=isStory?1300:915,stripHeight=isStory?240:150;
    overlays.push({input:await photo(decor[0],452,stripHeight),left:70,top:stripTop});
    overlays.push({input:await photo(decor[1],452,stripHeight),left:558,top:stripTop});
  }else if(theme==='coral'){
    overlays.push({input:await photo(decor[0],width,height),left:0,top:0});
    overlays.push({input:Buffer.from(`<svg width="1080" height="${height}"><rect width="1080" height="${height}" fill="#06242b" opacity=".66"/><rect x="0" y="0" width="1080" height="210" fill="#061e29" opacity=".75"/></svg>`),left:0,top:0});
    const stripTop=isStory?1370:955,stripHeight=isStory?170:110;
    overlays.push({input:await photo(decor[1],940,stripHeight),left:70,top:stripTop});
  }
  const mainImage=await photo(main,mainWidth,mainHeight,theme==='geral'?'contain':'cover',theme==='geral'?'#1d4550':'#ffffff');
  overlays.push({input:mainImage,left:mainLeft,top:mainTop});
  const label=captionFor(config.title,product,env.APP_URL);
  const footer=captionFor(config.footer,product,env.APP_URL);
  const accent=config.accent;
  const nameY=theme==='geral'?lowerTop+70:isStory?1585:1120;
  const nameRows=nameLines(product.name);
  const nameMarkup=nameRows.map((line,index)=>`<text x="70" y="${nameY+index*58}" font-family="sans-serif" font-size="50" font-weight="700" fill="#ffffff">${escape(line)}</text>`).join('');
  const priceY=nameY+nameRows.length*58+20;
  const footerY=height-72;
  const bubbles=theme==='animal'?`<g fill="none" stroke="#b3f6f2" stroke-width="3" opacity=".55"><circle cx="920" cy="190" r="18"/><circle cx="985" cy="260" r="8"/><circle cx="102" cy="${mainTop-38}" r="10"/></g>`:'';
  const svg=`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg">
    ${bubbles}
    <rect x="70" y="${mainTop}" width="940" height="${mainHeight}" rx="12" fill="none" stroke="${escape(accent)}" stroke-width="8"/>
    ${theme==='animal'?`<rect x="70" y="${isStory?1300:915}" width="452" height="${isStory?240:150}" rx="6" fill="none" stroke="#ffffff" stroke-width="4"/><rect x="558" y="${isStory?1300:915}" width="452" height="${isStory?240:150}" rx="6" fill="none" stroke="#ffffff" stroke-width="4"/>`:''}
    ${theme==='coral'?`<rect x="70" y="${isStory?1370:955}" width="940" height="${isStory?170:110}" rx="6" fill="none" stroke="#ffffff" stroke-width="4"/>`:''}
    ${nameLines(label).map((line,index)=>`<text x="70" y="${(isStory?220:125)+index*35}" font-family="sans-serif" font-size="27" font-weight="700" letter-spacing="2" fill="${escape(accent)}">${escape(line)}</text>`).join('')}
    ${nameMarkup}
    ${config.showPrice?`<text x="70" y="${priceY}" font-family="sans-serif" font-size="41" font-weight="700" fill="${escape(accent)}">${escape(priceBRL(product.price_cents))}</text>`:''}
    <text x="70" y="${footerY}" font-family="sans-serif" font-size="27" fill="#ffffff">${escape(footer.slice(0,57))}</text>
  </svg>`;
  // O fundo do tema geral é composto antes da foto para não cobri-la.
  if(theme==='geral') overlays.unshift({input:Buffer.from(`<svg width="1080" height="${height}"><rect width="1080" height="${height}" fill="${escape(config.background)}"/><rect x="42" y="${mainTop-28}" width="996" height="${mainHeight+56}" rx="28" fill="#ffffff" opacity=".08"/></svg>`),left:0,top:0});
  overlays.push({input:Buffer.from(svg),left:0,top:0});
  if(logo) overlays.push({input:await sharp(logo).resize(145,145,{fit:'contain',background:'#00000000'}).png().toBuffer(),left:865,top:isStory?65:30});
  return sharp({create:{width,height,channels:3,background:'#082b36'}}).composite(overlays).jpeg({quality:92,chromaSubsampling:'4:4:4'}).toBuffer();
}
