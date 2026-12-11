import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {formats,priceBRL} from '../../../shared/instagram-publishing.js';
import {fetchImage,productPhoto} from './publishing-media.js';
import {postText} from './post-text.js';

const backgroundUrl=new URL('../../../public/store/instagram-highlight-template.png',import.meta.url);
let backgroundPromise;
const background=()=>backgroundPromise??=readFile(backgroundUrl);

function nameLines(name){
  const words=String(name).split(/\s+/),lines=[''];
  for(const word of words){const last=lines.length-1;if((lines[last]+' '+word).length>27&&lines[last]) lines.push(word);else lines[last]+=(lines[last]?' ':'')+word;}
  return lines.slice(0,2);
}

async function productImage(image,width,height){
  // Remove only near-white pixels connected to the outer edge. White details
  // inside a fish or product remain untouched.
  const {data,info}=await sharp(image).rotate().resize({width:1200,height:1200,fit:'inside'})
    .ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const {width:sourceWidth,height:sourceHeight,channels}=info;
  const visited=new Uint8Array(sourceWidth*sourceHeight),queue=[];
  const isWhite=index=>{
    const offset=index*channels;
    return data[offset]>238&&data[offset+1]>238&&data[offset+2]>238;
  };
  const add=index=>{if(!visited[index]&&isWhite(index)){visited[index]=1;queue.push(index)}};
  for(let x=0;x<sourceWidth;x++){add(x);add((sourceHeight-1)*sourceWidth+x)}
  for(let y=0;y<sourceHeight;y++){add(y*sourceWidth);add(y*sourceWidth+sourceWidth-1)}
  for(let cursor=0;cursor<queue.length;cursor++){
    const index=queue[cursor],x=index%sourceWidth,y=Math.floor(index/sourceWidth);
    data[index*channels+3]=0;
    if(x>0) add(index-1);if(x<sourceWidth-1) add(index+1);
    if(y>0) add(index-sourceWidth);if(y<sourceHeight-1) add(index+sourceWidth);
  }
  return sharp(data,{raw:info}).resize(width,height,{fit:'contain',background:'#00000000'}).png().toBuffer();
}

export async function renderArrivalPublication(product,config,format,{env=process.env,fetch:request=fetch}={}){
  const dimensions=formats[format];if(!dimensions) throw new Error('Formato inválido');
  const {width,height}=dimensions;
  if(config.arrivalTheme&&!['animal','coral','geral'].includes(config.arrivalTheme)) throw new Error('Modelo inválido');
  const [photo,backdrop]=await Promise.all([fetchImage(productPhoto(product),{env,fetch:request}),background()]);
  const isStory=format==='story';
  const backdropImage=await sharp(backdrop).resize(width,height,{fit:'cover',position:'centre'}).jpeg({quality:94}).toBuffer();
  const photoTop=isStory?460:345,photoHeight=isStory?830:480,photoWidth=860;
  const overlays=[{input:await productImage(photo,photoWidth,photoHeight),left:110,top:photoTop}];
  const lines=nameLines(product.name),nameTop=isStory?1320:850;
  const centeredText=async(value,options,top)=>{
    const input=await postText(value,options);
    const {width:textWidth}=await sharp(input).metadata();
    overlays.push({input,left:Math.round((width-textWidth)/2),top});
  };
  for(const [index,line] of lines.entries()) await centeredText(line,{size:49,color:'#ffffff',maxWidth:900},nameTop+index*60);
  if(config.showPrice) await centeredText(priceBRL(product.price_cents),{size:43,color:'#9de7de',maxWidth:900},nameTop+lines.length*60+18);
  return sharp(backdropImage).composite(overlays).jpeg({quality:93,chromaSubsampling:'4:4:4'}).toBuffer();
}
