import sharp from 'sharp';

const color=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#75d8ca';

export async function framedPhoto(image,width,height,{accent,fit='cover',background='#173842'}={}){
  const inset=16,innerWidth=width-inset*2,innerHeight=height-inset*2;
  const picture=await sharp(image).rotate().resize(innerWidth,innerHeight,{fit,position:'attention',background}).png().toBuffer();
  const mask=Buffer.from(`<svg width="${innerWidth}" height="${innerHeight}"><rect width="${innerWidth}" height="${innerHeight}" rx="14" fill="#fff"/></svg>`);
  const rounded=await sharp(picture).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
  const frame=Buffer.from(`<svg width="${width}" height="${height}"><rect x="1" y="1" width="${width-2}" height="${height-2}" rx="30" fill="${color(accent)}"/><rect x="7" y="7" width="${width-14}" height="${height-14}" rx="24" fill="#ffffff" opacity=".7"/></svg>`);
  return sharp({create:{width,height,channels:4,background:'#00000000'}})
    .composite([{input:frame,left:0,top:0},{input:rounded,left:inset,top:inset}]).png().toBuffer();
}

export async function framedLogo(image,{size=166,accent}={}){
  const diameter=size-30;
  const picture=await sharp(image).rotate().resize(diameter,diameter,{fit:'cover'}).png().toBuffer();
  const mask=Buffer.from(`<svg width="${diameter}" height="${diameter}"><circle cx="${diameter/2}" cy="${diameter/2}" r="${diameter/2}" fill="#fff"/></svg>`);
  const round=await sharp(picture).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
  const rim=Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size/2}" cy="${size/2}" r="${size/2-3}" fill="#062631" stroke="${color(accent)}" stroke-width="6"/><circle cx="${size/2}" cy="${size/2}" r="${size/2-12}" fill="none" stroke="#ffffff" stroke-width="3" opacity=".8"/></svg>`);
  return sharp({create:{width:size,height:size,channels:4,background:'#00000000'}})
    .composite([{input:rim,left:0,top:0},{input:round,left:15,top:15}]).png().toBuffer();
}
