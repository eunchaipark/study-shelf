import { Tip } from "./Tip.jsx";
/* primary: the one main action · secondary: a grey fill · plain: no fill */
const KIND = { primary: "btn-primary", secondary: "btn-ghost", plain: "btn-plain", danger: "btn-danger" };
export function Button({ kind = "secondary", icon: Icon, muted, danger, className = "", children, ref, ...rest }){
  return (
    <button ref={ref} type="button" className={`btn ${KIND[kind]}${muted ? " muted" : ""}${danger ? " danger" : ""} ${className}`} {...rest}>
      {Icon && <Icon className="icon" aria-hidden="true" />}
      {children}
    </button>
  );
}
/* An icon alone always has a name: it is read out, and shown on hover. */
export function IconButton({ icon: Icon, label, hint, active, muted, className = "", ref, ...rest }){
  return (
    <Tip label={hint || label}>
      <button ref={ref} type="button" aria-label={label} className={`icon-btn${active ? " active" : ""}${muted ? " muted" : ""} ${className}`} {...rest}>
        <Icon className="icon" aria-hidden="true" />
      </button>
    </Tip>
  );
}
