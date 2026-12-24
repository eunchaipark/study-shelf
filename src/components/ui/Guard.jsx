import { Component } from "react";
import { tr } from "../../lang/index.js";
import { Button } from "./Button.jsx";
/* If something inside can't be drawn, only this part of the screen says so:
   the open book, the text in the editor and the data are not touched. */
export class Guard extends Component {
  state = { failed: false };
  static getDerivedStateFromError(){ return { failed: true }; }
  componentDidCatch(e){ console.error("drawing failed", e); if(this.props.onFail) this.props.onFail(); }
  render(){
    if(!this.state.failed) return this.props.children;
    if(this.props.quiet) return null;
    return (
      <div className="empty-state">
        <strong>{tr("guard.title")}</strong>
        <span>{tr("guard.note")}</span>
        <Button onClick={()=> this.setState({ failed: false })}>{tr("retry")}</Button>
      </div>
    );
  }
}
