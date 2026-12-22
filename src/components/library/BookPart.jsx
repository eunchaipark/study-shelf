import { Cover } from "./Cover.jsx";

/* What was marked or found in one book: its name once, and the places in it
   underneath (하이라이트, and a search inside the books). */
export function BookPart({ f, count, children }){
  return (
    <section className="book-part">
      <h2 className="part-head"><Cover f={f} /><span className="part-name">{f.title}</span><span className="count">{count}</span></h2>
      {children}
    </section>
  );
}
