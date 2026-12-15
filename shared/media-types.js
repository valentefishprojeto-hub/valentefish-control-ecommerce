export const MAX_MEDIA_BYTES=250*1024*1024;

const BY_EXTENSION={
  jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',
  mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',ogv:'video/ogg',ogg:'video/ogg',
  '3gp':'video/3gpp','3gpp':'video/3gpp'
};
const ALIASES={'image/jpg':'image/jpeg','video/x-m4v':'video/mp4','video/mpeg4':'video/mp4','video/x-quicktime':'video/quicktime'};
const ALLOWED=new Set(Object.values(BY_EXTENSION));

// Celulares e o Windows costumam mandar o tipo vazio ou fora do padrão; o nome do arquivo resolve.
export function resolveMediaType(name,type){
  const declared=String(type||'').toLowerCase().trim();
  const normalized=ALIASES[declared]||declared;
  if(ALLOWED.has(normalized)) return normalized;
  const extension=String(name||'').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return BY_EXTENSION[extension]||'';
}

export function mediaKind(type){return String(type).startsWith('video/')?'video':'image'}

export function mediaProblem(file,{allowLargeVideo=false}={}){
  const type=resolveMediaType(file?.name,file?.type);
  if(!type) return `"${file?.name||'arquivo'}" não é aceito. Use foto (JPG, PNG, WEBP) ou vídeo (MP4, MOV, WEBM).`;
  if(Number(file?.size)>MAX_MEDIA_BYTES&&!(allowLargeVideo&&mediaKind(type)==='video')) return `"${file.name}" tem ${(file.size/1048576).toFixed(0)} MB. O limite é 250 MB: grave um vídeo mais curto ou em qualidade menor.`;
  return '';
}
