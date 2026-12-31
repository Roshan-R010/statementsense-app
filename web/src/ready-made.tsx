// Used while building, not in the browser: public-pages.ts puts these pages into the HTML files,
// so that visitors and search engines get the text at once, before any code has run.
import { renderToString } from 'react-dom/server'
import { heads } from './features/landing/heads'
import { PublicPage } from './features/landing/public'

export { heads }
export const pageHtml = (path: string) => renderToString(<PublicPage path={path} signedIn={false}/>)
