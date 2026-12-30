/** The key by which Bing, and the engines that share with it, know that a word about this site comes from this site. Public by design: the site itself shows it in a file of the same name. */
const OURS = "cae9f507031ddcea937decc4611c9c4c";
/** Letters, digits and dashes, 8 to 128 of them, as the protocol asks. Anything else counts as no key. */
export const engineKey = () => { const k = (process.env.INDEXNOW_KEY || (process.env.VERCEL_ENV === "production" ? OURS : "")).trim(); return /^[A-Za-z0-9-]{8,128}$/.test(k) ? k : null; };
