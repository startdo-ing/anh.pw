/**
 * The web clipper: a bookmarklet that opens /notes/capture in a small popup
 * with the page's title, address and selected text. It reads nothing else from
 * the page, sends nothing anywhere but to this site's own capture page, and
 * needs no CORS endpoint: the popup is an ordinary signed-in page of the app.
 *
 * Limits are applied to the *encoded* values so the whole address stays far
 * below what proxies accept (a long Vietnamese selection triples in size when
 * encoded). When the popup is blocked, the page itself goes to the capture page
 * (as a shared page, so "Cancel" returns to where the reader was).
 */
export const BOOKMARKLET_POPUP_NAME = "anhpw-capture"
const MAX_ENCODED_TITLE = 900
const MAX_ENCODED_URL = 2_000
const MAX_ENCODED_TEXT = 4_500

/** `origin` is this site's own origin, e.g. `https://anh.pw`. Returns a `javascript:` URL. */
export function buildBookmarklet(origin: string): string {
  const base = `${origin.replace(/\/+$/, "")}/notes/capture`
  const source = `(function(){
var d=document,w=window,e=encodeURIComponent;
function c(v,n){return e(v).slice(0,n).replace(/%[0-9A-F]?$/i,'')}
var s='';try{s=String(w.getSelection?w.getSelection():'')}catch(x){}
var q='title='+c(d.title||'',${MAX_ENCODED_TITLE})+'&url='+c(location.href,${MAX_ENCODED_URL})+'&text='+c(s,${MAX_ENCODED_TEXT});
var b=${JSON.stringify(base)};
var p=w.open(b+'?via=clipper&'+q,${JSON.stringify(BOOKMARKLET_POPUP_NAME)},'popup=yes,width=520,height=680');
if(!p){location.href=b+'?via=share&'+q}
})();`
  return `javascript:${encodeURIComponent(source.replace(/\n/g, ""))}`
}
