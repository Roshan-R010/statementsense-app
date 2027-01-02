import { LIMITS, PLANS } from '../../../../contracts/v2/types'

const NAME = 'StatementSense'
const one = `₹${PLANS[0].pricePaise / 100}`
type Head = { title: string, about: string, /** The address search engines should show for this page. */ address: string }

/** The pages anyone can open. Google and link previews read these lines (public.tsx puts them in the page). */
export const heads: Record<string, Head> = {
  '/': { address: '/', title: `Bank Statement Analyser for PDF & Excel | ${NAME}`, about: `Up to ${LIMITS.filesPerReport} statements of one bank in one clear report: cashflow, EMIs and cheque returns, online and as a PDF. ${one} for one report.` },
  '/sample-report': { address: '/sample-report', title: `Sample Bank Statement Analysis Report (PDF) | ${NAME}`, about: 'See a full bank statement analysis of an invented business: monthly cashflow, two returned cheques, EMIs to two lenders. Read it here or open the PDF.' },
  '/pricing': { address: '/pricing', title: `Bank Statement Analysis Pricing | ${NAME} India`, about: `${one} for one report, or plans of ${PLANS.slice(1).map(plan => plan.reports).join(', ')} reports for ${PLANS[1].days} days. What counts as one report, and which plan fits.` },
  '/banks': { address: '/banks', title: `Banks We Support: SBI, HDFC, ICICI & More | ${NAME}`, about: 'The Indian banks whose statements StatementSense reads, PDF or Excel. Bank not listed? Upload it anyway: new banks are added automatically.' },
  '/privacy': { address: '/privacy', title: `Privacy: Your Bank Statements | ${NAME}`, about: 'What happens to a bank statement you upload, who handles it and when it is deleted.' },
  '/terms': { address: '/terms', title: `Terms & Conditions | ${NAME}`, about: 'The terms for using the StatementSense website and buying reports.' },
  '/refunds': { address: '/refunds', title: `Cancellation & Refunds | ${NAME}`, about: 'When you can get your money back, and how to ask.' },
  '/shipping': { address: '/shipping', title: `Delivery | ${NAME}`, about: 'How and when a report reaches you.' },
}
heads['/welcome'] = heads['/'] // the same page, also for someone who is signed in

/** What the browser's tab shows. Never a name from someone's reports. */
export function titleOf(path: string, signedIn: boolean) {
  const own: Record<string, string> = { '/billing': 'Billing', '/settings': 'Settings', '/support': 'Support', '/workspaces': 'Workspaces' }
  if (heads[path] && !(path === '/' && signedIn)) return heads[path].title
  if (!signedIn) return `Sign in | ${NAME}`
  return `${own[path] ?? (/\/reports\//.test(path) ? 'Report' : path.startsWith('/workspaces/') ? 'Workspace' : 'New analysis')} | ${NAME}`
}
