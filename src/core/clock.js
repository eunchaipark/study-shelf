/* The clock a change is saved under. Between devices the newest wins, so a
   change has to be newer than what it was made on — also when that came from
   a device whose clock runs ahead, where "now" would be the older of the two.
   Two devices can find themselves there at once: the bit of chance keeps them
   from landing on the same moment, which would count as the same change. */
export function later(than){
  const now = Date.now();
  return now > (than || 0) ? now : than + 1 + Math.floor(Math.random() * 1000);
}
