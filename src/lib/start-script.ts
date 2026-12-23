/**
 * Runs in the page head before anything is drawn:
 * 1. sets the design, so a light page never flashes dark,
 * 2. sends sign-in and invitation links that still point to "/" on to the studio, because "/" was
 *    the studio before it became the start page and Supabase falls back to that address,
 * 3. opens the English start page for visitors who chose English.
 */
export const START_SCRIPT = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem("latex-studio-theme")}catch(e){}
d.dataset.theme=t==="light"||t==="dark"?t:window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";
var l=location;if(l.pathname==="/"&&(/[?&](einladung|code|error_description)=/.test(l.search)||/[#&](access_token|error_description)=/.test(l.hash)))l.replace("/studio"+l.search+l.hash);
else if(l.pathname==="/")try{if(localStorage.getItem("latex-studio-language")==="en")l.replace("/en"+l.search+l.hash)}catch(e){}})()`;
