export const PRACTICE_ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56] as const;
export const PRACTICE_TARGET = 31;

export interface WorkedStep {
  iteration: number;
  low: number;
  high: number;
  mid: number;
  midValue: number;
  comparison: string;
  update: string;
}

export const WORKED_STEPS: WorkedStep[] = [
  {
    iteration: 1,
    low: 0,
    high: 8,
    mid: 4,
    midValue: 23,
    comparison: "31 > 23 (target is in the right half)",
    update: "low = mid + 1 = 5 (high stays 8)"
  },
  {
    iteration: 2,
    low: 5,
    high: 8,
    mid: 6,
    midValue: 38,
    comparison: "31 < 38 (target is in the left half)",
    update: "high = mid - 1 = 5 (low stays 5)"
  },
  {
    iteration: 3,
    low: 5,
    high: 5,
    mid: 5,
    midValue: 31,
    comparison: "31 === 31 (target found!)",
    update: "Return index 5 (3 middle elements inspected: indices 4, 6, 5)"
  }
];

export const CONCEPT_CARD_TEXT = `
BINARY SEARCH CONCEPT CARD (GROUNDING SOURCE)
- Precondition: Array must be sorted in ascending order.
- Indexing: 0-based indexing (valid indices 0 to n - 1).
- Initial pointers: low = 0, high = array.length - 1.
- Loop condition: while (low <= high).
- Middle index formula: mid = Math.floor((low + high) / 2).
- Pointer updates:
  - If array[mid] === target: target is found at index mid.
  - If target > array[mid]: discard left half including mid -> low = mid + 1.
  - If target < array[mid]: discard right half including mid -> high = mid - 1.
- If the loop ends (low > high), the target is not in the array.

PRACTICE PROBLEM (FOR EVALUATION ONLY — DO NOT LEAK EARLY)
- Array: [3, 8, 12, 17, 23, 31, 38, 42, 56] (indices 0..8)
- Target: 31
- Reference Trace:
  1. low=0, high=8 -> mid=4, array[4]=23 -> 31 > 23 -> low=5
  2. low=5, high=8 -> mid=6, array[6]=38 -> 31 < 38 -> high=5
  3. low=5, high=5 -> mid=5, array[5]=31 -> Found at index 5
- Total middle elements inspected: 3 (mid sequence: 4, 6, 5)
- Required learner checklist:
  1. Initial low and high
  2. mid index and array[mid] in every iteration
  3. How low or high changes after each comparison
  4. Final index where 31 is found (index 5)
  5. Number of middle elements inspected (3)
`.trim();
