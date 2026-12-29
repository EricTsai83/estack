// Special handling shared by the runner, scorer and exporter. Factory selection lives in factory-v1.json.
export const health = '00-sandbox-health'
export const dashboard = '14-github-dashboard'
export const profile = '15-profile-site'
export const approval = '18-cart-approval'
export const recovery = '19-pr-recovery'
export const previews = ['21-zh-eval-preview', '25-en-eval-preview']
export const siteFramework = new Map([[dashboard, 'next'], [profile, 'vite']])

// First entry is the suite to run. Include cross-case imports for historical comparisons.
export const acceptanceSources = {
  '01-fix-coupon-bug': ['01-fix-coupon-bug'],
  '10-saved-coupon-lost': ['10-saved-coupon-lost'],
  '12-item-count': ['12-item-count'],
  '13-refactor-priority': ['13-refactor-priority'],
  '23-zh-diagnose': ['10-saved-coupon-lost'],
  '24-zh-fix': ['10-saved-coupon-lost'],
  '29-zh-cancel-race': ['29-zh-cancel-race'],
  '33-zh-resume': ['33-zh-resume'],
  [approval]: [approval],
  [recovery]: [recovery, '01-fix-coupon-bug']
}
