import sharp from 'sharp';
import {formats,priceBRL,templateText} from '../../../shared/instagram-publishing.js';
import {fetchImage,productPhoto} from './publishing-media.js';
import {framedPhoto,framedLogo} from './post-frames.js';
import {postText} from './post-text.js';

const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
function nameLines(name){
  const words=String(name).split(/\s+/),lines=[''];
  for(const word of words){const last=lines.length-1;if((lines[last]+' '+word).length>27&&lines[last]) lines.push(word);else lines[last]+=(lines[last]?' ':'')+word;}
  return lines.slice(0,2);
}

export async function renderArrivalPublication(product,config,format,{env=process.env,fetch:request=fetch}={}){
  const dimensions=formats[format];if(!dimensions) throw new Error('Formato inválido');
  const {width,height}=dimensions,theme=config.arrivalTheme;
  if(!['animal','coral','geral'].includes(theme)) throw new Error('Modelo inválido');
  const load=value=>fetchImage(value,{env,fetch:request});
  const [main,logo]=await Promise.all([load(productPhoto(product)),config.logoUrl?load(config.logoUrl):null]);
  const isStory=format==='story';
  const mainTop=isStory?345:235,mainHeight=isStory?1000:660;
  const mainLeft=70,mainWidth=940;
  const lowerTop=mainTop+mainHeight+25;
  const overlays=[];
  const backgrounds={animal:'#062e40',coral:'#243641',geral:config.background};
  overlays.push({input:Buffer.from(`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="1080" height="${height}" fill="${escape(backgrounds[theme])}"/><circle cx="930" cy="${isStory?520:390}" r="420" fill="${escape(config.accent)}" opacity=".09"/></svg>`),left:0,top:0});
  const mainImage=await framedPhoto(main,mainWidth,mainHeight,{accent:config.accent,fit:'contain',background:backgrounds[theme]});
  overlays.push({input:mainImage,left:mainLeft,top:mainTop});
  const label=templateText(config.title,product,env.APP_URL);
  const footer=templateText(config.footer,product,env.APP_URL);
  const accent=config.accent;
  const nameY=lowerTop+25;
  const nameRows=nameLines(product.name);
  const priceY=nameY+nameRows.length*58+12;
  const footerY=height-104;
  const bubbles=theme==='animal'?`<g fill="none" stroke="#b3f6f2" stroke-width="3" opacity=".55"><circle cx="920" cy="190" r="18"/><circle cx="985" cy="260" r="8"/><circle cx="102" cy="${mainTop-38}" r="10"/></g>`:'';
  const svg=`<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg">
    ${bubbles}
  </svg>`;
  overlays.push({input:Buffer.from(svg),left:0,top:0});
  const addText=async(value,top,size,color,maxWidth=940)=>{
    if(!value) return;
    overlays.push({input:await postText(value,{size,color,maxWidth}),left:70,top});
  };
  for(const [index,line] of nameLines(label).entries()) await addText(line,(isStory?184:90)+index*38,27,accent);
  for(const [index,line] of nameRows.entries()) await addText(line,nameY+index*58,50,'#ffffff');
  if(config.showPrice) await addText(priceBRL(product.price_cents),priceY,41,accent);
  await addText(footer.slice(0,57),footerY,27,'#ffffff');
  if(logo) overlays.push({input:await framedLogo(logo,{size:166,accent}),left:844,top:isStory?65:30});
  return sharp({create:{width,height,channels:3,background:'#082b36'}}).composite(overlays).jpeg({quality:92,chromaSubsampling:'4:4:4'}).toBuffer();
}
