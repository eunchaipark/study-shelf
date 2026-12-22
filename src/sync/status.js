import { lastSyncTs, syncState, setSyncState, syncErrorMsg, setSyncErrorMsg } from "./state.js";
import { paintRailSync } from "../ui/store.js";

/* ---- status reporting ------------------------------------------------
   A failing sync used to show up only as a 10px dot's tooltip, which on a
   phone is unreachable — so "it just isn't syncing" was invisible. The
   account menu now states the real status in words and offers a retry. */
export function relTime(ts){
  if(!ts) return "";
  const diff = Date.now() - ts;
  if(diff < 45000) return "방금 전";
  if(diff < 3600000) return Math.round(diff/60000) + "분 전";
  if(diff < 86400000) return Math.round(diff/3600000) + "시간 전";
  return new Date(ts).toLocaleDateString("ko-KR", {month:"numeric", day:"numeric"});
}
export function friendlySyncError(e){
  const code = (e && e.code) || "";
  const msg = String((e && e.message) || e || "");
  if(code === "permission-denied" || /insufficient permissions/i.test(msg))
    return "클라우드 접근이 거부됐어요 (Firestore 보안 규칙 확인)";
  if(code === "unauthenticated") return "로그인이 만료됐어요 · 다시 로그인해주세요";
  if(code === "unavailable" || /offline|network|failed to fetch/i.test(msg))
    return "서버에 연결할 수 없어요";
  if(/resource-exhausted|quota/i.test(code + " " + msg)) return "클라우드 사용량 한도를 넘었어요";
  return msg.slice(0, 60) || null;
}
export function syncStatusLabel(){
  if(syncState === "offline") return "오프라인 — 연결되면 자동으로 동기화돼요";
  if(syncState === "syncing") return "동기화 중…";
  if(syncState === "error")   return "동기화 실패" + (syncErrorMsg ? " — " + syncErrorMsg : "");
  if(syncState === "synced")  return lastSyncTs ? "동기화됨 · " + relTime(lastSyncTs) : "동기화됨";
  return "연결 중…";
}
export function setSyncStatus(state, msg){
  setSyncState(state);
  setSyncErrorMsg(msg || null);
  paintRailSync();
}
