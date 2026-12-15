import React,{useEffect,useMemo,useRef,useState} from 'react';
import {MAX_MEDIA_BYTES} from '../shared/media-types.js';
import {QUALITY_OPTIONS,estimateSegment,fitRange,formatClock,formatMb,prepareVideo,readVideoMeta} from './mediaUpload';

// Editor de cortes: o cliente escolhe o trecho e a qualidade, vê o tamanho final, confere a prévia e só então usa o vídeo.
export default function VideoTrimmer({file,quality:initialQuality='original',onConfirm,onCancel}){
  const player=useRef(null);
  const [meta,setMeta]=useState(null);
  const [error,setError]=useState('');
  const [quality,setQuality]=useState(initialQuality);
  const [range,setRange]=useState({start:0,end:0});
  const [touched,setTouched]=useState(false);
  const [stage,setStage]=useState('edit');
  const [progress,setProgress]=useState(0);
  const [result,setResult]=useState(null);
  const sourceUrl=useMemo(()=>URL.createObjectURL(file),[file]);
  const resultUrl=useMemo(()=>result?URL.createObjectURL(result.file):'',[result]);
  useEffect(()=>()=>URL.revokeObjectURL(sourceUrl),[sourceUrl]);
  useEffect(()=>()=>{if(resultUrl) URL.revokeObjectURL(resultUrl)},[resultUrl]);
  useEffect(()=>{
    let alive=true;
    readVideoMeta(file).then(data=>{
      if(!alive) return;
      setMeta(data);
      setRange(fitRange({meta:data,size:file.size,quality:initialQuality}));
    }).catch(failure=>alive&&setError(failure.message));
    return()=>{alive=false};
  },[file,initialQuality]);
  const estimate=meta?estimateSegment({meta,size:file.size,start:range.start,end:range.end,quality}):null;
  const fits=estimate?estimate.bytes<=MAX_MEDIA_BYTES*0.95:false;
  const seek=time=>{if(player.current) player.current.currentTime=time};
  const changeStart=value=>{
    setTouched(true);
    const start=Math.min(Number(value),range.end-1);
    setRange(current=>({...current,start:Math.max(0,start)}));
    seek(Math.max(0,start));
  };
  const changeEnd=value=>{
    setTouched(true);
    const end=Math.max(Number(value),range.start+1);
    setRange(current=>({...current,end:Math.min(meta.duration,end)}));
    seek(Math.min(meta.duration,end)-0.1);
  };
  const changeQuality=value=>{
    setQuality(value);
    if(meta&&!touched) setRange(fitRange({meta,size:file.size,quality:value}));
  };
  const refit=()=>{
    setTouched(false);
    setRange(fitRange({meta,size:file.size,quality}));
    seek(0);
  };
  const playRange=()=>{
    const video=player.current;
    if(!video) return;
    video.currentTime=range.start;
    video.play().catch(()=>{});
  };
  // Prévia ao vivo: o player só toca dentro do trecho escolhido.
  const guard=()=>{
    const video=player.current;
    if(video&&stage==='edit'&&video.currentTime>=range.end){video.pause();video.currentTime=range.start}
  };
  const process=async()=>{
    setStage('processing');
    setProgress(0);
    setError('');
    try{
      const prepared=await prepareVideo(file,{quality,start:range.start,end:range.end,onProgress:setProgress});
      setResult(prepared);
      setStage('review');
    }catch(failure){
      setError(failure.message||'Não foi possível ajustar o vídeo');
      setStage('edit');
    }
  };
  if(error&&!meta) return <div className="erp-trimmer"><p className="erp-media-error" role="alert">{error}</p><button type="button" className="erp-ghost" onClick={onCancel}>Fechar</button></div>;
  if(!meta) return <div className="erp-trimmer"><p>Lendo o vídeo…</p></div>;
  if(stage==='review'&&result) return <div className="erp-trimmer">
    <b>Prévia do vídeo que vai para a loja</b>
    <video key={resultUrl} src={resultUrl} controls playsInline autoPlay muted loop/>
    <small>{result.note||`Tamanho final: ${formatMb(result.file.size)}.`}</small>
    <div className="erp-trimmer-actions">
      <button type="button" onClick={()=>onConfirm(result.file,result.note)}>Usar este vídeo</button>
      <button type="button" className="erp-ghost" onClick={()=>{setResult(null);setStage('edit')}}>Voltar a editar</button>
    </div>
  </div>;
  const busy=stage==='processing';
  return <div className="erp-trimmer">
    <b>Cortar vídeo</b>
    <small>O arquivo tem {formatClock(meta.duration)} e {formatMb(file.size)}. O limite do site é {formatMb(MAX_MEDIA_BYTES)}. Escolha o trecho e a qualidade.</small>
    <video ref={player} src={sourceUrl} controls playsInline preload="metadata" onTimeUpdate={guard} onPlay={event=>{const video=event.currentTarget;if(video.currentTime<range.start||video.currentTime>=range.end) video.currentTime=range.start}}/>
    <label>Início <b>{formatClock(range.start)}</b><input type="range" min="0" max={meta.duration} step="0.1" value={range.start} disabled={busy} onChange={event=>changeStart(event.target.value)}/></label>
    <label>Fim <b>{formatClock(range.end)}</b><input type="range" min="0" max={meta.duration} step="0.1" value={range.end} disabled={busy} onChange={event=>changeEnd(event.target.value)}/></label>
    <label>Qualidade<select value={quality} disabled={busy} onChange={event=>changeQuality(event.target.value)}>{QUALITY_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <p className={`erp-trimmer-size ${fits?'ok':'over'}`} role="status">Trecho de {formatClock(range.end-range.start)} · tamanho estimado {formatMb(estimate.bytes)} de {formatMb(MAX_MEDIA_BYTES)}{fits?'':' — encurte o trecho ou baixe a qualidade'}</p>
    {error&&<p className="erp-media-error" role="alert">{error}</p>}
    {busy&&<div className="erp-media-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}><div><i style={{width:`${progress}%`}}/></div><small>Ajustando vídeo · {progress}% · mantenha esta tela aberta e acesa</small></div>}
    <div className="erp-trimmer-actions">
      <button type="button" className="erp-ghost" disabled={busy} onClick={playRange}>Ver trecho</button>
      <button type="button" className="erp-ghost" disabled={busy} onClick={refit}>Ajustar para caber</button>
      <button type="button" disabled={busy||!fits} onClick={process}>Gerar prévia</button>
      <button type="button" className="erp-ghost" disabled={busy} onClick={onCancel}>Cancelar</button>
    </div>
  </div>;
}
