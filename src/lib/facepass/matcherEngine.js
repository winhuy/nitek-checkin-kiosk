/**
 * Multi-face IoU Tracker, Cosine Vector Matcher & Duplicate-Identity-in-Frame Security Guard
 * Derived from Facepass V3 IdentityDecisionEngine & Tracker logic.
 */

export function computeCosineDistance(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 2.0;
  let dot = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    dot += vecA[i] * vecB[i];
  }
  return Math.max(0, 1.0 - dot);
}

/**
 * Matches a 128-D probe vector against normalized candidate templates.
 * Candidates: [{ subjectType, subjectId, code, fullName, subtitle, isVip, isStaff, templates: [{ category, vector }] }]
 */
export function matchEmbeddingAgainstCandidates(
  probeVec,
  candidates = [],
  { matchThreshold = 0.48, decisiveThreshold = 0.38, minMargin = 0.055 } = {}
) {
  if (!probeVec || candidates.length === 0) {
    return { matched: false, decisive: false, candidate: null, bestDistance: 2.0, secondDistance: 2.0, reason: 'NO_TEMPLATES' };
  }

  let best = null;
  let bestDist = 2.0;
  let secondBestDist = 2.0;

  for (const cand of candidates) {
    const tpls = cand.templates || [];
    if (tpls.length === 0) continue;

    let minForCand = 2.0;
    for (const tpl of tpls) {
      const dist = computeCosineDistance(probeVec, tpl.vector);
      if (dist < minForCand) minForCand = dist;
    }

    if (minForCand < bestDist) {
      secondBestDist = bestDist;
      bestDist = minForCand;
      best = cand;
    } else if (minForCand < secondBestDist) {
      secondBestDist = minForCand;
    }
  }

  if (!best || bestDist > matchThreshold) {
    return {
      matched: false,
      decisive: false,
      candidate: null,
      bestDistance: Number(bestDist.toFixed(4)),
      secondDistance: Number(secondBestDist.toFixed(4)),
      reason: 'UNKNOWN_FACE',
    };
  }

  const margin = candidates.length > 1 ? secondBestDist - bestDist : 1.0;
  if (candidates.length > 1 && margin < minMargin && bestDist > decisiveThreshold) {
    return {
      matched: false,
      decisive: false,
      ambiguous: true,
      candidate: best,
      bestDistance: Number(bestDist.toFixed(4)),
      secondDistance: Number(secondBestDist.toFixed(4)),
      reason: 'AMBIGUOUS_MARGIN',
    };
  }

  return {
    matched: true,
    decisive: bestDist <= decisiveThreshold && (candidates.length === 1 || margin >= minMargin * 0.7),
    ambiguous: false,
    candidate: best,
    bestDistance: Number(bestDist.toFixed(4)),
    secondDistance: Number(secondBestDist.toFixed(4)),
    reason: 'MATCHED',
  };
}

function bboxIoU(a, b) {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
}

export class FacepassWebTracker {
  constructor({ maxLostFrames = 6, cooldownMs = 4500 } = {}) {
    this.maxLostFrames = maxLostFrames;
    this.cooldownMs = cooldownMs;
    this.nextId = 1;
    this.tracks = new Map();
    this.subjectCooldowns = new Map(); // subjectKey -> timestamp
  }

  reset() {
    this.tracks.clear();
    this.subjectCooldowns.clear();
  }

  updateDetections(detections, nowMs = Date.now()) {
    const trackList = Array.from(this.tracks.values());
    const usedTrackIds = new Set();
    const assigned = [];

    // Optimal greedy-by-max-IoU assignment across all (track, det) pairs
    const pairs = [];
    for (let ti = 0; ti < trackList.length; ti += 1) {
      for (let di = 0; di < detections.length; di += 1) {
        const iou = bboxIoU(trackList[ti].bbox, detections[di].bbox);
        if (iou >= 0.28) {
          pairs.push({ ti, di, iou });
        }
      }
    }
    pairs.sort((a, b) => b.iou - a.iou);

    const usedDetIdx = new Set();
    for (const p of pairs) {
      if (usedDetIdx.has(p.di)) continue;
      const trk = trackList[p.ti];
      if (usedTrackIds.has(trk.id)) continue;

      usedTrackIds.add(trk.id);
      usedDetIdx.add(p.di);
      trk.bbox = detections[p.di].bbox;
      trk.landmarks = detections[p.di].landmarks;
      trk.score = detections[p.di].score;
      trk.lostFrames = 0;
      trk.lastSeenMs = nowMs;
      assigned.push({ track: trk, detection: detections[p.di] });
    }

    // Age unmatched tracks
    for (const trk of trackList) {
      if (!usedTrackIds.has(trk.id)) {
        trk.lostFrames += 1;
        if (trk.lostFrames > this.maxLostFrames) {
          this.tracks.delete(trk.id);
        }
      }
    }

    // Spawn new tracks for remaining detections
    for (let di = 0; di < detections.length; di += 1) {
      if (usedDetIdx.has(di)) continue;
      const id = `FP_${this.nextId}`;
      this.nextId += 1;
      const trk = {
        id,
        bbox: detections[di].bbox,
        landmarks: detections[di].landmarks,
        score: detections[di].score,
        lostFrames: 0,
        lastSeenMs: nowMs,
        cleanFrames: 0,
        spoofStreak: 0,
        wearingMask: false,
        status: 'VERIFYING', // VERIFYING | VERIFIED | SPOOF | UNKNOWN | AMBIGUOUS | QUALITY_WAIT
        statusLabel: 'Đang xác thực...',
        spoofReason: '',
        candidate: null,
        bestDistance: 2.0,
        matchedHistory: [],
        lastConfirmedMs: 0,
      };
      this.tracks.set(id, trk);
      assigned.push({ track: trk, detection: detections[di] });
    }

    return assigned;
  }

  /**
   * Resolves per-frame security + identity across all tracks in the frame,
   * enforcing duplicate-identity-in-frame guard and multi-frame confirmation.
   */
  resolveFrameDecisions(trackEvaluations, nowMs = Date.now()) {
    const newlyVerified = [];

    for (const item of trackEvaluations) {
      const { track, quality, spoof, match, wearingMask } = item;
      track.wearingMask = Boolean(wearingMask);

      if (spoof?.isSpoof) {
        track.spoofStreak += 1;
        track.cleanFrames = 0;
        track.matchedHistory = [];
        track.candidate = null;
        if (track.spoofStreak >= 2 || (spoof.spoofRisk ?? 0) >= 0.92) {
          track.status = 'SPOOF';
          track.spoofReason = spoof.reason || 'Cảnh báo giả mạo';
          track.statusLabel = `CHẶN GIAN LẬN: ${track.spoofReason}`;
        } else {
          track.status = 'VERIFYING';
          track.statusLabel = 'Đang kiểm tra sinh trắc...';
        }
        continue;
      }

      if (!quality?.ok) {
        track.status = 'QUALITY_WAIT';
        track.statusLabel = quality?.reason || 'Giữ yên khuôn mặt';
        continue;
      }

      track.spoofStreak = 0;
      track.cleanFrames += 1;

      if (match?.ambiguous) {
        track.status = 'AMBIGUOUS';
        track.statusLabel = 'Không rõ danh tính (trùng ngưỡng)';
        track.matchedHistory = [];
        continue;
      }

      if (!match?.matched || !match.candidate) {
        track.status = 'UNKNOWN';
        track.statusLabel = 'Chưa nhận diện';
        track.candidate = null;
        track.bestDistance = match?.bestDistance ?? 2.0;
        track.matchedHistory = [];
        continue;
      }

      const subjectKey = `${match.candidate.subjectType}:${match.candidate.subjectId}`;
      track.candidate = match.candidate;
      track.bestDistance = match.bestDistance;
      track.matchedHistory.push(subjectKey);
      if (track.matchedHistory.length > 4) track.matchedHistory.shift();

      const requiredFrames = match.decisive ? 2 : 3;
      const consistentCount = track.matchedHistory.filter((k) => k === subjectKey).length;

      if (consistentCount >= requiredFrames && track.cleanFrames >= requiredFrames) {
        track.status = 'VERIFIED';
        track.statusLabel = `${match.candidate.fullName} (${match.candidate.code})`;
      } else {
        track.status = 'VERIFYING';
        track.statusLabel = `Đang khớp: ${match.candidate.fullName}...`;
      }
    }

    // Duplicate-identity-in-frame security guard:
    // If 2 simultaneous live tracks claim the exact same identity, block BOTH (e.g. student holding own photo)
    const activeBySubject = new Map();
    for (const item of trackEvaluations) {
      const trk = item.track;
      if (trk.candidate && trk.status !== 'SPOOF') {
        const key = `${trk.candidate.subjectType}:${trk.candidate.subjectId}`;
        if (!activeBySubject.has(key)) activeBySubject.set(key, []);
        activeBySubject.get(key).push(trk);
      }
    }
    for (const group of activeBySubject.values()) {
      if (group.length > 1) {
        for (const trk of group) {
          trk.status = 'SPOOF';
          trk.spoofReason = 'Trùng danh tính trong cùng khung hình';
          trk.statusLabel = 'CHẶN GIAN LẬN: Trùng danh tính';
          trk.cleanFrames = 0;
          trk.matchedHistory = [];
        }
      }
    }

    // Collect newly verified subjects respecting per-subject cooldown
    for (const item of trackEvaluations) {
      const trk = item.track;
      if (trk.status === 'VERIFIED' && trk.candidate) {
        const key = `${trk.candidate.subjectType}:${trk.candidate.subjectId}`;
        const lastOk = this.subjectCooldowns.get(key) || 0;
        if (nowMs - lastOk >= this.cooldownMs) {
          this.subjectCooldowns.set(key, nowMs);
          trk.lastConfirmedMs = nowMs;
          newlyVerified.push({
            trackId: trk.id,
            candidate: trk.candidate,
            distance: trk.bestDistance,
            wearingMask: trk.wearingMask,
            livenessScore: item.spoof?.livenessScore ?? 0.95,
          });
        }
      }
    }

    return {
      tracks: trackEvaluations.map((i) => i.track),
      newlyVerified,
    };
  }
}
