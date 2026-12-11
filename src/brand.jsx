export function BrandLockup({layout='horizontal',className='',wordmark=false}){
  return (
    <span className={`brand-lockup brand-lockup-${layout}${wordmark?' brand-lockup-named':''} ${className}`.trim()}>
      <img src="/valente-fish-logo.png?v=3" alt={wordmark?'':'Valente Fish'}/>
      {wordmark&&<span className="brand-wordmark"><b>Valente Fish</b><small>Coral Farm</small></span>}
    </span>
  );
}
