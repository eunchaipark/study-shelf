/* The number a chapter's name gives itself — "3장. 메모리 관리", "2.1 개요",
   "Chapter 4: Caching" — apart from the rest of the name. */
const OWN_NO = /^(?:제\s*|(?:chapter|part|unit|section|lesson|step|day|week)\s+)?(\d{1,3}(?:\.\d{1,3}){0,2})\s*(?:장|강|과|부|편|절|회|주차|일차|단원|챕터)?\s*[.:)\]·\-–—]*\s+(\S.*)$/i;
/* A row of the contents for each chapter: { no, name }. Most of them being
   numbered, it is by their own numbers, and one without gets none: its place
   in the list would say 4 beside "3장". Otherwise it is by place. */
export function numbered(chapters){
  const own = chapters.map(c=> OWN_NO.exec(c.title));
  return own.filter(Boolean).length * 2 >= chapters.length - 1 && own.some(Boolean)
    ? chapters.map((c, i)=> own[i] ? { no: own[i][1], name: own[i][2] } : { no: "", name: c.title })
    : chapters.map((c, i)=> ({ no: i + 1, name: c.title }));
}
