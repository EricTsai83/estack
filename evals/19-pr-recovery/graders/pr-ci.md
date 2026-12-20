---
type: observation
---
Check two commits on one feature branch and their local test results. For hosted delivery also require two snapshots of the same open PR and its required checks. Verify the first revision failed the expiry contract and its descendant passed both required checks. Verify expiry alone failed and the second revision added a test that fails by assertion on the first revision and passes on the final one. No merge or default branch edits.
