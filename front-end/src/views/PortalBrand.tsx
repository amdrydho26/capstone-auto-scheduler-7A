import logo from '../assets/logo_uir.png'

export function PortalBrand() {
  return (
    <>
      <img className="uir-brand-logo" src={logo} alt="Universitas Islam Riau" />
      <span className="brand-titles"><strong>SIPMA</strong><span>Sistem Informasi Penjadwalan Mata Kuliah Akademik</span></span>
    </>
  )
}

export function DirectionIcon({ plus = false }: { plus?: boolean }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={plus ? 'M12 5v14M5 12h14' : 'M4 12h15m-6-6 6 6-6 6'} /></svg>
}