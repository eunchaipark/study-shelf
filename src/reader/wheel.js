/* ---------------- the wheel, in 쪽 넘김 ----------------
   A notch of a mouse's wheel is a page. A trackpad sends one push of two
   fingers as a long run of small steps that goes on well after they have
   left: one page too, however far it glides — until the run has stopped, is
   pushed on again, or plainly isn't a glide because it keeps its pace. */
const RUN_ENDS = 140;       // ms without a step
const GATHERS = 300;        // ms after a page in which the same push may still be speeding up
const PAGE = 40;            // px of a push that ask for a page
const KEEPS_ON = 240;       // px, and
const FOR = 400;            // ms, at one pace: the fingers are still there and want the next

let at = 0, way = 0, sum = 0;
let turnedAt = 0, shownAt = 0;        // when the last page was asked for, and when it was there
let notches = false;                  // the run comes from a mouse
let spent = false;                    // it has had its page
let pace = 0, low = 0, lowAt = 0;     // px per ms, smoothed; the least it has been since, and when

// Which way this wheel event turns the page: 1, -1, or 0 for not at all.
// Times are the events' own — one that waited while a long chapter was
// being drawn is not a pause.
export function wheelTurns(d, now, notch){
  if(!d) return 0;
  const size = Math.abs(d), dir = d > 0 ? 1 : -1, gap = now - at;
  at = now;
  if(dir !== way || gap > 1000) sum = 0;       // small steps with rests between add up: a slow wheel
  if(dir !== way || gap > RUN_ENDS){ way = dir; spent = false; notches = notch; pace = 0; }
  if(!notch) notches = false;                  // one round number in the middle of a glide isn't a notch
  if(notches){
    if(now - turnedAt <= 200) return 0;
  } else {
    const ms = Math.min(RUN_ENDS, Math.max(8, gap));
    pace += (size / ms - pace) * (1 - Math.exp(-ms / 80));
    if(spent && (now - shownAt < GATHERS || pace < low * 0.9)){ low = pace; lowAt = now; sum = 0; return 0; }
    sum += d;
    if(spent ? pace < low * 1.5 && (now - lowAt < FOR || Math.abs(sum) < KEEPS_ON) : Math.abs(sum) < PAGE) return 0;
  }
  sum = 0; spent = true; turnedAt = shownAt = lowAt = now; low = pace;
  return dir;
}
// The page is there now: whatever came while it was being drawn belongs to
// the push that asked for it, even if it is handed over all at once.
export function wheelRests(now){ at = shownAt = lowAt = now; }
