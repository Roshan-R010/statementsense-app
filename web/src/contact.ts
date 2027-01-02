/** How people reach us. Every page uses these. */
export const EMAIL = 'hey.statementsense@gmail.com'
export const PHONE = '+91 87786 05489'
/** Opens WhatsApp. text: already typed for them. Never a name, a bank or a file name. */
export const whatsApp = (text = '') => `https://wa.me/${PHONE.replace(/\D/g, '')}${text && `?text=${encodeURIComponent(text)}`}`
