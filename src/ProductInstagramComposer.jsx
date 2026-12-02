import React,{useEffect,useState} from 'react';
import {AtSign,RefreshCw} from 'lucide-react';
import {api} from './commerce';
import {arrivalPresets} from '../shared/instagram-arrivals.js';
import {priceBRL} from '../shared/instagram-publishing.js';
import './product-instagram.css';

const endpoint='/api/marketing/instagram';

export default function ProductInstagramComposer({draft,notify,onDone}){
  const [format,setFormat]=useState(draft.format);
  const [preset,setPreset]=useState(draft.preset);
  const [mediaType,setMediaType]=useState(draft.mediaType||'image');
  const [preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('idle');
  const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
  useEffect(()=>{
    let active=true;
    setPreview(null);setError('');setBusy(true);
    api(endpoint,{method:'POST',body:{action:'product-preview',productId:draft.product.id,format,preset,mediaType},timeoutMs:45000})
      .then(result=>{if(active) setPreview(result)})
      .catch(failure=>{if(active) setError(failure.message||'Não foi possível gerar a prévia')})
      .finally(()=>{if(active) setBusy(false)});
    return()=>{active=false};
  },[draft.product.id,format,preset,mediaType]);
  const changeFormat=value=>{setFormat(value);setRequestId(crypto.randomUUID())};
  const changePreset=value=>{setPreset(value);setRequestId(crypto.randomUUID())};
  const changeMediaType=value=>{setMediaType(value);setRequestId(crypto.randomUUID())};
  const publish=async()=>{
    if(!preview||busy) return;
    setBusy(true);setError('');
    try{
      const result=await api(endpoint,{method:'POST',body:{action:'product-publish',productId:draft.product.id,format,preset,mediaType,
        requestId,fingerprint:preview.fingerprint},timeoutMs:90000});
      setStatus(result.status);
      if(result.status==='published') notify('Produto publicado no Instagram');
      else if(result.status==='failed'||result.status==='skipped'||result.status==='uncertain') setError(result.error||'Confira o Instagram antes de tentar novamente.');
    }catch(failure){setError(failure.message||'Não foi possível publicar. Confira o Instagram antes de tentar novamente.');}
    finally{setBusy(false);}
  };
  return <div className="product-instagram-composer">
    <p>O produto já está na loja. Escolha o formato e o modelo, confira a peça e publique quando estiver pronto.</p>
    <div className="product-instagram-options"><label>Formato<select value={format} disabled={busy||status!=='idle'} onChange={event=>changeFormat(event.target.value)}><option value="feed">Feed · 4:5</option><option value="story">Story · 9:16</option></select></label>
      <label>Mídia<select value={mediaType} disabled={busy||status!=='idle'} onChange={event=>changeMediaType(event.target.value)}><option value="image">Imagem</option><option value="video" disabled={!draft.product.media?.some(item=>item.kind==='video')}>Vídeo sem som</option></select></label>
      <label>Modelo<select value={preset} disabled={busy||status!=='idle'} onChange={event=>changePreset(event.target.value)}>{Object.entries(arrivalPresets).map(([id,item])=><option key={id} value={id}>{item.label}</option>)}</select></label></div>
    <div className="product-instagram-selected"><img src={draft.product.imageUrl} alt=""/><div><b>{draft.product.name}</b><strong>{priceBRL(draft.product.priceCents)}</strong></div></div>
    {error&&<p role="alert" className="commerce-error">{error}</p>}
    <div className="product-instagram-preview">{preview?.videoUrl?<video src={preview.videoUrl} muted playsInline controls loop aria-label={`Prévia do vídeo de ${draft.product.name}`}/>:preview?.image?<img src={preview.image} alt={`Prévia do ${format==='story'?'Story':'post'} de ${draft.product.name}`}/>:<div>{busy?'Preparando prévia…':'Prévia indisponível'}</div>}</div>
    {mediaType==='video'&&<p className="erp-meta">A prévia toca sem som. O servidor substitui o áudio original por silêncio antes de enviar. No Feed, o Instagram publica como Reel.</p>}
    {preview?.caption&&<div className="product-instagram-caption"><b>Legenda do Feed</b><p>{preview.caption}</p></div>}
    {format==='story'&&<p className="erp-meta">No Story, o nome e o modelo aparecem na imagem. O Instagram não usa legenda no Story enviado por esta integração.</p>}
    {status==='published'?<p role="status">Publicado no Instagram.</p>:status==='uncertain'||status==='failed'||status==='skipped'?<p className="erp-meta">O produto continua salvo na loja. Confira o Instagram antes de tentar outra publicação.</p>:null}
    <div className="product-instagram-actions"><button type="button" className="erp-ghost" onClick={onDone}>{status==='published'?'Concluir':'Deixar para depois'}</button>
      {status!=='published'&&status!=='uncertain'&&status!=='failed'&&status!=='skipped'&&<button type="button" disabled={busy||!preview} onClick={publish}>{busy?<RefreshCw size={16}/>:<AtSign size={16}/>}{status==='processing'?'Continuar envio':`Publicar no ${format==='story'?'Story':mediaType==='video'?'Reel':'Feed'}`}</button>}</div>
  </div>;
}
