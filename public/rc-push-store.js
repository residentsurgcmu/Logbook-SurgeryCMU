// Shared by the app and its service worker. One active account binding per browser installation.
(() => {
  const dbName="rc-monthly-push-v1", table="settings", key="binding";
  async function transact(write, change) {
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(dbName,1);
      req.onupgradeneeded=()=>req.result.createObjectStore(table);
      req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    });
    try {return await new Promise((resolve,reject)=>{
      const tx=db.transaction(table,write?"readwrite":"readonly"), store=tx.objectStore(table);
      let result;
      const req=store.get(key);
      req.onsuccess=()=>{
        const previous=req.result || null; result=change(previous);
        if(write && result!==previous) { if(result)store.put(result,key);else store.delete(key); }
      };
      tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
    });}finally{db.close();}
  }
  globalThis.rcPushBinding={
    read:()=>transact(false,previous=>previous),
    reserve: record=>transact(true,previous=>previous || record),
    activate: id=>transact(true,previous=>previous?.id===id?{...previous,ready:true}:previous),
    remove: id=>transact(true,previous=>previous?.id===id?null:previous)
  };
})();
