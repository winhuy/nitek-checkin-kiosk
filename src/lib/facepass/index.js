export * from './facepassStore.js';
export * from './cameraDevices.js';
export * from './antiSpoofWeb.js';
export * from './yunetDetector.js';
export * from './sfaceEmbedder.js';
export * from './matcherEngine.js';
export * from './bridgeClient.js';

import { getYuNetSession } from './yunetDetector.js';
import { getSFaceSession } from './sfaceEmbedder.js';

let _preloadPromise = null;
export function preloadFacepassWebModels() {
  if (!_preloadPromise) {
    _preloadPromise = Promise.all([getYuNetSession(), getSFaceSession()]).catch((err) => {
      _preloadPromise = null;
      throw err;
    });
  }
  return _preloadPromise;
}
