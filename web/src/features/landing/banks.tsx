import { whatsApp } from '../../contact'
import { PublicBar, Shell } from './shell'

/** Only banks whose real statements we have read to the last balance, each with its logo in public/bank-logos. */
export const banks = [['Axis Bank', 'utib'], ['Bank of Baroda', 'barb'], ['Bank of Maharashtra', 'mahb'], ['Canara Bank', 'cnrb'], ['City Union Bank', 'ciub'], ['DBS Bank India', 'dbss'],
  ['Federal Bank', 'fdrl'], ['HDFC Bank', 'hdfc'], ['ICICI Bank', 'icic'], ['IDFC FIRST Bank', 'idfb'], ['Indian Bank', 'idib'], ['Indian Overseas Bank', 'ioba'], ['Karur Vysya Bank', 'kvbl'],
  ['Kotak Mahindra Bank', 'kkbk'], ['State Bank of India', 'sbin'], ['Tamilnad Mercantile Bank', 'tmbl'], ['Union Bank of India', 'ubin'], ['Yes Bank', 'yesb']]

export function BanksPage({ signedIn }: { signedIn: boolean }) {
  return <Shell bar={<PublicBar signedIn={signedIn}/>}>
    <main id="main">
      <section className="page-top"><h1>Banks we support.</h1>
        <p className="page-text">{banks.length} banks today, and new ones are added automatically.</p>
        <ul className="banks">{banks.map(([name, logo]) => <li key={logo}><span><img src={`/bank-logos/${logo}.svg`} alt="" width="46" height="46"/></span>{name}</li>)}</ul>
        <p className="banks-note">Logos belong to the banks. We are not their partners.</p>
      </section>
      <section className="contact new-bank" aria-labelledby="new-bank-title"><div><h2 id="new-bank-title">Don’t see your bank?</h2>
        <p>Upload your statement anyway. Our automatic bank update sets up a new bank while you wait, in about 5 minutes. If we can’t read it, your credit comes back.</p></div>
        <div className="contact-actions"><a className="gold" href={signedIn ? '/' : '/welcome'}>Upload statement</a><a href={whatsApp('Hi, do you support my bank? It is ')} target="_blank" rel="noopener noreferrer">WhatsApp us ↗</a></div></section>
    </main>
  </Shell>
}
