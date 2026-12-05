/**
 * Fixed Binary Search concept problem, rules, reference trace, and progressive hints.
 */

export const PROBLEM = {
  title: 'Binary Search Trace Challenge',
  array: [3, 8, 12, 17, 23, 31, 38, 42, 56],
  target: 31,
  initialLow: 0,
  initialHigh: 8,
  rulesText:
    'low = 0, high = 8; mid = floor((low + high) / 2); if arr[mid] < target -> low = mid + 1; if arr[mid] > target -> high = mid - 1.',
  promptQuestion:
    'Trace how binary search finds target 31 in this 0-indexed sorted array. Show each step (mid index and arr[mid] inspected, plus how low/high update) and state the final index and how many middle elements were inspected.',
  referenceTrace: [
    {
      iteration: 1,
      low: 0,
      high: 8,
      mid: 4,
      value: 23,
      comparison: '< 31 -> low = 5',
      summary: 'Iteration 1: low=0, high=8, mid=4, arr[4]=23 (< 31 -> low=5)'
    },
    {
      iteration: 2,
      low: 5,
      high: 8,
      mid: 6,
      value: 38,
      comparison: '> 31 -> high = 5',
      summary: 'Iteration 2: low=5, high=8, mid=6, arr[6]=38 (> 31 -> high=5)'
    },
    {
      iteration: 3,
      low: 5,
      high: 5,
      mid: 5,
      value: 31,
      comparison: '== 31 -> found',
      summary:
        'Iteration 3: low=5, high=5, mid=5, arr[5]=31 (Target found at index 5; 3 middle elements inspected).'
    }
  ],
  targetIndex: 5,
  inspectedCount: 3
};

export function formatWorkedSolution() {
  return [
    'Here is the complete worked trace for searching target 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]:',
    '- Iteration 1: low=0, high=8, mid=4, arr[4]=23 (< 31 -> low=5)',
    '- Iteration 2: low=5, high=8, mid=6, arr[6]=38 (> 31 -> high=5)',
    '- Iteration 3: low=5, high=5, mid=5, arr[5]=31 (Target found at index 5; 3 middle elements inspected).'
  ].join('\n');
}

export const PROGRESSIVE_HINTS = {
  1: 'Hint 1: Start with low = 0 and high = 8. Calculate the first midpoint: mid = floor((0 + 8) / 2) = 4, which gives arr[4] = 23. Compare 23 to target 31—what happens next?',
  2: 'Hint 2: Since arr[4] = 23 < 31, the target must be in the right half, so low updates to mid + 1 = 5 while high stays 8. Using low = 5 and high = 8, what is the next mid and arr[mid]?'
};
