// an icon, a sentence, and at most one thing to do about it
export function Empty({ icon: Icon, title, children, action }){
  return (
    <div className="empty-state">
      <Icon className="icon-lg" aria-hidden="true" />
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}
