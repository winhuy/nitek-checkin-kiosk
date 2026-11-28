"""
Antigravity Attendance System V3.0 - Optimal 1-to-1 Assignment Helper
Provides exact maximum-total-score bipartite matching via bitmask DP for small
matrices (min(n, m) <= 8 and max(n, m) <= 12) with a deterministic greedy fallback,
requiring zero external dependencies beyond NumPy.
"""

from typing import List, Tuple
import numpy as np


def optimal_assignment(score: "np.ndarray", min_score: float) -> List[Tuple[int, int]]:
    """Max-total-score 1-to-1 assignment on an (n_rows x n_cols) similarity matrix.

    Only pairs with score >= min_score are allowed; rows/cols may stay unassigned.
    Exact bitmask DP when min(n, m) <= 8 and max(n, m) <= 12; otherwise greedy fallback
    (repeatedly take global max >= min_score).
    """
    mat = np.asarray(score, dtype=np.float64)
    if mat.ndim != 2 or mat.size == 0:
        return []

    n_rows, n_cols = mat.shape
    if n_rows == 0 or n_cols == 0:
        return []

    if min(n_rows, n_cols) <= 8 and max(n_rows, n_cols) <= 12:
        return _bitmask_dp_assignment(mat, float(min_score))
    return _greedy_fallback_assignment(mat, float(min_score))


def _bitmask_dp_assignment(mat: np.ndarray, min_score: float) -> List[Tuple[int, int]]:
    n_rows, n_cols = mat.shape
    transposed = n_rows < n_cols
    work = mat.T if transposed else mat
    r_cnt, c_cnt = work.shape  # c_cnt <= 8, r_cnt <= 12

    num_masks = 1 << c_cnt
    neg_inf = float("-inf")
    dp = [neg_inf] * num_masks
    dp[0] = 0.0

    parent_masks: List[List[int]] = []
    chosen_cols: List[List[int]] = []
    eps = 1e-12

    for r in range(r_cnt):
        new_dp = dp.copy()
        p_mask = list(range(num_masks))
        p_col = [-1] * num_masks
        row_vals = work[r]

        for mask in range(num_masks):
            base = dp[mask]
            if base == neg_inf:
                continue
            for c in range(c_cnt):
                if mask & (1 << c):
                    continue
                s = float(row_vals[c])
                if np.isnan(s) or s < min_score:
                    continue
                nmask = mask | (1 << c)
                cand = base + s
                if cand > new_dp[nmask] + eps:
                    new_dp[nmask] = cand
                    p_mask[nmask] = mask
                    p_col[nmask] = c

        dp = new_dp
        parent_masks.append(p_mask)
        chosen_cols.append(p_col)

    best_score = neg_inf
    best_mask = 0
    for mask in range(num_masks):
        val = dp[mask]
        if val > best_score + eps:
            best_score = val
            best_mask = mask

    pairs: List[Tuple[int, int]] = []
    cur_mask = best_mask
    for r in range(r_cnt - 1, -1, -1):
        c = chosen_cols[r][cur_mask]
        pmask = parent_masks[r][cur_mask]
        if c >= 0:
            pairs.append((c, r) if transposed else (r, c))
        cur_mask = pmask

    pairs.sort(key=lambda pair: (pair[0], pair[1]))
    return pairs


def _greedy_fallback_assignment(mat: np.ndarray, min_score: float) -> List[Tuple[int, int]]:
    n_rows, n_cols = mat.shape
    work = np.where(np.isnan(mat), float("-inf"), mat).astype(np.float64, copy=True)
    pairs: List[Tuple[int, int]] = []

    while True:
        flat_idx = int(np.argmax(work))
        r, c = divmod(flat_idx, n_cols)
        best = float(work[r, c])
        if best == float("-inf") or best < min_score:
            break
        pairs.append((r, c))
        work[r, :] = float("-inf")
        work[:, c] = float("-inf")

    pairs.sort(key=lambda pair: (pair[0], pair[1]))
    return pairs
