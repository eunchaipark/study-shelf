/* Small settings kept on this device alone. Where the browser allows none (a
   private window, blocked storage) every use throws: nothing is kept then,
   and nothing is found. */
export const local = {
  get(key){ try{ return localStorage.getItem(key); }catch(e){ return null; } },
  set(key, value){ try{ localStorage.setItem(key, value); }catch(e){} },
  del(key){ try{ localStorage.removeItem(key); }catch(e){} },
  // what was kept as JSON, or null
  read(key){ try{ return JSON.parse(localStorage.getItem(key)); }catch(e){ return null; } },
};
