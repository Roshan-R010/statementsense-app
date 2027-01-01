import type { ReactNode } from 'react'
import { LIMITS, PLANS } from '../../../../contracts/v2/types'
import { PublicBar, Shell } from './shell'

const mail = <a href="mailto:hey.statementsense@gmail.com">hey.statementsense@gmail.com</a>
const rupees = (paise: number) => `₹${new Intl.NumberFormat('en-IN').format(paise / 100)}`
const bot = <>The Telegram bot @Statementsensebot has its own version: send it /terms or /privacy.</>

// The website's own texts. Change the date with the text.
export const legalPages: Record<string, { title: string, date: string, text: ReactNode }> = {
  '/terms': { title: 'Terms & Conditions', date: '30 December 2026', text: <>
    <p>These terms apply when you use the StatementSense website. By using it or paying for reports, you agree to them. {bot}</p>
    <h2>1. The service</h2>
    <p>StatementSense reads the bank statements you upload (PDF or Excel) and makes a report: cashflow, loans and EMIs, cheque and ECS returns, recurring payments, parties and balance checks. Up to {LIMITS.filesPerReport} statements of one bank go into one report.</p>
    <h2>2. Who can use it</h2>
    <p>You must be 18 or over. You sign in with your Google account; keep it secure.</p>
    <h2>3. Prices and payment</h2>
    <ul>{PLANS.map(plan => <li key={plan.id}>{plan.name}: {rupees(plan.pricePaise)} for {plan.reports === 1 ? '1 report' : `up to ${plan.reports} reports`}, valid for {plan.days} days.</li>)}</ul>
    <p>Payments are taken by Razorpay. Nothing renews automatically.</p>
    <ul>
      <li>A report is counted only when it is ready. If we cannot make it, the credit comes back.</li>
      <li>The 30 days start when the payment is confirmed. Reports not used within them expire, also a single report.</li>
      <li>Buying a plan while one is running starts a new 30 days at once, and the unused reports move into it.</li>
      <li>A single report has its own 30 days and does not make a plan longer. The reports that expire first are used first.</li>
      <li>Reports bought on the website and plans bought in the Telegram bot are separate.</li>
    </ul>
    <p>Prices may change. A change never affects what is already paid for.</p>
    <h2>4. Your responsibilities</h2>
    <ul>
      <li>Upload only statements you are allowed to use. For someone else’s statement, show them the <a href="/privacy">Privacy Policy</a> and get their permission first.</li>
      <li>Do not upload files that are not bank statements, try to break or overload the service, or resell it without our written permission.</li>
    </ul>
    <h2>5. Accuracy</h2>
    <p>Automatic reading can miss or misread entries. Balance checks cannot find every error, and cannot prove that a statement is genuine. Check the report against the original before relying on it. StatementSense does not give financial advice or approve loans. Your decisions remain your own.</p>
    <h2>6. Availability</h2>
    <p>We try to keep the service running at all times but cannot guarantee it.</p>
    <h2>7. Liability</h2>
    <p>As far as the law allows, our total liability for any claim is limited to the amount you paid for the plan or report in question. We are not liable for lending or business decisions made with a report.</p>
    <h2>8. Suspension</h2>
    <p>We may suspend access that breaks these terms. If we suspend a paid plan without a breach on your part, we refund the unused part.</p>
    <h2>9. Refunds</h2>
    <p>See the <a href="/refunds">Cancellation & Refund Policy</a>.</p>
    <h2>10. Changes and law</h2>
    <p>We may update these terms; the date above shows the latest version. They are governed by the laws of India. Courts in Chennai, Tamil Nadu have jurisdiction.</p>
    <h2>11. Contact</h2><p>{mail}</p></> },
  '/privacy': { title: 'Privacy Policy', date: '1 January 2027', text: <>
    <p>This policy is about the StatementSense website: what we collect, why, who it goes to and how long we keep it. {bot}</p>
    <h2>1. What we keep</h2>
    <ul>
      <li>Your name and email address from Google, to give you an account, and when you last signed in and visited.</li>
      <li>Your workspaces and reports, and the names of the files you uploaded.</li>
      <li>Payments, amounts and credits, for billing.</li>
      <li>Technical records, such as times and internet addresses, for security.</li>
    </ul>
    <h2>2. Your statements</h2>
    <ul>
      <li>Files you choose before signing in stay in your browser. They are sent only when you are signed in and the report starts.</li>
      <li>We use them to make your report: account details, dates, descriptions, amounts, balances and other parties.</li>
      <li>A file’s password is encrypted when it reaches us, used to open that file, and deleted with it. Never send a banking password, PIN or OTP.</li>
    </ul>
    <h2>3. Who else handles your data</h2>
    <ul>
      <li><b>Google</b> signs you in.</li>
      <li><b>Supabase</b> and <b>Cloudflare</b> run our database, private file storage and connections.</li>
      <li><b>Amazon Web Services</b> runs the computer that makes the reports.</li>
      <li><b>Anthropic (Claude AI)</b> may receive masked text from a statement when our reader needs help: its first pages when the layout is new to us, its first and last pages to find the opening balance, and some entries when they cannot be read. Dates and bank details may remain, and masking can miss something. It never receives the file or its password.</li>
      <li><b>Resend</b> sends our emails, such as the one after you sign in. It receives your email address, never a statement.</li>
      <li><b>Razorpay</b> takes payments, under its <a href="https://razorpay.com/privacy/">own policy</a>. We never see your card details.</li>
    </ul>
    <p>We do not sell your data or use it for advertising. We look at a report or file only when needed to fix a problem or when you ask us to.</p>
    <h2>4. How long we keep it</h2>
    <ul>
      <li>Uploaded statements: deleted once the report is ready, and after {LIMITS.uploadHours} hours at the latest.</li>
      <li>Reports: {LIMITS.reportDays} days, or until you delete them.</li>
      <li>Your account: until you delete it in Settings. This also deletes your workspaces and reports.</li>
      <li>Payment records: as long as Indian tax and accounting law asks, without your name after you delete your account.</li>
    </ul>
    <h2>5. Your rights</h2>
    <p>To see, correct or delete your data, withdraw permission or complain, email {mail}. If someone else uploaded your statement, you can write to us directly. We may need to check who you are. We reply within 30 days. Do not attach a statement or password.</p>
    <h2>6. Changes</h2><p>If this policy changes, we update the date above.</p></> },
  '/refunds': { title: 'Cancellation & Refund Policy', date: '30 December 2026', text: <>
    <h2>Changing your mind</h2>
    <p>You can ask for a full refund if both are true when you email us:</p>
    <ol>
      <li>It is within <b>48 hours</b> of the payment.</li>
      <li>For a plan: you have made at most <b>one report</b> with it. For a single report: you have <b>not used</b> it. Reports that failed do not count.</li>
    </ol>
    <p>The refund takes back the reports that were bought.</p>
    <h2>Stopping</h2>
    <p>Nothing renews automatically, so there is nothing to cancel. Reports that expire unused have no cash value.</p>
    <h2>Payment and service problems</h2>
    <p>The limits above do not apply here.</p>
    <ul>
      <li>Charged, but nothing was added: we add it or refund it in full.</li>
      <li>Charged twice: we refund the extra payment.</li>
      <li>We suspend your paid plan without a breach on your part: we refund the unused part.</li>
      <li>The service was faulty or not as promised: write to us. This policy does not limit your rights under the law.</li>
    </ul>
    <h2>How to ask</h2>
    <p>Email {mail} from the address you sign in with. Give the payment date or Razorpay payment ID. Do not attach statements, passwords or OTPs. We reply within 2 working days.</p>
    <h2>When the money arrives</h2>
    <p>Approved refunds go back through Razorpay to the way you paid, within 2 working days. Your bank may take 5 to 7 working days more to show it.</p></> },
  '/shipping': { title: 'Delivery', date: '30 December 2026', text: <>
    <p>StatementSense is a digital service. Nothing is shipped.</p>
    <ul>
      <li>What you buy is added to your account as soon as Razorpay confirms the payment, usually within a minute.</li>
      <li>A report opens on the website and can be downloaded as a PDF, usually within a few minutes.</li>
      <li>Not there within 1 hour of paying? Email {mail} with your payment details.</li>
    </ul></> },
}

export function LegalPage({ path, signedIn }: { path: string, signedIn: boolean }) {
  const { title, date, text } = legalPages[path]
  return <Shell bar={<PublicBar signedIn={signedIn}/>}>
    <main id="main" className="legal"><h1>{title}</h1><p className="legal-date">Last updated: {date}</p>{text}</main>
  </Shell>
}
