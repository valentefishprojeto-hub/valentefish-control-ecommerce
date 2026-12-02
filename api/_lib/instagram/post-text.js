import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

const fontfile=fileURLToPath(new URL('./fonts/Montserrat-Bold.ttf',import.meta.url));
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));

export async function postText(value,{size=32,color='#ffffff',maxWidth=940}={}){
  const safeColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#ffffff';
  const input=await sharp({text:{text:`<span foreground="${safeColor}">${escape(value)}</span>`,font:`Montserrat ${size}`,fontfile,rgba:true}}).png().toBuffer();
  const {width}=await sharp(input).metadata();
  return width>maxWidth?sharp(input).resize({width:maxWidth}).png().toBuffer():input;
}
