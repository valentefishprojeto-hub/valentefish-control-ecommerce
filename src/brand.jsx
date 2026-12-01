export function BrandLockup({layout='horizontal',className=''}){
  return (
    <span className={`brand-lockup brand-lockup-${layout} ${className}`.trim()}>
      <img src="/valente-fish-logo.png?v=3" alt="Valente Fish"/>
    </span>
  );
}
