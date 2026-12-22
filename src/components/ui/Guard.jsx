import { Component } from "react";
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
        <strong>이 화면을 그리지 못했어요</strong>
        <span>책은 그대로 있어요</span>
        <Button onClick={()=> this.setState({ failed: false })}>다시 시도</Button>
      </div>
    );
  }
}
