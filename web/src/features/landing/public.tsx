import { BanksPage } from './banks'
import { LegalPage, legalPages } from './legal'
import LandingPage from './page'
import { PricingPage } from './pricing'
import { SamplePage } from './sample'

/** The pages that open without signing in, always. "/" is not one of them: for someone who is signed in it is the app. */
export const isPublic = (path: string) => path === '/welcome' || path === '/pricing' || path === '/sample-report' || path === '/banks' || path in legalPages

export function PublicPage({ path, signedIn }: { path: string, signedIn: boolean }) {
  if (path === '/pricing') return <PricingPage signedIn={signedIn}/>
  if (path === '/sample-report') return <SamplePage signedIn={signedIn}/>
  if (path === '/banks') return <BanksPage signedIn={signedIn}/>
  if (path in legalPages) return <LegalPage path={path} signedIn={signedIn}/>
  return <LandingPage signedIn={signedIn}/>
}
