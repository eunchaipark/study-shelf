import { coverShape, coverTone } from "../../library/covers.js";

/* Eight plain shapes on a sheet of 100 by 138, all standing on its lower
   edge and none higher than half of it, so the covers of a row share one
   horizon and the title above has the paper to itself. */
const SHAPES = [
  // books, one of them leaning
  <><path className="lo" d="M14 138V94h16v44zM34 138V78h16v60zM73 138l8-46 15 3-7 43z" /><path className="hi" d="M54 138V88h16v50z" /></>,
  // a corner within a corner
  <><circle className="lo" cx="100" cy="138" r="70" /><circle className="hi" cx="100" cy="138" r="38" /></>,
  // a doorway
  <><path className="lo" d="M14 138v-30a36 36 0 0 1 72 0v30z" /><path className="hi" d="M32 138v-30a18 18 0 0 1 36 0v30z" /></>,
  // lines of a page
  <><path className="lo" d="M0 76h100v13H0zM0 98h100v10H0z" /><path className="hi" d="M0 117h100v21H0z" /></>,
  // two hills
  <><circle className="lo" cx="34" cy="138" r="56" /><circle className="hi" cx="84" cy="138" r="34" /></>,
  // steps
  <><path className="lo" d="M0 138v-17h25v-17h25V87h25v51z" /><path className="hi" d="M75 138V70h25v68z" /></>,
  // the sun going down
  <><circle className="hi" cx="50" cy="106" r="28" /><path className="lo" d="M0 106h100v32H0z" /></>,
  // a slope
  <><path className="lo" d="M0 138v-34l100-34v68z" /><path className="hi" d="M0 138v-6l100-34v40z" /></>,
];
/* A book's cover: white paper, one shape in two tones of one colour and, on
   the shelf, the title. Nothing else is written on it — there are a dozen of
   these on a screen. Without a title it is the small one beside a name. */
export function Cover({ f, title }){
  return (
    <span className={`book-cover cv-${coverTone(f)}${title ? "" : " mini"}`} aria-hidden="true">
      {title && <span className={`cv-title name${String(f.title || "").length > 24 ? " long" : ""}`}>{f.title}</span>}
      <svg className="cv-art" viewBox="0 0 100 138" preserveAspectRatio="xMidYMax slice">{SHAPES[coverShape(f)]}</svg>
    </span>
  );
}
