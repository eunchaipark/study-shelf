export const $ = (id) => document.getElementById(id);
// the language of the text an element shows (see langOf); null: that of the screens
export const setLang = (el, lang)=> lang === null ? el.removeAttribute("lang") : el.setAttribute("lang", lang);
