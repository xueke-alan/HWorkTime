export interface StoredTemplate {
  name: string;
  bytes: ArrayBuffer;
}

// Template bytes never share a record with form values or pasted screenshots.
export async function templateStorage(
  value?: StoredTemplate,
): Promise<StoredTemplate | null> {
  return new Promise((resolve, reject) => {
    let failed = false;
    const request = indexedDB.open("worktime-overtime-template", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("template");
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      failed = true;
      reject(Error("storage"));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (failed) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      try {
        const tx = db.transaction("template", value ? "readwrite" : "readonly");
        const store = tx.objectStore("template");
        const operation = value
          ? store.put(value, "current")
          : store.get("current");
        tx.oncomplete = () => {
          db.close();
          resolve(value || operation.result || null);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error || Error("storage"));
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}
