import { Cover } from "./Cover.jsx";

/* What was marked or found in one book: its name once, and the places in it
   underneath (하이라이트, and a search inside the books). rows: how many lines
   there are, about, which is how tall it counts as until it is seen. */
export function BookPart({ f, count, rows = count, children }){
  return (
    <section className="book-part" style={{ containIntrinsicHeight: `auto ${58 + rows * 52}px` }}>
      <h2 className="part-head"><Cover f={f} /><span className="part-name">{f.title}</span><span className="count">{count}</span></h2>
      {children}
    </section>
  );
}
